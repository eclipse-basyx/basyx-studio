// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { StudioConfig } from '../config'
import type { EngineUpgrade } from './upgrade'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { mkdir } from 'node:fs/promises'
import { sql } from 'drizzle-orm'
import * as schema from '../../database/schema'
import { lockDataDir } from './lock'
import { clearUpgradeFailure, closeDatabaseEngine, DatabaseCloseError, DatabaseUpgradeError, recordUpgradeFailure, recoverUpgrade, upgradeDataDir } from './upgrade'

export type StudioSchema = typeof schema
export type StudioDatabase = PgDatabase<PgQueryResultHKT, StudioSchema>

export interface DatabaseHandle {
  db: StudioDatabase
  /** Pass the startup error when closing a partially initialized Studio service. */
  close: (startupError?: unknown) => Promise<void>
  /** Set when an embedded data directory was moved to the current PostgreSQL version on opening. */
  upgrade?: EngineUpgrade
}

/**
 * Opens the Studio metadata database: a PostgreSQL server when a connection
 * URL is configured, otherwise an embedded PGlite data directory (ADR 0011).
 */
export async function openDatabase (database: StudioConfig['database'] | { kind: 'memory' }): Promise<DatabaseHandle> {
  if (database.kind === 'postgres') {
    const [{ Pool }, { drizzle }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres')])
    const pool = new Pool({ connectionString: database.url, max: 10 })
    return {
      db: drizzle(pool, { schema }) as unknown as StudioDatabase,
      close: () => pool.end(),
    }
  }

  const [{ PGlite }, { drizzle }] = await Promise.all([import('@electric-sql/pglite'), import('drizzle-orm/pglite')])
  // PGlite starts PostgreSQL with `-F` (fsync off) by default. Studio keeps
  // fsync on so committed metadata also survives OS crashes; measured cost is
  // negligible for Studio's write volume. Desktop metadata is small, so the
  // buffer pool is reduced from the 128 MB default.
  const startParams = [...PGlite.defaultStartParams.filter(param => param !== '-F'), '-c', 'shared_buffers=16MB']
  let client: InstanceType<typeof PGlite>
  let unlock = async () => {}
  const reportReleaseFailure = (error: unknown) => console.warn('[studio] Could not release the database lock', error)
  let upgrade: EngineUpgrade | undefined
  if (database.kind === 'memory') {
    client = new PGlite({ startParams })
  } else {
    // The lock comes first: an upgrade that an earlier start left unfinished
    // is completed before anything creates the data directory (ADR 0011).
    unlock = await lockDataDir(database.dataDir)
    try {
      await clearUpgradeFailure(database.dataDir)
      upgrade = await recoverUpgrade(database.dataDir)
      await mkdir(database.dataDir, { recursive: true })
      // Data from an earlier PostgreSQL version moves over once, with a backup.
      upgrade ??= await upgradeDataDir(database.dataDir, dataDir => new PGlite(dataDir, { startParams }))
      client = new PGlite(database.dataDir, { startParams })
    } catch (error) {
      // Final for this process (useStudio does not retry it), and shown by the desktop app.
      const failure = error instanceof DatabaseUpgradeError
        ? error
        : new DatabaseUpgradeError(`The database in ${database.dataDir} could not be prepared: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
      await recordUpgradeFailure(database.dataDir, failure)
      if (!(failure instanceof DatabaseCloseError)) {
        await unlock().catch(reportReleaseFailure)
      }
      throw failure
    }
  }

  const close = async (startupError?: unknown) => {
    if (database.kind === 'memory') {
      return client.close()
    }
    try {
      await closeDatabaseEngine(client, startupError)
    } catch (error) {
      if (startupError !== undefined && error instanceof DatabaseCloseError) {
        await recordUpgradeFailure(database.dataDir, error)
      }
      throw error
    }
    // On shutdown the caller needs the release error. During startup keep the original failure.
    return startupError === undefined ? unlock() : unlock().catch(reportReleaseFailure)
  }
  try {
    await client.waitReady
  } catch (error) {
    await close(error)
    throw error
  }
  return {
    ...(upgrade ? { upgrade } : {}),
    db: drizzle(client, { schema }) as unknown as StudioDatabase,
    close,
  }
}

/** Whether the database answers a trivial query, for the readiness probe. */
export async function databaseReachable (db: StudioDatabase): Promise<boolean> {
  try {
    await db.execute(sql`select 1`)
    return true
  } catch {
    return false
  }
}
