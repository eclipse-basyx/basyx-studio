import type { StudioDatabase } from '~~/server/lib/database/client'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { PGlite as PGlite18 } from 'pglite-pg18'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '~~/server/database/schema'
import { openDatabase } from '~~/server/lib/database/client'
import { applyMigrations, loadMigrationsFromDirectory } from '~~/server/lib/database/migrate'
import { dataDirMajor, engineMajor, restorableDump } from '~~/server/lib/database/upgrade'

// ADR 0011, gate 5: a desktop data directory that PGlite 0.5 wrote with
// PostgreSQL 18 opens with PGlite 0.6 (PostgreSQL 19) after a dump and
// restore, with every row and the migration history, and the previous
// directory kept as a backup. Studio 0.2.3 could not open such data.

const migrationsDirectory = new URL('../../server/database/migrations', import.meta.url).pathname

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

  it('knows the PostgreSQL version of the bundled engine', async () => {
    const pg = new PGlite()
    const { rows } = await pg.query<{ server_version_num: string }>('show server_version_num')
    await pg.close()
    expect(Math.floor(Number(rows[0]!.server_version_num) / 10_000)).toBe(engineMajor)
  })

  /** A Studio database as PGlite 0.5 left it: migrated, with a row. */
  async function postgres18 (dataDir: string) {
    const old = new PGlite18(dataDir)
    await old.waitReady
    await applyMigrations(drizzle(old as unknown as PGlite, { schema }) as unknown as StudioDatabase, await loadMigrationsFromDirectory(migrationsDirectory))
    await old.query(
      `insert into infrastructures (id, name, endpoints, security, created_by) values ($1, $2, $3, $4, $5)`,
      ['infra-1', 'Kept', JSON.stringify([{ type: 'aasRepository', url: 'https://aas.example' }]), JSON.stringify({ mode: 'unsecured' }), 'test'],
    )
    await old.close()
  }

  /** Opens the data directory as Studio does and answers the upgrade and the kept row. */
  async function openAndRead (dataDir: string) {
    const handle = await openDatabase({ kind: 'pglite', dataDir })
    try {
      const rows = await handle.db.execute<{ name: string }>('select name from public.infrastructures')
      return { upgrade: handle.upgrade, names: rows.rows.map(row => row.name) }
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

  it('moves PostgreSQL 18 data to the current engine once, keeping a backup', async () => {
    const root = await scratch()
    const dataDir = join(root, 'db')
    await postgres18(dataDir)
    expect(await dataDirMajor(dataDir)).toBe(18)

    const handle = await openDatabase({ kind: 'pglite', dataDir })
    try {
      expect(handle.upgrade).toMatchObject({ from: 18, to: engineMajor })
      // The data and the migration history came along: nothing applies again.
      expect(await applyMigrations(handle.db, await loadMigrationsFromDirectory(migrationsDirectory))).toEqual([])
      const rows = await handle.db.execute<{ name: string }>('select name from public.infrastructures')
      expect(rows.rows.map(row => row.name)).toEqual(['Kept'])
    } finally {
      await handle.close()
    }
    expect(await dataDirMajor(dataDir)).toBe(engineMajor)
    const backup = (await readdir(root)).find(name => name.startsWith('db-backup-pg18-'))
    expect(backup).toBeDefined()
    expect(await dataDirMajor(join(root, backup!))).toBe(18)
    expect((await readdir(root)).some(name => name.endsWith('.upgrade'))).toBe(false)

    // Opening again changes nothing.
    const again = await openDatabase({ kind: 'pglite', dataDir })
    expect(again.upgrade).toBeUndefined()
    await again.close()
  })

  it('completes a swap that stopped after the old directory was moved aside', async () => {
    const root = await scratch()
    const { dataDir, backup } = await upgraded(root)
    // As if Studio stopped between the two renames: no data directory.
    await rename(dataDir, `${dataDir}.upgrade`)
    await writeFile(`${dataDir}.upgrading`, JSON.stringify({ phase: 'restored', from: 18, backup }))

    expect(await openAndRead(dataDir)).toEqual({ upgrade: { from: 18, to: engineMajor, backup }, names: ['Kept'] })
    expect(await dataDirMajor(dataDir)).toBe(engineMajor)
    expect(await dataDirMajor(backup)).toBe(18)
    expect((await readdir(root)).filter(name => /\.upgrad/.test(name))).toEqual([])
  })

  it('completes a swap that stopped before the old directory was moved aside', async () => {
    const root = await scratch()
    const { dataDir, backup } = await upgraded(root)
    // The restored directory is complete, the old one still in place.
    await rename(dataDir, `${dataDir}.upgrade`)
    await rename(backup, dataDir)
    await writeFile(`${dataDir}.upgrading`, JSON.stringify({ phase: 'restored', from: 18, backup }))

    expect(await openAndRead(dataDir)).toEqual({ upgrade: { from: 18, to: engineMajor, backup }, names: ['Kept'] })
    expect(await dataDirMajor(backup)).toBe(18)
  })

  it('starts a conversion again that stopped before it was restored', async () => {
    const root = await scratch()
    const dataDir = join(root, 'db')
    await postgres18(dataDir)
    // A partial restore, and the state of a conversion in progress.
    await mkdir(`${dataDir}.upgrade`)
    await writeFile(join(`${dataDir}.upgrade`, 'PG_VERSION'), '19\n')
    await writeFile(`${dataDir}.upgrading`, JSON.stringify({ phase: 'converting', from: 18, backup: join(root, 'unused') }))

    const result = await openAndRead(dataDir)
    expect(result.upgrade).toMatchObject({ from: 18, to: engineMajor })
    expect(result.names).toEqual(['Kept'])
    expect((await readdir(root)).filter(name => /\.upgrad/.test(name))).toEqual([])
  })

  it('leaves data of an engine it cannot read as it is', async () => {
    const dataDir = join(await scratch(), 'db')
    await mkdir(dataDir)
    await writeFile(join(dataDir, 'PG_VERSION'), '16\n')
    await expect(openDatabase({ kind: 'pglite', dataDir })).rejects.toThrow(/written by PostgreSQL 16/)
    expect(await readFile(join(dataDir, 'PG_VERSION'), 'utf8')).toBe('16\n')
  })

  it('restores dumps without psql\'s restrict commands', () => {
    expect(restorableDump('\\restrict abc\nSET x = 1;\n\\unrestrict abc\n')).toBe('SET x = 1;\n')
  })
})
