// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { StudioDatabase } from '~~/server/lib/database/client'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { PGlite as PGlite18 } from 'pglite-pg18'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as schema from '~~/server/database/schema'
import { openDatabase } from '~~/server/lib/database/client'
import { lockDataDir } from '~~/server/lib/database/lock'
import { applyMigrations, loadMigrationsFromDirectory } from '~~/server/lib/database/migrate'
import { DatabaseUpgradeError, dataDirMajor, engineMajor, upgradeDataDir } from '~~/server/lib/database/upgrade'

// ADR 0011, gate 5: a desktop data directory that PGlite 0.5 wrote with
// PostgreSQL 18 opens with PGlite 0.6 (PostgreSQL 19) after the move, with
// every row, binary data, generated columns, sequences and the migration
// history, and the previous directory kept as a backup. An interrupted move
// is finished or undone on the next start; a failed one leaves the data as
// it was and records why. Studio 0.2.3 could not open such data at all.

const migrationsDirectory = new URL('../../server/database/migrations', import.meta.url).pathname
const multiline = 'first line\nsecond line'

describe('engine upgrades of the embedded database (ADR 0011)', () => {
  const directories: string[] = []
  async function scratch () {
    const directory = await mkdtemp(join(tmpdir(), 'studio-upgrade-'))
    directories.push(directory)
    return directory
  }

  afterEach(async () => {
    await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
  })

  /**
   * A Studio database as PGlite 0.5 left it: migrated, with an
   * infrastructure, a branding asset (binary data, generated columns), text
   * over several lines and a table with a sequence.
   */
  async function postgres18 (dataDir: string, note = multiline) {
    const old = new PGlite18(dataDir)
    await old.waitReady
    await applyMigrations(drizzle(old as unknown as PGlite, { schema }) as unknown as StudioDatabase, await loadMigrationsFromDirectory(migrationsDirectory))
    await old.query(
      `insert into infrastructures (id, name, endpoints, security, created_by) values ($1, $2, $3, $4, $5)`,
      ['infra-1', 'Kept', JSON.stringify([{ type: 'aasRepository', url: 'https://aas.example' }]), JSON.stringify({ mode: 'unsecured' }), 'test'],
    )
    await old.query(`insert into branding_assets (slot, content_type, content, updated_by) values ('logo', 'image/png', $1, 'test')`, [new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x00, 0xFF])])
    await old.exec('create table public.notes (id serial primary key, body text)')
    await old.query('insert into public.notes (body) values ($1), ($2)', [note, 'another'])
    await old.close()
  }

  /** Opens the data directory as Studio does and reads what the old one held. */
  async function openAndRead (dataDir: string) {
    const handle = await openDatabase({ kind: 'pglite', dataDir })
    try {
      const infrastructures = await handle.db.execute<{ name: string }>('select name from public.infrastructures')
      const notes = await handle.db.execute<{ body: string }>('select body from public.notes order by id')
      const assets = await handle.db.execute<{ hex: string, size: number, version: string }>(`select encode(content, 'hex') as hex, size, version from public.branding_assets`)
      // The sequence goes on where the old one stopped.
      const next = await handle.db.execute<{ id: number }>(`insert into public.notes (body) values ('new') returning id`)
      return {
        upgrade: handle.upgrade,
        names: infrastructures.rows.map(row => row.name),
        notes: notes.rows.map(row => row.body),
        assets: assets.rows,
        nextId: next.rows[0]!.id,
      }
    } finally {
      await handle.close()
    }
  }

  /** A data directory upgraded once: the new one in place, the old one as backup. */
  async function upgraded (root: string) {
    const dataDir = join(root, 'db')
    await postgres18(dataDir)
    const { upgrade } = await openAndRead(dataDir)
    return { dataDir, backup: upgrade!.backup }
  }

  const leftovers = async (root: string) => (await readdir(root)).filter(name => /\.upgrad/.test(name))

  it('knows the PostgreSQL version of the bundled engine', async () => {
    const pg = new PGlite()
    const { rows } = await pg.query<{ server_version_num: string }>('show server_version_num')
    await pg.close()
    expect(Math.floor(Number(rows[0]!.server_version_num) / 10_000)).toBe(engineMajor)
  })

  it('moves PostgreSQL 18 data to the current engine once, keeping a backup', async () => {
    const root = await scratch()
    const dataDir = join(root, 'db')
    await postgres18(dataDir)
    expect(await dataDirMajor(dataDir)).toBe(18)

    const result = await openAndRead(dataDir)
    expect(result).toMatchObject({
      upgrade: { from: 18, to: engineMajor },
      names: ['Kept'],
      notes: [multiline, 'another'],
      assets: [{ hex: '89504e4700ff', size: 6 }],
      nextId: 3,
    })
    expect(result.assets[0]!.version).toHaveLength(12)
    expect(await dataDirMajor(dataDir)).toBe(engineMajor)
    const backup = (await readdir(root)).find(name => name.startsWith('db-backup-pg18-'))
    expect(backup).toBeDefined()
    expect(await dataDirMajor(join(root, backup!))).toBe(18)
    expect(await leftovers(root)).toEqual([])

    // The migration history came along: nothing applies again, and a second start changes nothing.
    const again = await openDatabase({ kind: 'pglite', dataDir })
    try {
      expect(again.upgrade).toBeUndefined()
      expect(await applyMigrations(again.db, await loadMigrationsFromDirectory(migrationsDirectory))).toEqual([])
    } finally {
      await again.close()
    }
  })

  it('keeps text whose lines look like psql commands', async () => {
    // pglite-tools' pg_dump drops lines that start with \restrict; the rows never go through it.
    const note = 'before\n\\restrict user text\n\\unrestrict user text\nafter'
    const dataDir = join(await scratch(), 'db')
    await postgres18(dataDir, note)
    expect((await openAndRead(dataDir)).notes).toEqual([note, 'another'])
  })

  it.each([18, engineMajor])('reports a failed PostgreSQL %i start without retrying against its own lock', async major => {
    const dataDir = join(await scratch(), 'db')
    await mkdir(dataDir)
    // An incomplete cluster fails initialization. PGlite.close() awaits the same rejected promise.
    await writeFile(join(dataDir, 'PG_VERSION'), `${major}\n`)
    const opening = openDatabase({ kind: 'pglite', dataDir })
    await expect(opening).rejects.toBeInstanceOf(DatabaseUpgradeError)
    await expect(opening).rejects.toThrow(/failed to initialize/i)
    expect(await readFile(dataDir + '.upgrade-failed', 'utf8')).toMatch(/failed to initialize/i)
    await expect(lockDataDir(dataDir, { timeoutMs: 0 })).rejects.toThrow(/in use/)
  })

  function failNextClose (prototype: PGlite | PGlite18) {
    const close = prototype.close
    return vi.spyOn(prototype, 'close').mockImplementationOnce(async function (this: PGlite & PGlite18) {
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- Vitest binds the engine instance to the spy.
      await close.call(this)
      throw new Error('simulated close failure')
    })
  }

  it.each([undefined, new Error('migration failed')])('retains the lock if closing the active database fails (startup error: %s)', async failure => {
    const dataDir = join(await scratch(), 'db')
    const handle = await openDatabase({ kind: 'pglite', dataDir })
    const spy = failNextClose(PGlite.prototype)
    try {
      await expect(handle.close(failure)).rejects.toThrow(/simulated close failure/)
      await expect(lockDataDir(dataDir, { timeoutMs: 0 })).rejects.toThrow(/in use/)
      if (failure) {
        expect(await readFile(dataDir + '.upgrade-failed', 'utf8')).toContain(failure.message)
      }
    } finally {
      spy.mockRestore()
    }
  })

  it.each(['source', 'target'])('keeps the lock when the %s engine fails to close', async engine => {
    const dataDir = join(await scratch(), 'db')
    const old = new PGlite18(dataDir)
    await old.waitReady
    await old.close()
    const spy = failNextClose(engine === 'source' ? PGlite18.prototype : PGlite.prototype)
    try {
      await expect(openDatabase({ kind: 'pglite', dataDir })).rejects.toThrow(/remains locked/)
      expect(await readFile(dataDir + '.upgrade-failed', 'utf8')).toContain('simulated close failure')
      const owner = JSON.parse(await readFile(join(dataDir + '.lock', '1'), 'utf8'))
      expect(owner.released).toBeUndefined()
      await expect(lockDataDir(dataDir, { timeoutMs: 0 })).rejects.toThrow(/in use/)
      expect(await readFile(dataDir + '.upgrading', 'utf8')).toContain('converting')
    } finally {
      spy.mockRestore()
    }
  })

  it('copies rows in batches of any size', async () => {
    const dataDir = join(await scratch(), 'db')
    await postgres18(dataDir)
    // Every row a batch of its own.
    const upgrade = await upgradeDataDir(dataDir, next => new PGlite(next), { batchBytes: 1 })
    expect(upgrade).toMatchObject({ from: 18, to: engineMajor })
    expect((await openAndRead(dataDir)).notes).toEqual([multiline, 'another'])
  })

  it('completes a swap that stopped after the old directory was moved aside', async () => {
    const root = await scratch()
    const { dataDir, backup } = await upgraded(root)
    // As if Studio stopped between the two renames: no data directory.
    await rename(dataDir, `${dataDir}.upgrade`)
    await writeFile(`${dataDir}.upgrading`, JSON.stringify({ phase: 'restored', from: 18, backup }))

    expect(await openAndRead(dataDir)).toMatchObject({ upgrade: { from: 18, to: engineMajor, backup }, names: ['Kept'] })
    expect(await dataDirMajor(backup)).toBe(18)
    expect(await leftovers(root)).toEqual([])
  })

  it('completes a swap that stopped before the old directory was moved aside', async () => {
    const root = await scratch()
    const { dataDir, backup } = await upgraded(root)
    // The restored directory is complete, the old one still in place.
    await rename(dataDir, `${dataDir}.upgrade`)
    await rename(backup, dataDir)
    await writeFile(`${dataDir}.upgrading`, JSON.stringify({ phase: 'restored', from: 18, backup }))

    expect(await openAndRead(dataDir)).toMatchObject({ upgrade: { from: 18, to: engineMajor, backup }, names: ['Kept'] })
    expect(await dataDirMajor(backup)).toBe(18)
  })

  it('removes the state of a swap that completed before Studio stopped', async () => {
    const root = await scratch()
    const { dataDir, backup } = await upgraded(root)
    await writeFile(`${dataDir}.upgrading`, JSON.stringify({ phase: 'restored', from: 18, backup }))
    await writeFile(`${dataDir}.upgrading.draft`, '{')

    expect(await openAndRead(dataDir)).toMatchObject({ upgrade: { from: 18, to: engineMajor, backup }, names: ['Kept'] })
    expect(await leftovers(root)).toEqual([])
  })

  it('starts a conversion again that stopped before it was restored', async () => {
    const root = await scratch()
    const dataDir = join(root, 'db')
    await postgres18(dataDir)
    // A partial copy, and the state of a conversion in progress.
    await mkdir(`${dataDir}.upgrade`)
    await writeFile(join(`${dataDir}.upgrade`, 'PG_VERSION'), '19\n')
    await writeFile(`${dataDir}.upgrading`, JSON.stringify({ phase: 'converting', from: 18, backup: join(root, 'unused') }))

    expect(await openAndRead(dataDir)).toMatchObject({ upgrade: { from: 18, to: engineMajor }, names: ['Kept'] })
    expect(await leftovers(root)).toEqual([])
  })

  it('removes a copy without a state file, but never in place of a missing data directory', async () => {
    const root = await scratch()
    const { dataDir } = await upgraded(root)
    await mkdir(`${dataDir}.upgrade`)
    expect((await openAndRead(dataDir)).names).toEqual(['Kept'])
    expect(await leftovers(root)).toEqual([])

    await rename(dataDir, `${dataDir}.upgrade`)
    await expect(openDatabase({ kind: 'pglite', dataDir })).rejects.toThrow(/without an upgrade state/)
    expect(await dataDirMajor(`${dataDir}.upgrade`)).toBe(engineMajor)
    expect(await readFile(`${dataDir}.upgrade-failed`, 'utf8')).toMatch(/without an upgrade state/)
  })

  it('leaves everything as it is when the upgrade state cannot be read', async () => {
    const root = await scratch()
    const { dataDir, backup } = await upgraded(root)
    await rename(dataDir, `${dataDir}.upgrade`)
    await writeFile(`${dataDir}.upgrading`, '{"phase":')
    await expect(openDatabase({ kind: 'pglite', dataDir })).rejects.toThrow(/cannot be read/)
    expect((await readdir(root)).toSorted()).toEqual(['db.lock', 'db.upgrade', 'db.upgrade-failed', 'db.upgrading', basename(backup)].toSorted())
  })

  it('leaves data of an engine it cannot read as it is, and records why', async () => {
    const dataDir = join(await scratch(), 'db')
    await mkdir(dataDir)
    await writeFile(join(dataDir, 'PG_VERSION'), '16\n')
    await expect(openDatabase({ kind: 'pglite', dataDir })).rejects.toThrow(/written by PostgreSQL 16/)
    expect(await readFile(join(dataDir, 'PG_VERSION'), 'utf8')).toBe('16\n')
    expect(await readFile(`${dataDir}.upgrade-failed`, 'utf8')).toMatch(/written by PostgreSQL 16/)
  })
})
