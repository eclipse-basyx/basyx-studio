import { readFile, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

// Engine upgrades of the embedded database (ADR 0011, gate 5). PGlite's
// files belong to one PostgreSQL major version: PGlite 0.6 runs PostgreSQL
// 19 and refuses a data directory that PGlite 0.5 wrote with PostgreSQL 18.
// Such a directory is dumped with the engine that wrote it (bundled under an
// alias), restored into a new directory with the current engine, and kept
// next to it as a backup. Without Nitro, so the tests run it directly.

/** The PostgreSQL major version of the bundled PGlite; a test checks it against the engine. */
export const engineMajor = 19

/**
 * The engine and pg_dump of an earlier PostgreSQL major version that Studio
 * can move data from. Literal imports, so the server build bundles them.
 */
async function legacyEngine (major: number): Promise<{ PGlite: PGliteClass, pgDump: PgDump } | undefined> {
  if (major !== 18) {
    return undefined
  }
  const [{ PGlite }, { pgDump }] = await Promise.all([import('pglite-pg18'), import('pglite-tools-pg18/pg_dump')])
  return { PGlite: PGlite as unknown as PGliteClass, pgDump: pgDump as unknown as PgDump }
}

export interface EngineUpgrade {
  from: number
  to: number
  /** The previous data directory, kept as it was. */
  backup: string
}

interface DumpingEngine {
  waitReady: Promise<void>
  close: () => Promise<void>
}

type PGliteClass = new (dataDir: string) => DumpingEngine
type PgDump = (options: { pg: DumpingEngine }) => Promise<{ text: () => Promise<string> }>

/** The PostgreSQL major version that initialized a data directory; `undefined` for a new or empty one. */
export async function dataDirMajor (dataDir: string): Promise<number | undefined> {
  try {
    const version = Number.parseInt((await readFile(join(dataDir, 'PG_VERSION'), 'utf8')).trim(), 10)
    return Number.isFinite(version) ? version : undefined
  } catch {
    return undefined
  }
}

/**
 * A dump that `exec` restores: without the `\restrict` and `\unrestrict`
 * lines of newer pg_dump releases, which are psql commands and no SQL.
 */
export function restorableDump (dump: string): string {
  return dump.split('\n').filter(line => !/^\\(?:un)?restrict\b/.test(line)).join('\n')
}

function stamp (now: Date): string {
  return now.toISOString().replaceAll(/[:.]/g, '-')
}

/**
 * Moves the data directory to the current engine if an earlier one wrote it,
 * and answers what it did; `undefined` when nothing needed moving. On failure
 * the data directory stays as it was. `open` is the current engine.
 */
export async function upgradeDataDir (
  dataDir: string,
  open: (dataDir: string) => Promise<{ exec: (sql: string) => Promise<unknown>, close: () => Promise<void> }>,
  options: { now?: Date } = {},
): Promise<EngineUpgrade | undefined> {
  const from = await dataDirMajor(dataDir)
  if (from === undefined || from === engineMajor) {
    return undefined
  }
  const legacy = await legacyEngine(from)
  if (!legacy) {
    throw new Error(`The database in ${dataDir} was written by PostgreSQL ${from}, which this version of Studio cannot read or upgrade (it runs PostgreSQL ${engineMajor}).`)
  }

  const { PGlite, pgDump } = legacy
  // The engine that wrote the data, with its own defaults: it only reads.
  const source = new PGlite(dataDir)
  let dump: string
  try {
    await source.waitReady
    dump = restorableDump(await (await pgDump({ pg: source })).text())
  } finally {
    await source.close()
  }

  const next = `${dataDir}.upgrade`
  await rm(next, { recursive: true, force: true })
  try {
    const target = await open(next)
    try {
      await target.exec(dump)
    } finally {
      await target.close()
    }
  } catch (error) {
    await rm(next, { recursive: true, force: true })
    throw new Error(`The database in ${dataDir} could not be moved from PostgreSQL ${from} to ${engineMajor}; it is unchanged.`, { cause: error })
  }

  const backup = join(dirname(dataDir), `${basename(dataDir)}-backup-pg${from}-${stamp(options.now ?? new Date())}`)
  await rename(dataDir, backup)
  await rename(next, dataDir)
  return { from, to: engineMajor, backup }
}
