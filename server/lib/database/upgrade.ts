// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { legacyEnginePackages, upgradeFailureSuffix, upgradeStateSuffix } from '#shared/database-upgrade'

// Engine upgrades of the embedded database (ADR 0011, gate 5). PGlite's
// files belong to one PostgreSQL major version: PGlite 0.6 runs PostgreSQL
// 19 and refuses a data directory that PGlite 0.5 wrote with PostgreSQL 18.
// Such a directory is opened with the engine that wrote it (bundled under an
// alias) and moved into a new directory with the current engine: the schema
// through pg_dump, the rows table by table in batches, then indexes and
// constraints. Every table must then match the original before the new
// directory takes the old one's place; the old one is kept as a backup.
// Without Nitro, so the tests run it directly.
//
// While it runs, `<dataDir>.upgrading` records the step it is at, so a start
// after an interruption finishes or undoes it under the directory lock
// instead of finding no data directory and creating an empty one; the
// desktop app also waits for the service longer while the file exists. A
// failure is final for the process and recorded in `<dataDir>.upgrade-failed`
// for the desktop app to show.

/** The PostgreSQL major version of the bundled PGlite; a test checks it against the engine. */
export const engineMajor = 19

/** Rows copied per batch, by their size in the source; one large row is a batch of its own. */
const defaultBatchBytes = 8 * 1024 * 1024

/** A database preparation failure that Studio must not retry in this process. */
export class DatabaseUpgradeError extends Error {
  override name = 'DatabaseUpgradeError'
}

/** A failed close leaves the engine's ownership of its files uncertain. */
export class DatabaseCloseError extends DatabaseUpgradeError {}

/** Keep the original failure visible to the desktop app even if cleanup also fails. */
export async function closeDatabaseEngine (engine: UpgradeEngine, failure?: unknown) {
  try {
    await engine.close()
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    const original = failure instanceof Error ? failure.message : String(failure)
    const prefix = failure === undefined || original === reason ? '' : `${original}. `
    throw new DatabaseCloseError(`${prefix}Could not close the embedded database: ${reason}. The directory remains locked.`, { cause: failure ?? error })
  }
}

async function withUpgradeEngine<T> (engine: UpgradeEngine, run: () => Promise<T>): Promise<T> {
  let failure: unknown
  try {
    await engine.waitReady
    return await run()
  } catch (error) {
    failure = error
    throw error
  } finally {
    await closeDatabaseEngine(engine, failure)
  }
}

export interface EngineUpgrade {
  from: number
  to: number
  /** The previous data directory, kept as it was. */
  backup: string
}

/** What the upgrade needs of an engine, old or current. */
export interface UpgradeEngine {
  waitReady: Promise<void>
  exec: (sql: string) => Promise<unknown>
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>
  close: () => Promise<void>
}

interface LegacyPGliteClass {
  defaultStartParams: string[]
  new (dataDir: string, options: { startParams: string[] }): UpgradeEngine
}

type PgDump = (options: { pg: UpgradeEngine, args?: string[] }) => Promise<{ text: () => Promise<string> }>

/**
 * The engine and pg_dump of an earlier PostgreSQL major version that Studio
 * can move data from. Imported by names held in variables, so the server
 * build does not trace them: traced, the alias (also named
 * @electric-sql/pglite) would take the current engine's place in .output.
 */
async function legacyEngine (major: number): Promise<{ PGlite: LegacyPGliteClass, pgDump: PgDump } | undefined> {
  if (major !== 18) {
    return undefined
  }
  const engine: string = legacyEnginePackages.pglite
  const dump = `${legacyEnginePackages.pgDump}/pg_dump`
  const [{ PGlite }, { pgDump }] = await Promise.all([
    import(engine) as Promise<{ PGlite: LegacyPGliteClass }>,
    import(dump) as Promise<{ pgDump: PgDump }>,
  ])
  return { PGlite, pgDump }
}

function errorCode (error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code
}

/**
 * The PostgreSQL major version that initialized a data directory; `undefined`
 * for a new or empty one. Any other failure to read it is an error: an
 * unreadable directory is no new one.
 */
