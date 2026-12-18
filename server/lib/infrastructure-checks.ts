// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ConnectionCheck, ProbeResult } from '#shared/contract'
import type { StudioDeps } from './deps'
import { and, desc, eq, lt } from 'drizzle-orm'
import { connectionCheckHistory } from '#shared/contract'
import { infrastructureChecks } from '../database/schema'

/** Stores a probe as a connection check and drops the oldest beyond the kept history. */
export async function recordCheck (deps: StudioDeps, infrastructureId: string, probe: ProbeResult): Promise<void> {
  await deps.db.insert(infrastructureChecks).values({
    infrastructureId,
    checkedAt: new Date(probe.checkedAt),
    endpoints: probe.endpoints.map(({ profiles: _, ...endpoint }) => endpoint),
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
    list.push({ checkedAt: row.checkedAt.toISOString(), endpoints: row.endpoints })
    checks.set(row.infrastructureId, list)
  }
  return checks
}
