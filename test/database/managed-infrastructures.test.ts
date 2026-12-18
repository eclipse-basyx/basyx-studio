// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { DatabaseHandle } from '~~/server/lib/database/client'
import type { Actor, StudioDeps } from '~~/server/lib/deps'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { eq } from 'drizzle-orm'
import { PglitePreparedQuery } from 'drizzle-orm/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { infrastructures } from '~~/server/database/schema'
import { ConfigurationError, loadStudioConfig } from '~~/server/lib/config'
import { SecretCipher } from '~~/server/lib/crypto/cipher'
import { openDatabase } from '~~/server/lib/database/client'
import { applyMigrations, loadMigrationsFromDirectory } from '~~/server/lib/database/migrate'
import { recordChecks } from '~~/server/lib/infrastructure-checks'
import { analyzeInfrastructureFile, parseInfrastructureFile, parseInfrastructureSources } from '~~/server/lib/infrastructure-file'
import { deleteInfrastructure, exportInfrastructures, getInfrastructure, importInfrastructures, listInfrastructures, reconcileManagedInfrastructures, reprobeInfrastructure, toInfrastructure, updateInfrastructure } from '~~/server/lib/infrastructures'
import { StudioProblem } from '~~/server/lib/problem'
import { checkTargets, targetHealth } from '~~/server/lib/targets/health'

const migrationsDirectory = new URL('../../server/database/migrations', import.meta.url).pathname

const env = {
  STUDIO_PUBLIC_URL: 'https://studio.example.org',
  STUDIO_DATA_KEY: randomBytes(32).toString('base64url'),
  STUDIO_OIDC_ISSUER: 'https://idp.example.org/realms/x',
  STUDIO_OIDC_CLIENT_ID: 'studio',
}

const admin: Actor = { subject: 'admin', name: 'Admin', roles: ['studio-admin'], isAdmin: true, sessionId: 's' } as Actor

const factory = `
version: 1
infrastructures:
  - key: factory-a
    name: Factory A
    template: mono-all
    endpoints:
      - { type: aasEnvironment, url: "https://basyx.example.org" }
    security:
      mode: deployment_client_credentials
      issuer: https://idp.example.org/realms/basyx
      clientId: studio
      scopes: [openid]
      clientSecret: { ref: "env:FACTORY_A_SECRET" }
  - key: lab
    name: Lab
    template: identifiable
    endpoints:
      - { type: aasRepository, url: "https://lab.example.org/aas" }
    security: { mode: unsecured }
`

describe('infrastructure file', () => {
  it('parses entries with their keys and the defaults of the API input', () => {
    const [first, second] = parseInfrastructureFile(factory, 'infrastructures.yaml')
    expect(first).toMatchObject({ key: 'factory-a', source: 'infrastructures.yaml', input: { name: 'Factory A', listSource: 'registry', allowPrivateNetwork: false } })
    expect(second?.input.security).toEqual({ mode: 'unsecured' })
  })

  it('treats an empty file as no infrastructures', () => {
    expect(parseInfrastructureFile('', 'empty.yaml')).toEqual([])
  })

  it('reports every problem with its place', () => {
    const broken = `
version: 2
extra: true
infrastructures:
  - key: Bad_Key
    name: X
    template: mono-all
    endpoints: [{ type: aasEnvironment, url: "ftp://x" }]
    security: { mode: unsecured }
    colour: blue
  - key: lab
    name: Lab
    template: identifiable
    endpoints: [{ type: aasRepository, url: "https://lab.example.org" }]
    security: { mode: unsecured }
  - key: lab
    name: Lab again
    template: identifiable
    endpoints: [{ type: aasRepository, url: "https://lab.example.org" }]
    security: { mode: unsecured }
`
    let message = ''
    try {
      parseInfrastructureFile(broken, 'broken.yaml')
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError)
      message = (error as Error).message
    }
    expect(message).toContain('extra: unknown field')
    expect(message).toContain('version: must be 1')
    expect(message).toContain('infrastructures[0] (Bad_Key).key:')
    expect(message).toContain('infrastructures[0] (Bad_Key).colour: unknown field')
    expect(message).toContain('infrastructures[0] (Bad_Key).endpoints.0.url')
    expect(message).toContain('infrastructures[2] (lab).key: declared more than once')
  })

  it('names the line of a YAML syntax error', () => {
    expect(() => parseInfrastructureFile('version: 1\ninfrastructures: [', 'syntax.yaml')).toThrow(/syntax\.yaml: invalid YAML at line/)
  })

  it('rejects a key declared in two sources', () => {
    const lab = 'version: 1\ninfrastructures:\n  - { key: lab, name: Lab, template: identifiable, endpoints: [{ type: aasRepository, url: "https://lab.example.org" }], security: { mode: unsecured } }\n'
    expect(() => parseInfrastructureSources([{ source: 'a.yaml', text: lab }, { source: 'STUDIO_INFRASTRUCTURES', text: lab }])).toThrow(/declared in both a\.yaml and STUDIO_INFRASTRUCTURES/)
  })
})

