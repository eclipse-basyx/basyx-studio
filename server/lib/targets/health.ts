// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ConnectionCheck, TargetHealth } from '#shared/contract'
import type { StudioDeps } from '../deps'
import type { InfrastructureRecord } from '../infrastructures'
import { serviceTypes, servingEndpoint } from '#shared/contract'
import { infrastructures } from '../../database/schema'
import { listChecks, refreshChecks, staleCheckMs } from '../infrastructure-checks'
import { probeInfrastructure } from '../infrastructures'

/** Checking all again ("Check all") skips infrastructures checked this recently. */
export const minCheckIntervalMs = 10_000

function healthOfRecords (records: Pick<InfrastructureRecord, 'id' | 'template' | 'endpoints' | 'probedAt'>[], checks: Map<string, ConnectionCheck[]>): TargetHealth[] {
  return records.map(record => ({
    targetId: record.id,
    probedAt: record.probedAt?.toISOString() ?? null,
    template: record.template,
    services: serviceTypes.flatMap(type => {
      const endpoint = servingEndpoint(record, type)
      return endpoint ? [{ type, endpoint: endpoint.type }] : []
    }),
    checks: checks.get(record.id) ?? [],
  }))
}

/** The deployment and stored connection checks of every live target, newest first. */
export async function targetHealth (deps: StudioDeps): Promise<TargetHealth[]> {
  const records = await deps.db.select({ id: infrastructures.id, template: infrastructures.template, endpoints: infrastructures.endpoints, probedAt: infrastructures.probedAt }).from(infrastructures)
  const checks = await listChecks(deps)
  return healthOfRecords(records, checks)
}

/**
 * Checks the endpoints of the infrastructures whose last check is older than
 * `staleCheckMs` (`stale`) or `minCheckIntervalMs` (`all`), of all or the
 * given targets, stores the results, and answers every target's checks. Anyone who sees the targets may
 * ask: the intervals keep it from reaching a server more often than that.
 */
export async function checkTargets (deps: StudioDeps, scope: 'stale' | 'all', targetIds?: readonly string[], now = Date.now()): Promise<TargetHealth[]> {
  const maxAge = scope === 'all' ? minCheckIntervalMs : staleCheckMs
  const checks = await listChecks(deps)
  const records = await deps.db.select().from(infrastructures)
  const requested = targetIds && new Set(targetIds)
  const stale = records.filter(record => {
    const latest = checks.get(record.id)?.[0]
    return (!requested || requested.has(record.id)) && (!latest || now - Date.parse(latest.checkedAt) >= maxAge)
  })
  if (stale.length === 0) {
    return healthOfRecords(records, checks)
  }
  await refreshChecks(deps, stale, probeInfrastructure)
  return targetHealth(deps)
}
