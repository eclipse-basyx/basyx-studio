// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Preferences } from '#shared/contract'
import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { computed, createApp, effectScope, toRaw } from 'vue'
import { preferencesSchema } from '#shared/contract'
import { usePreferences } from '../../app/composables/usePreferences'

let scope: ReturnType<typeof effectScope>

afterEach(() => {
  scope.stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup (read: Promise<Preferences>, writes: Preferences[], firstWrite?: Promise<Preferences>) {
  vi.stubGlobal('useStudioApi', () => (_path: string, request: { body?: Preferences }) => {
    if (request.body) {
      writes.push(request.body)
      return writes.length === 1 && firstWrite ? firstWrite : request.body
    }
    return read
  })
  vi.stubGlobal('useSessionStore', () => ({ session: {}, context: { anonymous: false } }))
  vi.stubGlobal('useRuntimeConfig', () => ({ app: { baseURL: '/' } }))
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('toRaw', toRaw)
  const app = createApp({}).use(createPinia()).use(PiniaColada)
  scope = effectScope()
  return app.runWithContext(() => scope.run(usePreferences))!
}

it.each(['success', 'failure'])('waits for the initial preferences read before saving a recent submodel (%s)', async outcome => {
  const read = Promise.withResolvers<Preferences>()
  const writes: Preferences[] = []
  const preferences = setup(read.promise, writes)
  const opening = preferences.rememberSubmodel('plant', 'motor', 'Motor', null)
  await Promise.resolve()
  expect(writes).toEqual([])
  if (outcome === 'failure') {
    read.reject(new Error('Unavailable'))
    await opening
    expect(writes).toEqual([])
  } else {
    read.resolve(preferencesSchema.parse({ theme: 'dark', recent: { plant: ['pump'] } }))
    await opening
    expect(writes).toMatchObject([{ theme: 'dark', recent: { plant: [{ key: 'motor' }, { key: 'pump' }] } }])
  }
})

it('moves a reopened shell ahead of recent items from other targets within a minute', async () => {
  vi.useFakeTimers()
  const writes: Preferences[] = []
  const preferences = setup(Promise.resolve(preferencesSchema.parse({})), writes)
  await preferences.rememberShell('north', 'pump', 'Pump')
  vi.advanceTimersByTime(1000)
  await preferences.rememberShell('south', 'motor', 'Motor')
  vi.advanceTimersByTime(1000)
  await preferences.rememberShell('north', 'pump', 'Pump')
  await preferences.rememberShell('north', 'pump', 'Pump')
  expect(writes).toHaveLength(3)
  expect(writes.at(-1)?.recent.north?.[0]?.openedAt).toBe(new Date().toISOString())
})

it('waits for the shell save before saving the selected submodel', async () => {
  const writes: Preferences[] = []
  const first = Promise.withResolvers<Preferences>()
  const preferences = setup(Promise.resolve(preferencesSchema.parse({ theme: 'dark' })), writes, first.promise)
  const shell = preferences.rememberShell('plant', 'pump', 'Pump')
  await vi.waitFor(() => expect(writes).toHaveLength(1))
  const submodel = preferences.rememberSubmodel('plant', 'motor', 'Motor', 'pump')
  await Promise.resolve()
  expect(writes).toHaveLength(1)
  first.resolve(writes[0]!)
  await Promise.all([shell, submodel])
  expect(writes).toHaveLength(2)
  expect(writes[1]).toMatchObject({
    theme: 'dark',
    recent: { plant: [{ key: 'motor', shellKey: 'pump' }, { key: 'pump' }] },
  })
  expect(preferences.preferences.value).toEqual(writes[1])
})
