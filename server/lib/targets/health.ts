// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ConnectionCheck, ProbeResult, TargetHealth } from '#shared/contract'
import type { StudioDeps } from '../deps'
import type { InfrastructureRecord } from '../infrastructures'
import { serviceTypes, servingEndpoint } from '#shared/contract'
import { infrastructures } from '../../database/schema'
import { listChecks, recordChecks } from '../infrastructure-checks'
import { probeEndpoints, resolveClientCertificate } from '../infrastructures'

/** A check older than this is stale: opening the targets page checks again. */
export const staleCheckMs = 5 * 60_000
/** Checking all again ("Check all") skips infrastructures checked this recently. */
export const minCheckIntervalMs = 10_000

// One check per infrastructure at a time, however many pages ask for it.
const running = new Map<string, Promise<void>>()

async function probe (deps: StudioDeps, record: InfrastructureRecord): Promise<ProbeResult> {
  const certificate = await resolveClientCertificate(deps, record).catch(() => null)
  if (certificate === null) {
    return {
      checkedAt: new Date().toISOString(),
      endpoints: record.endpoints.map(({ type }) => ({
        type, reachable: false, status: null, latencyMs: null, error: 'client_certificate_invalid', profiles: null,
      })),
    }
  }
  return probeEndpoints(deps, record, certificate)
}

async function refresh (deps: StudioDeps, records: InfrastructureRecord[]) {
  const queue = records.values()
  const results = new Map<string, ProbeResult>()
  async function worker () {
    for (const record of queue) {
      results.set(record.id, await probe(deps, record))
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, records.length) }, worker))
  await recordChecks(deps, records.map(({ id, revision }) => ({ id, revision, probe: results.get(id)! })))
}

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
  const pending = new Set<Promise<void>>()
  const requested = targetIds && new Set(targetIds)
  const stale: InfrastructureRecord[] = []
  const key = (record: InfrastructureRecord) => `${record.id}:${record.revision}`
  for (const record of records) {
    const latest = checks.get(record.id)?.[0]
    if ((requested && !requested.has(record.id)) || (latest && now - Date.parse(latest.checkedAt) < maxAge)) {
      continue
    }
    const active = running.get(key(record))
    if (active) {
      pending.add(active)
    } else {
      stale.push(record)
    }
  }
  if (stale.length > 0) {
    const batch = refresh(deps, stale).finally(() => {
      for (const record of stale) {
        running.delete(key(record))
      }
    })
    for (const record of stale) {
      running.set(key(record), batch)
    }
    pending.add(batch)
  }
  if (pending.size === 0) {
    return healthOfRecords(records, checks)
  }
  await Promise.all(pending)
  return targetHealth(deps)
}
