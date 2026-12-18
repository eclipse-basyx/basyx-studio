// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { CheckedEndpoint, ConnectionCheck, ProbeResult } from '#shared/contract'
import type { StudioDeps } from './deps'
import { and, desc, eq, lt } from 'drizzle-orm'
import { connectionCheckHistory } from '#shared/contract'
import { infrastructureChecks } from '../database/schema'

// Shared history must never include raw probe errors (e.g. redirect URLs).
// Apply the same allowlist on read for rows written by older versions.
function sharedEndpoint ({ type, reachable, status, latencyMs, error }: CheckedEndpoint): CheckedEndpoint {
  return {
    type, reachable, status, latencyMs,
    error: error === null || error === 'client_certificate_invalid' ? error : 'target_unreachable',
  }
}

/** Stores a probe as a connection check and drops the oldest beyond the kept history. */
export async function recordCheck (deps: StudioDeps, infrastructureId: string, probe: ProbeResult): Promise<void> {
  await deps.db.insert(infrastructureChecks).values({
    infrastructureId,
    checkedAt: new Date(probe.checkedAt),
    endpoints: probe.endpoints.map(endpoint => sharedEndpoint(endpoint)),
  }).onConflictDoNothing()
  const [oldestKept] = await deps.db.select({ checkedAt: infrastructureChecks.checkedAt })
    .from(infrastructureChecks)
    .where(eq(infrastructureChecks.infrastructureId, infrastructureId))
    .orderBy(desc(infrastructureChecks.checkedAt))
    .offset(connectionCheckHistory - 1)
    .limit(1)
  if (oldestKept) {
    await deps.db.delete(infrastructureChecks).where(and(
      eq(infrastructureChecks.infrastructureId, infrastructureId),
      lt(infrastructureChecks.checkedAt, oldestKept.checkedAt),
    ))
  }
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
