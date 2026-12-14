// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Preferences, RecentShell } from '#shared/contract'
import type { StoredPreferences } from '#shared/preference-policy'
import { useQuery, useQueryCache } from '@pinia/colada'
import { defaultPreferences, preferencesSchema, recentTitleLength } from '#shared/contract'
import { effectivePreferences, preferencePolicy, preferencesToStore } from '#shared/preference-policy'

const recentLimit = 8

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
    const previous = preferences.value
    const next = change(structuredClone(toRaw(previous)))
    queryCache.setQueryData(key, next)
    try {
      queryCache.setQueryData(key, await api<Preferences>('/me/preferences', { method: 'PUT', body: next }))
    } catch {
      queryCache.setQueryData(key, previous)
    }
  }

  function recent (targetId: string): RecentShell[] {
    return preferences.value.recent[targetId] ?? []
  }

  /** Remembers an opened shell; does nothing if it is already the most recent one under that title. */
  function rememberShell (targetId: string, shellKey: string, fullTitle: string) {
    const title = fullTitle.slice(0, recentTitleLength)
    const latest = recent(targetId)[0]
    if (latest?.key === shellKey && latest.title === title) {
      return
    }
    return update(current => {
      current.recent[targetId] = [{ key: shellKey, title }, ...(current.recent[targetId] ?? []).filter(entry => entry.key !== shellKey)].slice(0, recentLimit)
      return current
    })
  }

  return { preferences, query, update, recent, rememberShell }
}