export async function dataDirMajor (dataDir: string): Promise<number | undefined> {
  let text: string
  try {
    text = await readFile(join(dataDir, 'PG_VERSION'), 'utf8')
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return undefined
    }
    throw error
  }
  const version = Number.parseInt(text.trim(), 10)
  if (!Number.isFinite(version)) {
    throw new DatabaseUpgradeError(`${join(dataDir, 'PG_VERSION')} names no PostgreSQL version.`)
  }
  return version
}

/** Whether a path exists; failures other than its absence are errors, so nothing is taken for missing that is not. */
async function exists (path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return false
    }
    throw error
  }
}

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`

/** The tables of the user schemas. */
async function tables (pg: UpgradeEngine): Promise<Array<{ schema: string, name: string }>> {
  const { rows } = await pg.query<{ schema: string, name: string }>(
    `select table_schema as schema, table_name as name from information_schema.tables
     where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema') order by 1, 2`,
  )
  return rows
}

async function sequences (pg: UpgradeEngine): Promise<Array<{ schema: string, name: string }>> {
  const { rows } = await pg.query<{ schema: string, name: string }>(
    `select sequence_schema as schema, sequence_name as name from information_schema.sequences order by 1, 2`,
  )
  return rows
}

/**
 * Every table's row count and a digest of its rows, in any order, and every
 * sequence's position. A copy must give the same before it replaces the data.
 */
async function fingerprint (pg: UpgradeEngine): Promise<Map<string, string>> {
  // Values print the same way in both engines.
  await pg.exec(`SET TimeZone = 'UTC'; SET DateStyle = 'ISO, MDY'; SET IntervalStyle = 'postgres'; SET extra_float_digits = 1; SET bytea_output = 'hex'`)
  const result = new Map<string, string>()
  for (const { schema, name } of await tables(pg)) {
    const { rows } = await pg.query<{ count: string, digest: string | null }>(
      `select count(*)::text as count, md5(string_agg(md5(t::text), '' order by md5(t::text))) as digest from ${quote(schema)}.${quote(name)} t`,
    )
    result.set(`${schema}.${name}`, `${rows[0]!.count}:${rows[0]!.digest ?? ''}`)
  }
  for (const { schema, name } of await sequences(pg)) {
    const { rows } = await pg.query<{ value: string }>(`select last_value::text || ':' || is_called::text as value from ${quote(schema)}.${quote(name)}`)
    result.set(`sequence ${schema}.${name}`, rows[0]!.value)
  }
  return result
}

/** The tables and sequences whose content differs between two fingerprints. */
function differences (before: Map<string, string>, after: Map<string, string>): string[] {
  const names = new Set([...before.keys(), ...after.keys()])
  return [...names].filter(name => before.get(name) !== after.get(name)).toSorted()
}

/**
 * Copies a table's rows in batches of about `batchBytes`, as JSON, which
 * keeps every value (binary data, time stamps, text with any line in it).
 * Generated columns are computed again by the target.
 */
async function copyTable (source: UpgradeEngine, target: UpgradeEngine, schema: string, name: string, batchBytes: number): Promise<void> {
  const table = `${quote(schema)}.${quote(name)}`
  const { rows: columns } = await source.query<{ name: string, identity: string | null }>(
    `select column_name as name, identity_generation as identity from information_schema.columns
     where table_schema = $1 and table_name = $2 and is_generated = 'NEVER' order by ordinal_position`,
    [schema, name],
  )
  if (columns.length === 0) {
    return
  }
  const list = columns.map(column => quote(column.name)).join(', ')
  const overriding = columns.some(column => column.identity === 'ALWAYS') ? ' overriding system value' : ''
  const { rows: sizes } = await source.query<{ id: string, size: number }>(`select ctid::text as id, pg_column_size(t.*) as size from ${table} t order by ctid`)
  let batch: string[] = []
  let bytes = 0
  const flush = async () => {
    if (batch.length === 0) {
      return
    }
    const { rows } = await source.query<{ rows: string }>(
      `select coalesce(json_agg(row_to_json(t)), '[]')::text as rows from (select ${list} from ${table} where ctid = any($1::text::tid[])) t`,
      [`{${batch.map(id => `"${id}"`).join(',')}}`],
    )
    await target.query(`insert into ${table} (${list})${overriding} select ${list} from json_populate_recordset(null::${table}, $1::json)`, [rows[0]!.rows])
    batch = []
    bytes = 0
  }
  for (const { id, size } of sizes) {
    if (batch.length > 0 && bytes + size > batchBytes) {
      await flush()
    }
    batch.push(id)
    bytes += size
  }
  await flush()
}

