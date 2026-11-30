import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { legacyEnginePackages, upgradeStateSuffix } from '#shared/database-upgrade'

// Engine upgrades of the embedded database (ADR 0011, gate 5). PGlite's
// files belong to one PostgreSQL major version: PGlite 0.6 runs PostgreSQL
// 19 and refuses a data directory that PGlite 0.5 wrote with PostgreSQL 18.
// Such a directory is dumped with the engine that wrote it (bundled under an
// alias), restored into a new directory with the current engine, and kept
// next to it as a backup. Without Nitro, so the tests run it directly.
//
// While it runs, `<dataDir>.upgrading` records the step it is at, so a start
// after an interruption finishes or undoes it under the directory lock
// instead of finding no data directory and creating an empty one; the
// desktop app also waits for the service longer while the file exists.

/** The PostgreSQL major version of the bundled PGlite; a test checks it against the engine. */
export const engineMajor = 19

/**
 * The engine and pg_dump of an earlier PostgreSQL major version that Studio
 * can move data from. Imported by names held in variables, so the server
 * build does not trace them: traced, the alias (also named
 * @electric-sql/pglite) would take the current engine's place in .output.
 */
async function legacyEngine (major: number): Promise<{ PGlite: PGliteClass, pgDump: PgDump } | undefined> {
  if (major !== 18) {
    return undefined
  }
  const engine: string = legacyEnginePackages.pglite
  const dump = `${legacyEnginePackages.pgDump}/pg_dump`
  const [{ PGlite }, { pgDump }] = await Promise.all([
    import(engine) as Promise<{ PGlite: PGliteClass }>,
    import(dump) as Promise<{ pgDump: PgDump }>,
  ])
  return { PGlite, pgDump }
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

/** Where an upgrade is: converting (the data directory is untouched) or restored (the new one is complete). */
interface UpgradeState {
  phase: 'converting' | 'restored'
  from: number
  backup: string
}

const statePath = (dataDir: string) => `${dataDir}${upgradeStateSuffix}`
const nextPath = (dataDir: string) => `${dataDir}.upgrade`

async function exists (path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false)
}

/** Writes the state atomically: a crash leaves the previous one or the new one. */
async function writeState (dataDir: string, state: UpgradeState): Promise<void> {
  const draft = `${statePath(dataDir)}.draft`
  await writeFile(draft, JSON.stringify(state), { flush: true })
  await rename(draft, statePath(dataDir))
}

async function readState (dataDir: string): Promise<UpgradeState | undefined> {
  try {
    return JSON.parse(await readFile(statePath(dataDir), 'utf8')) as UpgradeState
  } catch {
    return undefined
  }
}

/**
 * Puts the restored directory in the data directory's place and the old one
 * at `backup`. Repeatable after an interruption at any point; if the second
 * rename fails, the old directory goes back.
 */
async function promote (dataDir: string, backup: string): Promise<void> {
  const next = nextPath(dataDir)
  if (!await exists(next)) {
    // Promoted before the state file was removed.
    return
  }
  if (await exists(dataDir)) {
    await rename(dataDir, backup)
  }
  try {
    await rename(next, dataDir)
  } catch (error) {
    if (!await exists(dataDir) && await exists(backup)) {
      await rename(backup, dataDir)
    }
    throw error
  }
}

/**
 * Finishes or undoes an upgrade that an earlier start left unfinished; call
 * it under the directory lock, before anything creates the data directory.
 * Answers the upgrade if it finished one.
 */
export async function recoverUpgrade (dataDir: string): Promise<EngineUpgrade | undefined> {
  const state = await readState(dataDir)
  if (!state) {
    if (await exists(nextPath(dataDir))) {
      // A restore without a state file never completed.
      await rm(nextPath(dataDir), { recursive: true, force: true })
    }
    return undefined
  }
  if (state.phase === 'restored') {
    await promote(dataDir, state.backup)
    await rm(statePath(dataDir), { force: true })
    return { from: state.from, to: engineMajor, backup: state.backup }
  }
  // Interrupted while converting: the data directory is as it was, so it starts again.
  await rm(nextPath(dataDir), { recursive: true, force: true })
  await rm(statePath(dataDir), { force: true })
  return undefined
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
  const backup = join(dirname(dataDir), `${basename(dataDir)}-backup-pg${from}-${stamp(options.now ?? new Date())}`)
  const next = nextPath(dataDir)
  await writeState(dataDir, { phase: 'converting', from, backup })
  try {
    // The engine that wrote the data, with its own defaults: it only reads.
    const source = new PGlite(dataDir)
    let dump: string
    try {
      await source.waitReady
      dump = restorableDump(await (await pgDump({ pg: source })).text())
    } finally {
      await source.close()
    }
    await rm(next, { recursive: true, force: true })
    const target = await open(next)
    try {
      await target.exec(dump)
    } finally {
      await target.close()
    }
  } catch (error) {
    await rm(next, { recursive: true, force: true })
    await rm(statePath(dataDir), { force: true })
    throw new Error(`The database in ${dataDir} could not be moved from PostgreSQL ${from} to ${engineMajor}; it is unchanged.`, { cause: error })
  }

  // From here on a start after an interruption completes the swap (recoverUpgrade).
  await writeState(dataDir, { phase: 'restored', from, backup })
  await promote(dataDir, backup)
  await rm(statePath(dataDir), { force: true })
  return { from, to: engineMajor, backup }
}