describe('managed infrastructures', () => {
  let handle: DatabaseHandle
  let deps: StudioDeps

  beforeAll(async () => {
    handle = await openDatabase({ kind: 'memory' })
    await applyMigrations(handle.db, await loadMigrationsFromDirectory(migrationsDirectory))
  })

  beforeEach(async () => {
    await handle.db.delete(infrastructures)
    const config = loadStudioConfig(env, 'hosted')
    deps = { config, db: handle.db, cipher: new SecretCipher(config.dataKey) }
  })

  afterAll(async () => {
    await handle.close()
  })

  const declare = (text: string) => reconcileManagedInfrastructures(deps, parseInfrastructureFile(text, 'infrastructures.yaml'))
  const rows = () => handle.db.select().from(infrastructures)

  it('creates, keeps, updates in place and removes declared infrastructures', async () => {
    expect(await declare(factory)).toMatchObject({ created: ['factory-a', 'lab'], updated: [], removed: [] })
    const [created] = await handle.db.select().from(infrastructures).where(eq(infrastructures.managedKey, 'factory-a'))
    expect(created).toMatchObject({ createdBy: 'deployment', probedAt: null, revision: 1 })
    expect(toInfrastructure(created!).managed).toBe(true)

    expect(await declare(factory)).toMatchObject({ created: [], updated: [], unchanged: ['factory-a', 'lab'] })

    const renamed = factory.replace('name: Factory A', 'name: Factory A (line 3)')
    expect(await declare(renamed)).toMatchObject({ updated: ['factory-a'], unchanged: ['lab'] })
    const [updated] = await handle.db.select().from(infrastructures).where(eq(infrastructures.managedKey, 'factory-a'))
    expect(updated).toMatchObject({ id: created!.id, name: 'Factory A (line 3)', revision: 2 })

    expect((await declare('version: 1\ninfrastructures: []')).removed.toSorted()).toEqual(['factory-a', 'lab'])
    expect(await rows()).toEqual([])
  })

  it.each([false, true])('shares discovery and recovers after an outage (admin retried: %s)', async retry => {
    let calls = 0
    let online = false
    const server = createServer((request, response) => {
      calls++
      response.writeHead(online ? 200 : 503, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ profiles: ['profile'] }))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') {
        throw new Error('Expected a TCP port')
      }
      deps.config.allowPrivateNetworkTargets = true
      await declare(`version: 1
infrastructures:
  - key: managed
    name: Managed
    template: mono-all
    endpoints: [{ type: aasEnvironment, url: "http://127.0.0.1:${address.port}" }]
    security: { mode: unsecured }
    allowPrivateNetwork: true
`)
      const visit = () => Promise.all([listInfrastructures(deps), listInfrastructures(deps), checkTargets(deps, 'stale')])
      const [first, , health] = await visit()
      expect(first[0]?.probedAt).toBeNull()
      expect(health[0]?.checks[0]?.endpoints[0]?.status).toBe(503)
      // The unprobed record and retry decision must come from the same snapshot.
      const reads = vi.spyOn(PglitePreparedQuery.prototype, 'execute')
      try {
        await listInfrastructures(deps)
        expect(reads).toHaveBeenCalledTimes(1)
        await getInfrastructure(deps, first[0]!.id)
        expect(reads).toHaveBeenCalledTimes(2)
      } finally {
        reads.mockRestore()
      }
      await visit()
      expect(calls).toBe(1)

      if (retry) {
        await reprobeInfrastructure(deps, first[0]!.id)
      }
      online = true
      const checkedAt = Date.parse(health[0]!.checks[0]!.checkedAt)
      await checkTargets(deps, 'all', undefined, checkedAt + 60_000)
      const [recovered] = await visit()
      expect(recovered[0]?.serviceProfiles).toEqual({ aasEnvironment: ['profile'] })
      expect(recovered[0]?.probedAt).not.toBeNull()
      expect(calls).toBe(retry ? 3 : 2)
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('opens a healthy target immediately and preserves a newer admin probe when a slow peer finishes', async () => {
    const started = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    const requests: string[] = []
    let fastStatus = 200
    const server = createServer(async (request, response) => {
      requests.push(request.url!)
      if (request.url === '/slow/description') {
        started.resolve(undefined)
        await release.promise
      }
      response.writeHead(request.url === '/fast/description' ? fastStatus : 200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ profiles: ['profile'] }))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') {
        throw new Error('Expected a TCP port')
      }
      deps.config.allowPrivateNetworkTargets = true
      await handle.db.insert(infrastructures).values(['fast', 'slow'].map(id => ({
        id, name: id, template: 'mono-all' as const, createdBy: 'deployment',
        endpoints: [{ type: 'aasEnvironment' as const, url: `http://127.0.0.1:${address.port}/${id}` }],
        allowPrivateNetwork: true, security: { mode: 'unsecured' as const },
      })))
      const list = listInfrastructures(deps)
      const newer = new Date(Date.now() + 60_000)
      try {
        await started.promise
        const direct = await getInfrastructure(deps, 'fast')
        expect(direct.serviceProfiles).toEqual({ aasEnvironment: ['profile'] })
        expect(requests.toSorted()).toEqual(['/fast/description', '/slow/description'])

        // The administrator clears the profile while the batch still waits for Slow.
        fastStatus = 404
        vi.useFakeTimers({ toFake: ['Date'], now: newer })
        await reprobeInfrastructure(deps, 'fast')
      } finally {
        vi.useRealTimers()
        release.resolve(undefined)
        await list
      }
      const fast = await getInfrastructure(deps, 'fast')
      expect(fast.probedAt).toEqual(newer)
      expect(fast.serviceProfiles).toEqual({ aasEnvironment: null })
      const health = (await targetHealth(deps)).find(item => item.targetId === 'fast')
      expect(health?.checks.map(check => check.endpoints[0]?.status)).toEqual([404, 200])
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it.each(['batch', 'administrator', 'rename'])('orders overlapping checks by start time when a %s probe waits on one endpoint', async initial => {
    const slow = Promise.withResolvers<undefined>()
    const fast = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    const rename = initial === 'rename'
    let first = true
    const server = createServer(async (request, response) => {
      const repository = request.url === '/shells/description'
      if (first && repository) {
        slow.resolve(undefined)
        await release.promise
      }
      const history = (rename ? !first : first) && !repository
      response.writeHead(repository || history ? 200 : 404, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ profiles: history ? ['history'] : ['shells'] }))
      if (first && !repository) {
        fast.resolve(undefined)
      }
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') {
        throw new Error('Expected a TCP port')
      }
      const url = `http://127.0.0.1:${address.port}`
      deps.config.allowPrivateNetworkTargets = true
      const input = {
        name: 'Plant', template: 'full' as const,
        endpoints: [{ type: 'aasRepository' as const, url: `${url}/shells` }, { type: 'submodelRepository' as const, url: `${url}/submodels` }],
        allowPrivateNetwork: true, security: { mode: 'unsecured' as const },
      }
      await handle.db.insert(infrastructures).values({ ...input, id: 'plant', createdBy: 'admin', probedAt: new Date(0) })
      const start = Date.now()
      vi.useFakeTimers({ toFake: ['Date'], now: start })
      const pending = rename
        ? updateInfrastructure(deps, admin, 'plant', 1, { ...input, name: 'South' }, 'rename')
        : (initial === 'batch' ? checkTargets(deps, 'all') : reprobeInfrastructure(deps, 'plant'))
      try {
        await Promise.all([slow.promise, fast.promise])
        first = false
        vi.setSystemTime(start + 100)
        await (rename ? checkTargets(deps, 'all') : reprobeInfrastructure(deps, 'plant'))
      } finally {
        vi.setSystemTime(start + 200)
        release.resolve(undefined)
        await pending
      }
      const plant = await getInfrastructure(deps, 'plant')
      expect(plant.probedAt).toEqual(new Date(start + 100))
      expect(plant.serviceProfiles).toEqual({ aasRepository: ['shells'], submodelRepository: rename ? ['history'] : null })
      const health = (await targetHealth(deps)).find(item => item.targetId === 'plant')
      expect(health?.checks.map(check => check.endpoints[1]?.status)).toEqual(rename ? [200, 404] : [404, 200])
    } finally {
      vi.useRealTimers()
      await new Promise(resolve => server.close(resolve))
    }
  })

  it.each([false, true])('discards checks of the old URL but keeps history across a rename (reordered: %s)', async reordered => {
    const started = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    const server = createServer(async (request, response) => {
      if (request.url === '/new/description') {
        started.resolve(undefined)
        await release.promise
      }
      response.writeHead(request.url === '/old/description' ? 503 : 200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ profiles: ['profile'] }))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') {
        throw new Error('Expected a TCP port')
      }
      const input = (path: string) => ({
        name: 'Plant', template: 'full' as const, security: { mode: 'unsecured' as const },
        endpoints: [
          { type: 'aasRepository' as const, url: `http://127.0.0.1:${address.port}/${path}` },
          { type: 'submodelRepository' as const, url: `http://127.0.0.1:${address.port}/sm` },
        ],
        allowPrivateNetwork: true,
      })
      deps.config.allowPrivateNetworkTargets = true
      await handle.db.insert(infrastructures).values({ ...input('old'), id: 'plant', probedAt: new Date(0), createdBy: 'admin' })
      const checks = async () => (await targetHealth(deps))[0]!.checks.map(check => check.endpoints[0]?.status)
      const edit = updateInfrastructure(deps, admin, 'plant', 1, input('new'), 'edit')
      try {
        await started.promise
        await reprobeInfrastructure(deps, 'plant')
        expect(await checks()).toEqual([503])
      } finally {
        release.resolve(undefined)
        await edit
      }
      expect(await checks()).toEqual([200])
      const rename = { ...input('new'), name: 'Renamed' }
      if (reordered) {
        rename.endpoints.reverse()
      }
      await updateInfrastructure(deps, admin, 'plant', 2, rename, 'rename')
      expect(await checks()).toEqual([200, 200])
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('discovers a recovered repository without replacing profiles already announced by another', async () => {
    await declare(`version: 1
infrastructures:
  - key: lab
    name: Lab
    template: full
    endpoints:
      - { type: aasRepository, url: "https://lab.example.org/aas" }
      - { type: submodelRepository, url: "https://lab.example.org/sm" }
    security: { mode: unsecured }
`)
    const lab = async () => (await rows()).find(row => row.managedKey === 'lab')!
    const { id, revision } = await lab()
    const sample = { latencyMs: 1, error: null }
    for (const online of [false, true]) {
      await recordChecks(deps, [{ id, revision, probe: {
        checkedAt: new Date(Number(online)).toISOString(),
        endpoints: [
          { ...sample, type: 'aasRepository', reachable: true, status: 200, profiles: online ? null : ['shells'] },
          { ...sample, type: 'submodelRepository', reachable: online, status: online ? 200 : 503, profiles: online ? ['history'] : null },
        ],
      } }])
    }
    expect((await lab()).serviceProfiles).toEqual({ aasRepository: ['shells'], submodelRepository: ['history'] })
    const health = await targetHealth(deps)
    expect(health.find(item => item.targetId === id)?.probedAt).toBe(new Date(1).toISOString())
  })

  it('rechecks a changed managed URL even when the previous address just answered', async () => {
    await declare(factory)
    const lab = (await rows()).find(row => row.managedKey === 'lab')!
    const now = Date.now()
    await recordChecks(deps, [{ id: lab.id, revision: lab.revision, probe: {
      checkedAt: new Date(now).toISOString(),
      endpoints: [{ type: 'aasRepository', reachable: true, status: 200, latencyMs: 1, error: null, profiles: null }],
    } }])
    const latest = async () => (await checkTargets(deps, 'stale', [lab.id], now)).find(item => item.targetId === lab.id)?.checks
    const before = await latest()
    await declare(factory.replace('name: Lab', 'name: Renamed'))
    expect(await latest()).toEqual(before)
    expect((await rows()).find(row => row.id === lab.id)).toMatchObject({
      name: 'Renamed', probedAt: new Date(now), serviceProfiles: { aasRepository: null },
    })
    // A loopback URL with private access disabled fails without a network request.
    await declare(factory.replace('https://lab.example.org/aas', 'http://127.0.0.1'))
    expect(await latest()).toMatchObject([{ endpoints: [{ reachable: false }] }])
  })

  it('never touches infrastructures made in Studio', async () => {
    await handle.db.insert(infrastructures).values({
      id: 'own',
      name: 'Own',
      endpoints: [{ type: 'aasRepository', url: 'https://own.example.org' }],
      security: { mode: 'unsecured' },
      createdBy: 'admin',
    })
    await declare(factory)
    await declare('')
    expect((await rows()).map(row => row.id)).toEqual(['own'])
  })

  it('changes nothing when one entry is invalid for this deployment', async () => {
    const withValue = factory.replace('clientSecret: { ref: "env:FACTORY_A_SECRET" }', 'clientSecret: { value: plain }')
    await expect(declare(withValue)).rejects.toThrow(/infrastructure factory-a: .*env: or file: references/)
    const privateTarget = factory.replace('security: { mode: unsecured }', 'security: { mode: unsecured }\n    allowPrivateNetwork: true')
    await expect(declare(privateTarget)).rejects.toThrow(/infrastructure lab: .*private-network/)
    expect(await rows()).toEqual([])
  })

  it('rejects changes to managed infrastructures and, when fixed, to all', async () => {
    await declare(factory)
    const [managed] = await handle.db.select().from(infrastructures).where(eq(infrastructures.managedKey, 'lab'))
    await expect(deleteInfrastructure(deps, admin, managed!.id, 'r1')).rejects.toMatchObject({ code: 'forbidden' })
    await expect(updateInfrastructure(deps, admin, managed!.id, 1, {}, 'r2')).rejects.toBeInstanceOf(StudioProblem)

    deps = { ...deps, config: loadStudioConfig({ ...env, STUDIO_INFRASTRUCTURES_EDITABLE: 'false' }, 'hosted') }
    await handle.db.insert(infrastructures).values({ id: 'own', name: 'Own', endpoints: [{ type: 'aasRepository', url: 'https://own.example.org' }], security: { mode: 'unsecured' }, createdBy: 'admin' })
    await expect(deleteInfrastructure(deps, admin, 'own', 'r3')).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('export and import', () => {
  let handle: DatabaseHandle
  let deps: StudioDeps

  beforeAll(async () => {
    handle = await openDatabase({ kind: 'memory' })
    await applyMigrations(handle.db, await loadMigrationsFromDirectory(migrationsDirectory))
  })

  beforeEach(async () => {
    await handle.db.delete(infrastructures)
    const config = loadStudioConfig(env, 'hosted')
    deps = { config, db: handle.db, cipher: new SecretCipher(config.dataKey) }
    await reconcileManagedInfrastructures(deps, parseInfrastructureFile(factory, 'infrastructures.yaml'))
  })

  afterAll(async () => {
    await handle.close()
  })

  it('exports the file format, keeping references and leaving stored secrets out', async () => {
    await handle.db.insert(infrastructures).values({
      id: 'own',
      name: 'Own Thing',
      template: 'identifiable',
      endpoints: [{ type: 'aasRepository', url: 'https://own.example.org' }],
      security: { mode: 'delegated_user', issuer: 'https://idp.example.org/realms/x', clientId: 'studio', scopes: ['openid'], clientSecret: { kind: 'stored', ref: null }, desktopLoopbackHost: '127.0.0.1' },
      secretCiphertext: 'v1.never-exported',
      createdBy: 'admin',
    })
    const yaml = await exportInfrastructures(deps)
    expect(yaml).not.toContain('never-exported')
    expect(yaml).toContain('# clientSecret is stored in the Studio it was exported from')
    const analyzed = analyzeInfrastructureFile(yaml, { requireKey: true })
    expect(analyzed.problems).toEqual([])
    expect(analyzed.entries.map(entry => entry.key)).toEqual(['factory-a', 'lab', 'own-thing'])
    const declared = parseInfrastructureFile(factory, 'infrastructures.yaml')
    expect(analyzed.entries[0]!.input).toEqual(declared[0]!.input)
    expect(analyzed.entries[2]!.problems).toEqual([])
    expect(analyzed.entries[2]!.input?.security).not.toHaveProperty('clientSecret')

    await expect(exportInfrastructures(deps, ['own', 'missing'])).rejects.toMatchObject({ code: 'not_found' })
  })

  it('checks entries, reports name conflicts and imports them one by one', async () => {
    const yaml = `
version: 1
infrastructures:
  - name: Lab
    template: identifiable
    endpoints: [{ type: aasRepository, url: "https://lab.example.org/aas" }]
    security: { mode: unsecured }
  - name: Elsewhere
    template: identifiable
    endpoints: [{ type: aasRepository, url: "https://elsewhere.invalid" }]
    security: { mode: unsecured }
  - name: Broken
    template: identifiable
    endpoints: []
    security: { mode: unsecured }
`
    const checked = await importInfrastructures(deps, admin, { yaml, dryRun: true, resolutions: {} }, 'r1')
    expect(checked.entries.map(entry => [entry.name, entry.resolution, entry.problems.length > 0, entry.outcome])).toEqual([
      ['Lab', 'skip', false, null],
      ['Elsewhere', 'create', false, null],
      ['Broken', 'create', true, null],
    ])
    expect(checked.entries[0]!.conflict).toMatchObject({ name: 'Lab', managed: true })

    const replacing = await importInfrastructures(deps, admin, { yaml, dryRun: true, resolutions: { 0: 'replace' } }, 'r2')
    expect(replacing.entries[0]!.problems).toEqual(['A managed infrastructure cannot be replaced by an import.'])

    // The host does not resolve: saving fails for that entry only.
    const imported = await importInfrastructures(deps, admin, { yaml, dryRun: false, resolutions: {} }, 'r3')
    expect(imported.entries.map(entry => entry.outcome)).toEqual(['skipped', 'failed', 'failed'])
    expect(imported.entries[1]!.problems.join(' ')).toMatch(/elsewhere\.invalid/)

    expect((await importInfrastructures(deps, admin, { yaml: 'version: [', dryRun: true, resolutions: {} }, 'r4')).problems[0]).toMatch(/invalid YAML/)
  })

  it('refuses imports when the deployment fixes its infrastructures', async () => {
    deps = { ...deps, config: loadStudioConfig({ ...env, STUDIO_INFRASTRUCTURES_EDITABLE: 'false' }, 'hosted') }
    await expect(importInfrastructures(deps, admin, { yaml: 'version: 1', dryRun: true, resolutions: {} }, 'r5')).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('infrastructure settings', () => {
  it('reads the file and the inline YAML, and defaults to editable', () => {
    const config = loadStudioConfig({ ...env, STUDIO_INFRASTRUCTURES: 'version: 1' }, 'hosted')
    expect(config.managedInfrastructures).toEqual([{ source: 'STUDIO_INFRASTRUCTURES', text: 'version: 1' }])
    expect(config.infrastructuresEditable).toBe(true)
    expect(() => loadStudioConfig({ ...env, STUDIO_INFRASTRUCTURES_FILE: '/does/not/exist.yaml' }, 'hosted')).toThrow(/could not be read/)
  })
})