/**
 * Copies the database: the schema without indexes and constraints, the rows
 * table by table, the sequences' positions, then indexes and constraints.
 * Only the schema goes through pg_dump; it never holds the data as text.
 */
async function copyDatabase (source: UpgradeEngine, target: UpgradeEngine, pgDump: PgDump, batchBytes: number): Promise<void> {
  await target.exec(await (await pgDump({ pg: source, args: ['--section=pre-data'] })).text())
  for (const { schema, name } of await tables(source)) {
    await copyTable(source, target, schema, name, batchBytes)
  }
  for (const { schema, name } of await sequences(source)) {
    const { rows } = await source.query<{ last: string, called: boolean }>(`select last_value::text as last, is_called as called from ${quote(schema)}.${quote(name)}`)
    await target.query(`select setval($1, $2::bigint, $3)`, [`${quote(schema)}.${quote(name)}`, rows[0]!.last, rows[0]!.called])
  }
  await target.exec(await (await pgDump({ pg: source, args: ['--section=post-data'] })).text())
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
const draftPath = (dataDir: string) => `${statePath(dataDir)}.draft`
const nextPath = (dataDir: string) => `${dataDir}.upgrade`
const failurePath = (dataDir: string) => `${dataDir}${upgradeFailureSuffix}`

/**
 * Writes the state atomically: a crash leaves the previous one or the new
 * one. The directory entry itself is not flushed, which journaling file
 * systems make durable soon enough for a state that recovery checks anyway.
 */
async function writeState (dataDir: string, state: UpgradeState): Promise<void> {
  await writeFile(draftPath(dataDir), JSON.stringify(state), { flush: true })
  await rename(draftPath(dataDir), statePath(dataDir))
}

/**
 * The state of an upgrade in progress; `undefined` only if there is none. A
 * state file that cannot be read or makes no sense is an error: recovering
 * from a wrong guess could drop the restored directory or the backup.
 */
async function readState (dataDir: string): Promise<UpgradeState | undefined> {
  let text: string
  try {
    text = await readFile(statePath(dataDir), 'utf8')
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return undefined
    }
    throw error
  }
  let state: Partial<UpgradeState> | null = null
  try {
    state = JSON.parse(text) as Partial<UpgradeState> | null
  } catch {
    // Reported below.
  }
  if (!state || (state.phase !== 'converting' && state.phase !== 'restored') || typeof state.from !== 'number' || typeof state.backup !== 'string' || state.backup === '') {
    throw new DatabaseUpgradeError(`The upgrade state ${statePath(dataDir)} cannot be read. Studio leaves ${dataDir}, ${nextPath(dataDir)} and any backup next to them as they are; restore the data directory from them by hand.`)
  }
  return state as UpgradeState
}

/** Renames, trying again while Windows (an antivirus, the indexer) holds a file in the directory. */
async function renameRetrying (from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      if (attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(errorCode(error) ?? '')) {
        throw error
      }
      await sleep(100 * 2 ** attempt)
    }
  }
}

/** Fails unless the data directory holds data of the current engine. */
async function expectCurrent (dataDir: string, backup: string): Promise<void> {
  const major = await dataDirMajor(dataDir)
  if (major !== engineMajor) {
    throw new DatabaseUpgradeError(`${dataDir} holds no PostgreSQL ${engineMajor} data after the upgrade (found ${major ?? 'none'}); the previous data is in ${backup}.`)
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
    // Promoted before the state file was removed, or something removed it.
    await expectCurrent(dataDir, backup)
    return
  }
  if (await exists(dataDir)) {
    await renameRetrying(dataDir, backup)
  }
  try {
    await renameRetrying(next, dataDir)
  } catch (error) {
    try {
      if (!await exists(dataDir) && await exists(backup)) {
        await renameRetrying(backup, dataDir)
      }
    } catch {
      throw new DatabaseUpgradeError(`The new database could not take the place of ${dataDir}, and the previous one could not be put back from ${backup}; both are kept.`, { cause: error })
    }
    throw new DatabaseUpgradeError(`The new database could not take the place of ${dataDir}; the previous one is back in place.`, { cause: error })
  }
}

/** Removes the record of an earlier failure; call it under the directory lock before trying again. */
export async function clearUpgradeFailure (dataDir: string): Promise<void> {
  await rm(failurePath(dataDir), { force: true })
}

