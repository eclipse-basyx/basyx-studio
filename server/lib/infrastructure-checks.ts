// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { CheckedEndpoint, ConnectionCheck, ProbeResult } from '#shared/contract'
import type { StudioDeps } from './deps'
import type { InfrastructureRecord } from './infrastructures'
import { desc, inArray, sql } from 'drizzle-orm'
import { connectionCheckHistory } from '#shared/contract'
import { infrastructureChecks, infrastructures } from '../database/schema'

// Shared history must never include raw probe errors (e.g. redirect URLs).
// Apply the same allowlist on read for rows written by older versions.
function sharedEndpoint ({ type, reachable, status, latencyMs, error }: CheckedEndpoint): CheckedEndpoint {
  return {
    type, reachable, status, latencyMs,
    error: error === null || error === 'client_certificate_invalid' ? error : 'target_unreachable',
  }
}

// Read the deployment and its history in one snapshot, even during an edit.
// The left join also returns targets that have never been checked.
export const checkHistory = sql`
  json_agg(json_build_object(
    'checkedAt', ${infrastructureChecks.checkedAt},
    'endpoints', ${infrastructureChecks.endpoints}
  ) order by ${infrastructureChecks.checkedAt} desc)
  filter (where ${infrastructureChecks.checkedAt} is not null)
`.mapWith((rows: ConnectionCheck[] | null) => (rows ?? []).map(row => ({
      checkedAt: new Date(row.checkedAt).toISOString(),
      endpoints: row.endpoints.map(endpoint => sharedEndpoint(endpoint)),
    })))

interface PendingCheck {
  id: string
  revision: number
  probe: ProbeResult
  /** An explicit administrator probe replaces the full profile snapshot. */
  replaceProfiles?: boolean
}

/** Lock only while saving, so an edit or deletion during a probe invalidates its result. */
export async function recordChecks (deps: StudioDeps, batch: PendingCheck[]): Promise<void> {
  const pending = new Map(batch.map(check => [check.id, check]))
  await deps.db.transaction(async tx => {
    const records = await tx.select({ id: infrastructures.id, revision: infrastructures.revision, probedAt: infrastructures.probedAt, serviceProfiles: infrastructures.serviceProfiles })
      .from(infrastructures)
      .where(inArray(infrastructures.id, [...pending.keys()]))
      .orderBy(infrastructures.id)
      .for('update')
    const profiles = []
    const rows = []
    for (const { id, revision, probedAt, serviceProfiles } of records) {
      const check = pending.get(id)!
      if (revision !== check.revision) {
        continue
      }
      const { checkedAt, endpoints } = check.probe
      // Always record history, even if a newer probe already updated the profiles.
      if (!probedAt || Date.parse(checkedAt) > probedAt.getTime()) {
        const discovered = check.replaceProfiles
          ? endpoints
          : endpoints.filter(endpoint => endpoint.reachable && (!probedAt
            || (serviceProfiles[endpoint.type] == null && endpoint.profiles !== null)))
        if (discovered.length > 0) {
          const updates = Object.fromEntries(discovered.map(endpoint => [endpoint.type, endpoint.profiles]))
          const values = JSON.stringify(check.replaceProfiles ? updates : { ...serviceProfiles, ...updates })
          profiles.push(sql`(${id}, ${checkedAt}::timestamptz, ${values}::jsonb)`)
        }
      }
      rows.push({ infrastructureId: id, checkedAt: new Date(checkedAt), endpoints: endpoints.map(endpoint => sharedEndpoint(endpoint)) })
    }
    // Save discoveries under the same revision locks as the history.
    if (profiles.length > 0) {
      await tx.execute(sql`
        update ${infrastructures} as i set service_profiles = p.profiles, probed_at = p.at
        from (values ${sql.join(profiles, sql`, `)}) as p(id, at, profiles)
        where i.id = p.id
      `)
    }
    if (rows.length === 0) {
      return
    }
    await tx.insert(infrastructureChecks).values(rows).onConflictDoNothing()
    const { infrastructureId, checkedAt } = infrastructureChecks
    const ranked = tx.select({
      infrastructureId, checkedAt,
      rank: sql<number>`row_number() over (partition by ${infrastructureId} order by ${checkedAt} desc)`.as('rank'),
    }).from(infrastructureChecks).where(inArray(infrastructureId, rows.map(row => row.infrastructureId))).as('ranked')
    const expired = tx.select({ id: ranked.infrastructureId, time: ranked.checkedAt }).from(ranked).where(sql`${ranked.rank} > ${connectionCheckHistory}`)
    await tx.delete(infrastructureChecks).where(sql`(${infrastructureId}, ${checkedAt}) in (${expired})`)
  })
}

/** The stored checks of every infrastructure, newest first. */
export async function listChecks (deps: StudioDeps, ids?: string[]): Promise<Map<string, ConnectionCheck[]>> {
  const rows = await deps.db.select().from(infrastructureChecks).where(ids ? inArray(infrastructureChecks.infrastructureId, ids) : undefined).orderBy(desc(infrastructureChecks.checkedAt))
  const checks = new Map<string, ConnectionCheck[]>()
  for (const row of rows) {
    const list = checks.get(row.infrastructureId) ?? []
    list.push({ checkedAt: row.checkedAt.toISOString(), endpoints: row.endpoints.map(endpoint => sharedEndpoint(endpoint)) })
    checks.set(row.infrastructureId, list)
  }
  return checks
}

/** Opening Targets retries an unsuccessful first probe after the same interval. */
export const staleCheckMs = 5 * 60_000

type Probe = (deps: StudioDeps, record: InfrastructureRecord) => Promise<ProbeResult>
const running = new Map<string, { probe: Promise<ProbeResult>, saved: Promise<void> }>()
const key = (record: InfrastructureRecord) => `${record.id}:${record.revision}`

/** A direct read only needs its own probe, even while the batch is still running. */
export function pendingProbe (record: InfrastructureRecord) {
  return running.get(key(record))?.probe
}

/** List requests and health checks join the same batch for a given configuration. */
export async function refreshChecks (deps: StudioDeps, records: InfrastructureRecord[], probe: Probe) {
  const pending = new Set<Promise<void>>()
  const stale = records.filter(record => {
    const active = running.get(key(record))
    if (active) {
      pending.add(active.saved)
    }
    return !active
  })
  if (stale.length > 0) {
    // Start at most six probes. Each completion admits the next queued record.
    const starts = stale.map(() => Promise.withResolvers<undefined>())
    const waiting = starts.values()
    const advance = () => waiting.next().value?.resolve(undefined)
    const probes = stale.map((record, index) => starts[index]!.promise.then(() => probe(deps, record)).finally(advance))
    const saved = Promise.all(probes).then(results =>
      recordChecks(deps, stale.map(({ id, revision }, index) => ({ id, revision, probe: results[index]! }))),
    ).finally(() => {
      for (const record of stale) {
        running.delete(key(record))
      }
    })
    for (const [index, record] of stale.entries()) {
      running.set(key(record), { probe: probes[index]!, saved })
      if (index < 6) {
        advance()
      }
    }
    pending.add(saved)
  }
  await Promise.all(pending)
}
