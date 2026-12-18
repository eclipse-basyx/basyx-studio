// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { TargetHealth } from '#shared/contract'
import { PiniaColada, useQueryCache } from '@pinia/colada'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { useInvalidate } from '../../app/composables/useInvalidate'
import { useTargetChecks } from '../../app/composables/useTargetChecks'

let scope: vue.EffectScope

afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

function snapshot (probedAt: string | null): { items: TargetHealth[] } {
  return { items: [{ targetId: 'plant', probedAt, template: 'full', checks: [], services: [] }] }
}

function profile (probedAt: string | null) {
  return { id: 'plant', kind: 'live', probedAt }
}

async function setup (isAdmin = false) {
  const stored = {
    '/targets': { items: [profile(null)] },
    '/targets/health': snapshot(null),
    '/infrastructures': { items: [profile(null)] },
  }
  const post = vi.fn(async (_body: unknown, _signal: AbortSignal) => stored['/targets/health'])
  const api = vi.fn(async (path: keyof typeof stored, request: { body?: unknown, signal: AbortSignal }) =>
    request.body ? post(request.body, request.signal) : stored[path])
  let mount!: () => void
  vi.stubGlobal('onMounted', (callback: () => void) => {
    mount = callback
  })
  for (const name of ['computed', 'ref', 'reactive', 'shallowReactive', 'onScopeDispose'] as const) {
    vi.stubGlobal(name, vue[name])
  }
  vi.stubGlobal('useStudioApi', () => api)
  vi.stubGlobal('useInvalidate', useInvalidate)
  vi.stubGlobal('useSessionStore', () => ({ needsLogin: false, isAdmin }))
  vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
  vi.stubGlobal('useNotificationsStore', () => ({}))
  const app = vue.createApp({}).use(createPinia()).use(PiniaColada)
  scope = vue.effectScope()
  const checks = app.runWithContext(() => scope.run(useTargetChecks))!
  await Promise.all([checks.targets.refresh(), checks.health.refresh(), isAdmin && checks.infrastructures.refresh()])
  api.mockClear()
  return { checks, mount, post, api, stored, cache: useQueryCache() }
}

it('Check all supersedes an automatic check even if its response arrives after cancellation', async () => {
  const { checks, mount, post, api } = await setup()
  const automatic = Promise.withResolvers<ReturnType<typeof snapshot>>()
  post.mockReturnValueOnce(automatic.promise)
  mount()
  const all = checks.checkAll()
  expect(post.mock.calls[0]![1].aborted).toBe(true)
  automatic.resolve(snapshot('outdated'))
  await all
  expect(post.mock.calls.map(([body]) => body)).toEqual([{ scope: 'stale' }, { scope: 'all' }])
  expect(api).toHaveBeenCalledTimes(2)
  expect(checks.checkError.value).toBeNull()
})

it('queues a single-target check behind an automatic check and allows retry after failure', async () => {
  const { checks, mount, post } = await setup()
  const automatic = Promise.withResolvers<ReturnType<typeof snapshot>>()
  const error = new Error('Unavailable')
  post.mockReturnValueOnce(automatic.promise).mockRejectedValueOnce(error)
  mount()
  const plant = checks.live.value[0]!.target
  const first = checks.check(plant)
  await checks.check(plant)
  expect(post).toHaveBeenCalledTimes(1)
  expect(post.mock.calls[0]![1].aborted).toBe(false)
  automatic.resolve(snapshot(null))
  await first
  expect(post.mock.calls[1]![0]).toEqual({ scope: 'all', targetIds: ['plant'] })
  expect(checks.actionErrors.get('plant')).toBe(error)
  await checks.check(plant)
  expect(post).toHaveBeenCalledTimes(3)
  expect(checks.actionErrors.has('plant')).toBe(false)
  expect(checks.checking.size).toBe(0)
})

it('cancels the active check and drops queued work when leaving Targets', async () => {
  const { checks, mount, post } = await setup()
  const automatic = Promise.withResolvers<ReturnType<typeof snapshot>>()
  post.mockReturnValueOnce(automatic.promise)
  mount()
  const queued = checks.check(checks.live.value[0]!.target)
  scope.stop()
  expect(post.mock.calls[0]![1].aborted).toBe(true)
  automatic.resolve(snapshot('outdated'))
  await queued
  expect(post).toHaveBeenCalledOnce()
  expect(checks.live.value[0]!.health?.probedAt).toBeNull()
})

it('discards a check that predates an edit and reads the latest discovery again', async () => {
  const { checks, post, stored } = await setup(true)
  const pending = Promise.withResolvers<ReturnType<typeof snapshot>>()
  post.mockReturnValueOnce(pending.promise)
  const all = checks.checkAll()
  await vi.waitFor(() => expect(post).toHaveBeenCalledOnce())
  await checks.refresh()
  stored['/targets/health'] = snapshot('current')
  pending.resolve(snapshot('outdated'))
  await all
  expect(checks.live.value[0]!.health?.probedAt).toBe('current')
})

it('refreshes stale cards and settings even if the health read already saw the discovery', async () => {
  const { checks, cache, stored } = await setup(true)
  stored['/targets'] = { items: [profile('current')] }
  stored['/infrastructures'] = { items: [profile('current')] }
  stored['/targets/health'] = snapshot('current')
  cache.setQueryData(['target-health'], stored['/targets/health'])
  await checks.checkAll()
  expect(checks.live.value[0]).toMatchObject({
    target: { probedAt: 'current' },
    infrastructure: { probedAt: 'current' },
    health: { probedAt: 'current' },
  })
})

it('invalidates removed live details without disturbing workspaces or nested queries', async () => {
  const { checks, cache } = await setup()
  const removed = ['targets', 'removed']
  const workspace = ['targets', 'workspace']
  const nested = [...removed, 'shells']
  cache.setQueryData(removed, { kind: 'live' })
  cache.setQueryData(workspace, { kind: 'workspace' })
  cache.setQueryData(nested, { items: [] })
  await checks.checkAll()
  expect(cache.get(removed)?.when).toBe(0)
  expect(cache.get(workspace)?.when).toBeGreaterThan(0)
  expect(cache.get(nested)?.when).toBeGreaterThan(0)
})
