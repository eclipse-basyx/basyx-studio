// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Preferences, RecentShell } from '#shared/contract'
import type { StoredPreferences } from '#shared/preference-policy'
import { useQuery, useQueryCache } from '@pinia/colada'
import { defaultPreferences, preferencesSchema, recentTitleLength } from '#shared/contract'
import { effectivePreferences, preferencePolicy, preferencesToStore } from '#shared/preference-policy'

const recentLimit = 8

// All callers replace the entire record. Keep their writes in order per app,
// including a shell and its selected submodel remembered on the same tick.
const saves = new WeakMap<ReturnType<typeof useQueryCache>, Promise<Preferences>>()

/** What this browser stored; anything unreadable counts as nothing stored. */
function readLocal (storageKey: string): StoredPreferences {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    return stored !== null && typeof stored === 'object' ? stored as StoredPreferences : {}
  } catch {
    return {}
  }
}

/**
 * The signed-in user's preferences, stored by Studio (plan D6). Changes are
 * shown at once and saved in the background; a failed save restores the
 * stored state. Without login every visitor is the same user, so their
 * preferences stay in this browser instead, with the deployment's defaults
 * and locks applied as on the server (ADR 0058, ADR 0055).
 */
export function usePreferences () {
  const api = useStudioApi()
  const session = useSessionStore()
  const queryCache = useQueryCache()
  const key = ['me', 'preferences']
  const local = computed(() => session.context?.anonymous ?? false)
  const policy = () => preferencePolicy(session.context?.branding ?? {})
  // Local storage is shared by every path of an origin: one key per deployment's base path.
  const storageKey = `studio.preferences:${useRuntimeConfig().app.baseURL.replace(/\/+$/, '') || '/'}`

  const query = useQuery({
    key,
    query: async ({ signal }) => local.value ? effectivePreferences(readLocal(storageKey), policy()) : api<Preferences>('/me/preferences', { signal }),
    // The browser's storage is read after hydration, when preferences are applied anyway.
    enabled: () => session.session !== null && (!local.value || import.meta.client),
    staleTime: 60_000,
  })
  const preferences = computed(() => query.data.value ?? defaultPreferences)

  /**
   * Changes what this browser stored, read again at the change: a query that
   * has not loaded yet, or a change in another tab, is not overwritten. An
   * invalid result keeps the last valid record.
   */
  function updateLocal (change: (current: Preferences) => Preferences) {
    const stored = readLocal(storageKey)
    const next = change(effectivePreferences(stored, policy()))
    if (!preferencesSchema.safeParse(next).success) {
      return
    }
    const kept = preferencesToStore(next, stored, policy())
    try {
      localStorage.setItem(storageKey, JSON.stringify(kept))
    } catch {
      // Storage full or blocked: the change lasts until the page reloads.
    }
    queryCache.setQueryData(key, effectivePreferences(kept, policy()))
  }

  async function update (change: (current: Preferences) => Preferences) {
    if (local.value) {
      return updateLocal(change)
    }
    // A cold start can open a resource before the saved preferences arrive.
    // Never replace a complete record with defaults after a failed read.
    if (!query.data.value) {
      await query.refresh()
    }
    const previous = query.data.value
    if (!previous) {
      return
    }
    queryCache.cancelQueries({ key, exact: true })
    const next = change(structuredClone(toRaw(previous)))
    queryCache.setQueryData(key, next)
    const pending = saves.get(queryCache) ?? Promise.resolve(previous)
    const saving = pending.then(async stored => {
      if (saves.get(queryCache) !== saving) {
        return stored // A newer snapshot already includes this change.
      }
      try {
        return await api<Preferences>('/me/preferences', { method: 'PUT', body: next })
      } catch {
        return stored
      }
    })
    saves.set(queryCache, saving)
    const saved = await saving
    if (saves.get(queryCache) === saving) {
      saves.delete(queryCache)
      queryCache.setQueryData(key, saved)
    }
  }

  /** The target's recently opened shells, newest first. */
  function recent (targetId: string): RecentShell[] {
    return (preferences.value.recent[targetId] ?? []).filter(entry => entry.kind === 'shell')
  }

  /**
   * Remembers an opened shell or submodel, newest first, with the time; keeps
   * `recentLimit` of each kind per target. Does nothing if it is already the
   * most recent entry in that view under that title and was opened in the last minute.
   */
  function remember (targetId: string, entry: Pick<RecentShell, 'key' | 'kind' | 'shellKey'>, fullTitle: string) {
    const title = fullTitle.slice(0, recentTitleLength)
    const history = preferences.value.recent
    const latest = history[targetId]?.[0]
    if (latest?.key === entry.key && latest.kind === entry.kind && latest.shellKey === entry.shellKey
      && latest.title === title && latest.openedAt && Date.now() - Date.parse(latest.openedAt) < 60_000
      && Object.values(history).every(items => (items[0]?.openedAt ?? '') <= latest.openedAt!)) {
      return
    }
    return update(current => {
      const others = (current.recent[targetId] ?? []).filter(other => other.key !== entry.key || other.kind !== entry.kind)
      const next = [{ ...entry, title, openedAt: new Date().toISOString() }, ...others]
      current.recent[targetId] = next.filter((item, index) => next.slice(0, index).filter(other => other.kind === item.kind).length < recentLimit)
      return current
    })
  }

  /** Remembers an opened shell. */
  function rememberShell (targetId: string, shellKey: string, fullTitle: string) {
    return remember(targetId, { key: shellKey, kind: 'shell', shellKey: null }, fullTitle)
  }

  /** Remembers an opened submodel, in a shell or from the submodel list (`shellKey` null). */
  function rememberSubmodel (targetId: string, submodelKey: string, fullTitle: string, shellKey: string | null) {
    return remember(targetId, { key: submodelKey, kind: 'submodel', shellKey }, fullTitle)
  }

  return { preferences, query, update, recent, rememberShell, rememberSubmodel }
}
