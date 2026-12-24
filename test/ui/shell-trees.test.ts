// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { SubmodelRef } from '#shared/contract'
import { expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { useShellTrees } from '../../app/composables/useShellTrees'

it('does not start queued tree reads from a previous history date', async () => {
  const refs = ['a', 'b', 'c', 'd', 'e'].map((key): SubmodelRef => ({
    key, submodelId: key, idShort: key, semanticId: null, status: 'available',
  }))
  const at = vue.ref('2026-01-01T00:00:00Z')
  const old = Promise.withResolvers<{ items: [] }>()
  const current = Promise.withResolvers<{ items: [] }>()
  const api = vi.fn().mockReturnValue(old.promise)
  for (const name of ['computed', 'ref', 'shallowRef', 'watch', 'onScopeDispose'] as const) {
    vi.stubGlobal(name, vue[name])
  }
  vi.stubGlobal('useStudioApi', () => api)
  const scope = vue.effectScope()
  try {
    const trees = scope.run(() => useShellTrees({
      targetId: () => 'target', refs: () => refs, at: () => at.value,
      opened: () => [], refreshSeconds: () => null, unpaged: () => false,
    }))!
    expect(api).toHaveBeenCalledTimes(4)
    api.mockReturnValue(current.promise)
    at.value = '2026-01-02T00:00:00Z'
    await vue.nextTick()
    expect(api).toHaveBeenCalledTimes(8)
    old.resolve({ items: [] })
    await new Promise(resolve => setImmediate(resolve))
    expect(api).toHaveBeenCalledTimes(8)
    current.resolve({ items: [] })
    await vi.waitFor(() => expect(trees.levels.value.e?.loading).toBe(false))
    await trees.refresh('e')
    expect(api).toHaveBeenCalledTimes(10)
  } finally {
    scope.stop()
    vi.unstubAllGlobals()
  }
})
