// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ConnectionCheck, TargetHealth } from '#shared/contract'
import type { StudioDeps } from '../deps'
import type { InfrastructureRecord } from '../infrastructures'
import { serviceTypes, servingEndpoint } from '#shared/contract'
import { infrastructures } from '../../database/schema'
import { listChecks, recordCheck } from '../infrastructure-checks'
import { probeEndpoints, resolveClientCertificate } from '../infrastructures'

/** A check older than this is stale: opening the targets page checks again. */
export const staleCheckMs = 5 * 60_000
/** Checking all again ("Check all") skips infrastructures checked this recently. */
export const minCheckIntervalMs = 10_000

// One check per infrastructure at a time, however many pages ask for it.
const running = new Map<string, Promise<void>>()

function healthOfRecords (records: Pick<InfrastructureRecord, 'id' | 'template' | 'endpoints'>[], checks: Map<string, ConnectionCheck[]>): TargetHealth[] {
  return records.map(record => ({
    targetId: record.id,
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
  const records = await deps.db.select({ id: infrastructures.id, template: infrastructures.template, endpoints: infrastructures.endpoints }).from(infrastructures)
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
  const pendingChecks = records
    .filter(record => {
      if (targetIds && !targetIds.includes(record.id)) {
        return false
      }
      const latest = checks.get(record.id)?.[0]
      return !latest || now - Date.parse(latest.checkedAt) >= maxAge
    })
    .map(record => {
      const pending = running.get(record.id) ?? (async () => {
        try {
          const certificate = await resolveClientCertificate(deps, record).catch(() => null)
          if (certificate === null) {
            await recordCheck(deps, record.id, {
              checkedAt: new Date().toISOString(),
              endpoints: record.endpoints.map(({ type }) => ({
                type, reachable: false, status: null, latencyMs: null, error: 'client_certificate_invalid', profiles: null,
              })),
            })
            return
          }
          await recordCheck(deps, record.id, await probeEndpoints(deps, record, certificate))
        } finally {
          running.delete(record.id)
        }
      })()
      running.set(record.id, pending)
      return pending
    })
  await Promise.all(pendingChecks)
  return healthOfRecords(records, pendingChecks.length > 0 ? await listChecks(deps) : checks)
}
