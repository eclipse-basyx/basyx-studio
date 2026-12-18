// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { CheckedEndpoint, ConnectionCheck, ProbeResult } from '#shared/contract'
import type { StudioDeps } from './deps'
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

interface PendingCheck {
  id: string
  revision: number
  probe: ProbeResult
}

/** Lock only while saving, so an edit or deletion during a probe invalidates its result. */
export async function recordChecks (deps: StudioDeps, batch: PendingCheck[]): Promise<void> {
  const pending = new Map(batch.map(check => [check.id, check]))
  await deps.db.transaction(async tx => {
    const records = await tx.select({ id: infrastructures.id, revision: infrastructures.revision })
      .from(infrastructures)
      .where(inArray(infrastructures.id, [...pending.keys()]))
      .orderBy(infrastructures.id)
      .for('update')
    const rows = records.flatMap(({ id, revision }) => {
      const check = pending.get(id)!
      if (revision !== check.revision) {
        return []
      }
      return [{
        infrastructureId: id,
        checkedAt: new Date(check.probe.checkedAt),
        endpoints: check.probe.endpoints.map(endpoint => sharedEndpoint(endpoint)),
      }]
    })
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
export async function listChecks (deps: StudioDeps): Promise<Map<string, ConnectionCheck[]>> {
  const rows = await deps.db.select().from(infrastructureChecks).orderBy(desc(infrastructureChecks.checkedAt))
  const checks = new Map<string, ConnectionCheck[]>()
  for (const row of rows) {
    const list = checks.get(row.infrastructureId) ?? []
    list.push({ checkedAt: row.checkedAt.toISOString(), endpoints: row.endpoints.map(endpoint => sharedEndpoint(endpoint)) })
    checks.set(row.infrastructureId, list)
  }
  return checks
}
