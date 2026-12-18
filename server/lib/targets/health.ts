// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ConnectionCheck, TargetHealth } from '#shared/contract'
import type { StudioDeps } from '../deps'
import type { InfrastructureRecord } from '../infrastructures'
import { eq } from 'drizzle-orm'
import { serviceTypes, servingEndpoint } from '#shared/contract'
import { infrastructureChecks, infrastructures } from '../../database/schema'
import { checkHistory, refreshChecks, staleCheckMs } from '../infrastructure-checks'
import { probeInfrastructure } from '../infrastructures'

/** Checking all again ("Check all") skips infrastructures checked this recently. */
export const minCheckIntervalMs = 10_000

interface HealthRow {
  record: Pick<InfrastructureRecord, 'id' | 'template' | 'endpoints' | 'probedAt'>
  checks: ConnectionCheck[] | null
}

function healthOfRecords (rows: HealthRow[]): TargetHealth[] {
  return rows.map(({ record, checks }) => ({
    targetId: record.id,
    probedAt: record.probedAt?.toISOString() ?? null,
    template: record.template,
    services: serviceTypes.flatMap(type => {
      const endpoint = servingEndpoint(record, type)
      return endpoint ? [{ type, endpoint: endpoint.type }] : []
    }),
    checks: checks ?? [],
  }))
}

/** The deployment and stored connection checks of every live target, newest first. */
export async function targetHealth (deps: StudioDeps): Promise<TargetHealth[]> {
  const { id, template, endpoints, probedAt } = infrastructures
  const rows = await deps.db.select({ record: { id, template, endpoints, probedAt }, checks: checkHistory })
    .from(infrastructures)
    .leftJoin(infrastructureChecks, eq(infrastructureChecks.infrastructureId, id))
    .groupBy(id)
  return healthOfRecords(rows)
}

/**
 * Checks the endpoints of the infrastructures whose last check is older than
 * `staleCheckMs` (`stale`) or `minCheckIntervalMs` (`all`), of all or the
 * given targets, stores the results, and answers every target's checks. Anyone who sees the targets may
 * ask: the intervals keep it from reaching a server more often than that.
 */
export async function checkTargets (deps: StudioDeps, scope: 'stale' | 'all', targetIds?: readonly string[], now = Date.now()): Promise<TargetHealth[]> {
  const maxAge = scope === 'all' ? minCheckIntervalMs : staleCheckMs
  const rows = await deps.db.select({ record: infrastructures, checks: checkHistory })
    .from(infrastructures)
    .leftJoin(infrastructureChecks, eq(infrastructureChecks.infrastructureId, infrastructures.id))
    .groupBy(infrastructures.id)
  const requested = targetIds && new Set(targetIds)
  const stale = rows.filter(({ record, checks }) => {
    const latest = checks?.[0]
    return (!requested || requested.has(record.id)) && (!latest || now - Date.parse(latest.checkedAt) >= maxAge)
  })
  if (stale.length === 0) {
    return healthOfRecords(rows)
  }
  await refreshChecks(deps, stale.map(({ record }) => record), probeInfrastructure)
  return targetHealth(deps)
}