/** Records why an upgrade failed, for the desktop app to show. */
export async function recordUpgradeFailure (dataDir: string, error: Error): Promise<void> {
  await writeFile(failurePath(dataDir), error.message).catch(() => {})
}

/**
 * Finishes or undoes an upgrade that an earlier start left unfinished; call
 * it under the directory lock, before anything creates the data directory.
 * Answers the upgrade if it finished one.
 */
export async function recoverUpgrade (dataDir: string): Promise<EngineUpgrade | undefined> {
  await rm(draftPath(dataDir), { force: true })
  const state = await readState(dataDir)
  const next = nextPath(dataDir)
  if (!state) {
    if (await exists(next)) {
      if (!await exists(dataDir)) {
        throw new DatabaseUpgradeError(`${dataDir} is missing and ${next} is there without an upgrade state; Studio leaves both as they are. Rename ${next} to ${basename(dataDir)} if it holds the data.`)
      }
      // A copy without a state file never completed.
      await rm(next, { recursive: true, force: true })
    }
    return undefined
  }
  if (state.phase === 'restored') {
    await promote(dataDir, state.backup)
    await expectCurrent(dataDir, state.backup)
    await rm(statePath(dataDir), { force: true })
    return { from: state.from, to: engineMajor, backup: state.backup }
  }
  // Interrupted while converting: the data directory is as it was, so it starts again.
  await rm(next, { recursive: true, force: true })
  await rm(statePath(dataDir), { force: true })
  return undefined
}

/**
 * Moves the data directory to the current engine if an earlier one wrote it,
 * and answers what it did; `undefined` when nothing needed moving. On failure
 * the data directory stays as it was. `open` opens a new directory with the
 * current engine.
 */
export async function upgradeDataDir (
  dataDir: string,
  open: (dataDir: string) => UpgradeEngine,
  options: { now?: Date, batchBytes?: number } = {},
): Promise<EngineUpgrade | undefined> {
  const from = await dataDirMajor(dataDir)
  if (from === undefined || from === engineMajor) {
    return undefined
  }
  const legacy = await legacyEngine(from)
  if (!legacy) {
    throw new DatabaseUpgradeError(`The database in ${dataDir} was written by PostgreSQL ${from}, which this version of Studio cannot read or upgrade (it runs PostgreSQL ${engineMajor}).`)
  }

  const { PGlite, pgDump } = legacy
  const backup = join(dirname(dataDir), `${basename(dataDir)}-backup-pg${from}-${stamp(options.now ?? new Date())}`)
  const next = nextPath(dataDir)
  await writeState(dataDir, { phase: 'converting', from, backup })
  try {
    // The engine that wrote the data, with fsync on as Studio runs it: opening
    // replays its log and checkpoints, and this directory becomes the backup.
    const source = new PGlite(dataDir, { startParams: PGlite.defaultStartParams.filter(param => param !== '-F') })
    await withUpgradeEngine(source, async () => {
      await rm(next, { recursive: true, force: true })
      const target = open(next)
      const changed = await withUpgradeEngine(target, async () => {
        await copyDatabase(source, target, pgDump, options.batchBytes ?? defaultBatchBytes)
        return differences(await fingerprint(source), await fingerprint(target))
      })
      if (changed.length > 0) {
        throw new Error(`The copy differs from the original in ${changed.join(', ')}.`)
      }
    })
  } catch (error) {
    // Leave the conversion state for recovery after this process exits.
    if (error instanceof DatabaseCloseError) {
      throw error
    }
    // Cleaning up must not hide why it failed.
    await Promise.allSettled([rm(next, { recursive: true, force: true }), rm(statePath(dataDir), { force: true })])
    const reason = error instanceof Error ? ` ${error.message}` : ''
    throw new DatabaseUpgradeError(`The database in ${dataDir} could not be moved from PostgreSQL ${from} to ${engineMajor}; it is unchanged.${reason}`, { cause: error })
  }

  // From here on a start after an interruption completes the swap (recoverUpgrade).
  await writeState(dataDir, { phase: 'restored', from, backup })
  await promote(dataDir, backup)
  await expectCurrent(dataDir, backup)
  await rm(statePath(dataDir), { force: true })
  return { from, to: engineMajor, backup }
}
