import type { Preferences, RecentShell } from '#shared/contract'
import type { StoredPreferences } from '#shared/preference-policy'
import { useQuery, useQueryCache } from '@pinia/colada'
import { defaultPreferences } from '#shared/contract'
import { effectivePreferences, preferencePolicy, preferencesToStore } from '#shared/preference-policy'

const recentLimit = 8
const localKey = 'studio.preferences'

/** What this browser stored; anything unreadable counts as nothing stored. */
function readLocal (): StoredPreferences {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(localKey) ?? '{}')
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
 * and locks applied as on the server (ADR 0036, ADR 0055).
 */
export function usePreferences () {
  const api = useStudioApi()
  const session = useSessionStore()
  const queryCache = useQueryCache()
  const key = ['me', 'preferences']
  const local = computed(() => session.context?.anonymous ?? false)
  const policy = () => preferencePolicy(session.context?.branding ?? {})

  const query = useQuery({
    key,
    query: async ({ signal }) => local.value ? effectivePreferences(readLocal(), policy()) : api<Preferences>('/me/preferences', { signal }),
    // The browser's storage is read after hydration, when preferences are applied anyway.
    enabled: () => session.session !== null && (!local.value || import.meta.client),
    staleTime: 60_000,
  })
  const preferences = computed(() => query.data.value ?? defaultPreferences)

  async function update (change: (current: Preferences) => Preferences) {
    const previous = preferences.value
    const next = change(structuredClone(toRaw(previous)))
    queryCache.setQueryData(key, next)
    if (local.value) {
      const stored = preferencesToStore(next, readLocal(), policy())
      try {
        localStorage.setItem(localKey, JSON.stringify(stored))
      } catch {
        // Storage full or blocked: the change lasts until the page reloads.
      }
      queryCache.setQueryData(key, effectivePreferences(stored, policy()))
      return
    }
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
  function rememberShell (targetId: string, shellKey: string, title: string) {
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
