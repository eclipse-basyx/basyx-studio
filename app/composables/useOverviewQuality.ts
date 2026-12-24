// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { SubmodelDetail, SubmodelRef, Target } from '#shared/contract'
import type { OverviewPin } from '#shared/overview'
import type { Evidence } from '~/utils/data-quality'
import { resourceKey } from '~/utils/aas'
import { qualitySemanticId } from '~/utils/observation'

export type SnapshotStatus = Evidence | 'unknown' | 'inconsistent'

/** One read per companion and matching, visible target submodel. Never use an app's connection from Studio. */
export function useOverviewQuality (props: {
  target: Target
  overviewKey: string
  refs: SubmodelRef[]
  at: string | null
  refreshSeconds: number | null
}, pins: () => OverviewPin[], visible: (addresses: Set<string>) => string[]) {
  const api = useStudioApi()
  const statuses = shallowRef(new Map<string, SnapshotStatus>())
  const companions = computed(() => props.refs.filter(item => item.semanticId === qualitySemanticId))

  const bindings = new Map<string, string>()
  const addresses = new Map<string, string>()
  const scope = computed(() => JSON.stringify([props.target.id, props.overviewKey, props.at]))
  const pinned = computed(() => pins().map(pin => pin.submodelKey + '/' + pin.elementKey))

  // Keep the label on a previously matched reading when a filter or failed read removes evidence.
  function unknownStatuses () {
    return new Map<string, SnapshotStatus>([...statuses.value.keys()].map(address => [address, 'unknown']))
  }

  watch([scope, () => props.refs, () => props.refreshSeconds, () => pinned.value.join(',')], ([key, refs, seconds], previous, cleanup) => {
    const { at, target: { id: target } } = props
    if (key === previous[0]) {
      statuses.value = unknownStatuses()
    } else {
      bindings.clear()
      addresses.clear()
      statuses.value = new Map()
    }
    if (at || companions.value.length === 0 || !import.meta.client) {
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    let running = false
    async function read (item: SubmodelRef) {
      if (signal.aborted || item.status !== 'available' || item.key !== resourceKey(item.submodelId)) {
        throw new Error('Unavailable submodel')
      }
      const result = await api<SubmodelDetail>(`/targets/${target}/submodels/${item.key}`, { query: { content: 'full' }, signal })
      return result.submodel
    }
    async function refresh () {
      if (running) {
        return
      }
      running = true
      const next = unknownStatuses()
      try {
        const { qualityEntries, readEvidence } = await import('~/utils/data-quality')
        const models = new Map<string, Record<string, unknown>>()
        for (const item of companions.value) {
          models.set(item.submodelId, await read(item))
        }
        if (signal.aborted) {
          return
        }
        const entries = qualityEntries(models)
        const requested = new Set([...visible(new Set(entries.keys())), ...pinned.value])
        const targets = new Set<string>()
        for (const [address, entry] of entries) {
          const previous = bindings.get(entry.binding)
          const binding = addresses.get(address)
          if ((previous && previous !== address) || (binding && binding !== entry.binding)) {
            entries.delete(address)
            continue
          }
          bindings.set(entry.binding, address)
          addresses.set(address, entry.binding)
          if (requested.has(address)) {
            targets.add(entry.id)
            next.set(address, 'unknown')
          } else {
            entries.delete(address)
          }
        }
        for (const id of targets) {
          const matches = refs.filter(item => item.submodelId === id)
          if (matches.length !== 1) {
            continue
          }
          try {
            const evidence = readEvidence(entries, id, await read(matches[0]!))
            for (const [address, value] of evidence) {
              next.set(address, value)
            }
          } catch {
            // Only this target stays unknown. The shared bindings are already checked.
            if (signal.aborted) {
              return
            }
          }
        }
      } catch {
        for (const address of next.keys()) {
          next.set(address, 'unknown')
        }
      } finally {
        if (!signal.aborted) {
          statuses.value = next
        }
        running = false
      }
    }
    void refresh()
    const timer = seconds
      ? setInterval(() => {
          if (!document.hidden) {
            void refresh()
          }
        }, seconds * 1000)
      : undefined
    cleanup(() => {
      controller.abort()
      clearInterval(timer)
    })
  }, { immediate: true, flush: 'sync' })
  return statuses
}
