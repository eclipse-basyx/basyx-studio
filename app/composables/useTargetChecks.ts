// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Infrastructure, ProbeResult, Target, TargetHealth } from '#shared/contract'
import { useQuery, useQueryCache } from '@pinia/colada'
import { healthOf } from '../utils/target-health'

const targetsKey = ['targets']
const healthKey = ['target-health']
const infrastructuresKey = ['admin', 'infrastructures']

/** Keep the Targets list, connection history and administrator settings in sync. */
export function useTargetChecks () {
  const { t } = useI18n()
  const session = useSessionStore()
  const api = useStudioApi()
  const queryCache = useQueryCache()
  const invalidate = useInvalidate()
  const notifications = useNotificationsStore()

  const targets = useQuery({
    key: targetsKey,
    query: ({ signal }) => api<{ items: Target[] }>('/targets', { signal }),
    enabled: () => !session.needsLogin,
  })
  const items = computed(() => targets.data.value?.items ?? [])
  const targetById = computed(() => new Map(items.value.map(target => [target.id, target])))
  const workspaces = computed(() => items.value.filter(target => target.workspace))

  // The stored connection checks; the page checks again what was not checked lately.
  const health = useQuery({
    key: healthKey,
    query: ({ signal }) => api<{ items: TargetHealth[] }>('/targets/health', { signal }),
    enabled: () => !session.needsLogin,
  })
  const healthById = computed(() => new Map((health.data.value?.items ?? []).map(entry => [entry.targetId, entry])))

  // Administrators see the configuration behind each card.
  const infrastructures = useQuery({
    key: infrastructuresKey,
    query: ({ signal }) => api<{ items: Infrastructure[] }>('/infrastructures', { signal }),
    enabled: () => !session.needsLogin && session.isAdmin,
  })
  const infrastructureById = computed(() => new Map((infrastructures.data.value?.items ?? []).map(item => [item.id, item])))

  const live = computed(() => items.value.filter(target => !target.workspace).map(target => {
    const health = healthById.value.get(target.id)
    return { target, health, summary: healthOf(target, health), infrastructure: infrastructureById.value.get(target.id) }
  }))
  const lastChecked = computed(() => (health.data.value?.items ?? [])
    .flatMap(entry => entry.checks[0] ? [entry.checks[0].checkedAt] : [])
    .toSorted()
    .at(-1) ?? null)

  const checkError = ref<unknown>(null)
  const checkingAll = ref(false)
  const checking = reactive(new Set<string>())
  const actionErrors = shallowReactive(new Map<string, unknown>())
  // Every response covers all targets. Keep checks in order. Only Check all
  // covers every target that an automatic check may still be probing.
  const automatic = new AbortController()
  const manual = new AbortController()
  let checks = Promise.resolve()
  let configurationRevision = 0
  onScopeDispose(() => {
    automatic.abort()
    manual.abort()
  })

  async function runChecks (scope: 'stale' | 'all', signal: AbortSignal, targetIds?: string[]) {
    const revision = configurationRevision
    const result = await api<{ items: TargetHealth[] }>('/targets/health', { method: 'POST', body: { scope, targetIds }, signal })
    if (signal.aborted) {
      return
    }
    if (revision !== configurationRevision) {
      // A concurrent edit or probe invalidated this snapshot. Other targets
      // may also have announced features since that change, so reload both.
      await refresh()
      return
    }
    await applyHealth(result)
  }

  async function applyHealth (result: { items: TargetHealth[] }) {
    // The health GET can already see this discovery. Compare with the
    // profiles actually shown on the card and in the administrator drawer.
    // Removed targets have no row to compare. Workspaces have no health record.
    const listsChanged = live.value.length !== result.items.length
      || (session.isAdmin && infrastructureById.value.size !== result.items.length)
      || result.items.some(({ targetId, probedAt }) =>
        probedAt !== targetById.value.get(targetId)?.probedAt
        || (session.isAdmin && probedAt !== infrastructureById.value.get(targetId)?.probedAt))
    queryCache.cancelQueries({ key: healthKey, exact: true })
    queryCache.setQueryData(healthKey, result)
    // Reopening a target can reuse its detail query even after the list
    // has refreshed. Keep its verified sign-in state separate from the list.
    const details = queryCache.invalidateQueries({
      key: targetsKey,
      predicate: entry => {
        if (entry.key.length !== 2) {
          return false
        }
        const health = healthById.value.get(String(entry.key[1]))
        const target = entry.state.value.data as Target | undefined
        return health ? health.probedAt !== target?.probedAt : target?.kind === 'live'
      },
    })
    await Promise.all([
      details,
      listsChanged && targets.refetch(),
      listsChanged && session.isAdmin && infrastructures.refetch(),
    ])
  }

  onMounted(() => {
    if (!session.needsLogin) {
      checks = runChecks('stale', automatic.signal).catch(error => {
        if (!automatic.signal.aborted) {
          checkError.value = error
        }
      })
    }
  })

  function manualCheck (targetIds?: string[]) {
    if (!targetIds) {
      automatic.abort()
    }
    const next = checks.then(() => manual.signal.aborted ? undefined : runChecks('all', manual.signal, targetIds))
    checks = next.catch(() => {}) // The caller reports the failure. Keep the queue usable.
    return next
  }

  async function checkAll () {
    if (checkingAll.value) {
      return
    }
    checkingAll.value = true
    checkError.value = null
    try {
      await manualCheck()
    } catch (error) {
      checkError.value = error
    } finally {
      checkingAll.value = false
    }
  }

  /**
   * Checks one infrastructure. Administrators probe it, which also reads the
   * features its services announce now; everyone else checks its endpoints.
   */
  async function check (target: Target) {
    if (checking.has(target.id)) {
      return
    }
    checking.add(target.id)
    actionErrors.delete(target.id)
    try {
      if (session.isAdmin) {
        const result = await api<ProbeResult>(`/infrastructures/${target.id}/probe`, { method: 'POST' })
        const failed = result.endpoints.filter(endpoint => !endpoint.reachable)
        notifications.notify(failed.length === 0
          ? { text: t('admin.probeOkText', { name: target.name, count: result.endpoints.length }, result.endpoints.length), color: 'success' }
          : { text: t('admin.probeFailedText', { name: target.name, endpoints: failed.map(endpoint => `${t(`admin.endpointTypes.${endpoint.type}`)} (${endpoint.error ?? `HTTP ${endpoint.status}`})`).join(', ') }), color: 'error' })
        await refresh()
      } else {
        await manualCheck([target.id])
      }
    } catch (error) {
      actionErrors.set(target.id, error)
    } finally {
      checking.delete(target.id)
    }
  }

  async function refresh () {
    configurationRevision++
    // The closed command palette also observes ['targets'] and can disable automatic refetches.
    await Promise.all([
      targets.refetch(),
      invalidate(infrastructuresKey, healthKey),
      queryCache.invalidateQueries({ key: targetsKey, predicate: entry => entry.key.length > 1 }),
    ])
  }

  function invalidateTargetList () {
    return queryCache.invalidateQueries({ key: targetsKey, exact: true })
  }

  return {
    targets, health, infrastructures, live, workspaces, lastChecked, targetById,
    check, checking, checkAll, checkingAll, checkError, actionErrors,
    refresh, invalidateTargetList,
  }
}
