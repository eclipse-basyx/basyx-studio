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

afterEach(() => vi.unstubAllGlobals())

it.each(['success', 'failure'])('waits for the initial preferences read before saving a recent submodel (%s)', async outcome => {
  const read = Promise.withResolvers<Preferences>()
  const writes: Preferences[] = []
  vi.stubGlobal('useStudioApi', () => (_path: string, request: { body?: Preferences }) => {
    if (request.body) {
      writes.push(request.body)
      return request.body
    }
    return read.promise
  })
  vi.stubGlobal('useSessionStore', () => ({ session: {}, context: { anonymous: false } }))
  vi.stubGlobal('useRuntimeConfig', () => ({ app: { baseURL: '/' } }))
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('toRaw', toRaw)
  const app = createApp({}).use(createPinia()).use(PiniaColada)
  const scope = effectScope()
  try {
    const preferences = app.runWithContext(() => scope.run(usePreferences))!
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
  } finally {
    scope.stop()
  }
})
