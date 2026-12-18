// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { DatabaseHandle } from '~~/server/lib/database/client'
import type { StudioDeps } from '~~/server/lib/deps'
import { eq } from 'drizzle-orm'
import { PglitePreparedQuery } from 'drizzle-orm/pglite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { infrastructureChecks, infrastructures } from '~~/server/database/schema'
import { openDatabase } from '~~/server/lib/database/client'
import { applyMigrations, loadMigrationsFromDirectory } from '~~/server/lib/database/migrate'
import { recordChecks } from '~~/server/lib/infrastructure-checks'
import { suggestDeployment } from '~~/server/lib/infrastructure-detection'
import * as infrastructure from '~~/server/lib/infrastructures'
import { checkTargets, targetHealth } from '~~/server/lib/targets/health'
import { connectionCheckHistory, serviceTypes } from '#shared/contract'

const migrationsDirectory = new URL('../../server/database/migrations', import.meta.url).pathname

describe('infrastructure connection checks', () => {
  let handle: DatabaseHandle

  beforeAll(async () => {
    handle = await openDatabase({ kind: 'memory' })
    await applyMigrations(handle.db, await loadMigrationsFromDirectory(migrationsDirectory))
    await handle.db.insert(infrastructures).values({ id: 'demo', name: 'Demo', endpoints: [{ type: 'aasRepository', url: 'https://demo.example.org' }], security: { mode: 'unsecured' }, createdBy: 'admin' })
  })

  afterAll(async () => {
    await handle.close()
  })

  it('reads each deployment and its history in one snapshot on GET and fresh POST', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    const checkedAt = new Date(0).toISOString()
    await recordChecks(deps, [{ id: 'demo', revision: 1, probe: { checkedAt, endpoints: [] } }])
    const reads = vi.spyOn(PglitePreparedQuery.prototype, 'execute')
    try {
      const expected = await targetHealth(deps)
      expect(reads).toHaveBeenCalledTimes(1)
      expect(await checkTargets(deps, 'stale', undefined, 1000)).toEqual(expected)
      expect(reads).toHaveBeenCalledTimes(2)
    } finally {
      reads.mockRestore()
    }
  })

  it('includes the newly recorded check and returns the other targets untouched', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    // A private address on an infrastructure that disallows it fails without a network request.
    const id = 'private-check'
    await handle.db.insert(infrastructures).values({
      id, name: 'Private', template: 'identifiable', endpoints: [{ type: 'aasRepository', url: 'http://127.0.0.1' }],
      allowPrivateNetwork: false, security: { mode: 'unsecured' }, createdBy: 'admin',
    })
    const before = await targetHealth(deps)
    const result = await checkTargets(deps, 'stale', [id])
    expect(result.find(target => target.targetId === id)).toMatchObject({
      services: [{ type: 'aasRepository', endpoint: 'aasRepository' }],
      checks: [{ endpoints: [{ type: 'aasRepository', reachable: false }] }],
    })
    expect(result.find(target => target.targetId === 'demo')).toEqual(before.find(target => target.targetId === 'demo'))
  })

  it('keeps redirect details out of shared checks, including old rows', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    const id = 'redirect'
    await handle.db.insert(infrastructures).values({
      id, name: 'Redirect', endpoints: [{ type: 'aasRepository', url: 'https://example.org' }],
      security: { mode: 'unsecured' }, createdBy: 'admin',
    })
    const failure = {
      type: 'aasRepository' as const, reachable: false, status: null, latencyMs: null,
      error: 'redirect to https://private.example.org/auth?request=nonce was not followed',
    }
    await handle.db.insert(infrastructureChecks).values({ infrastructureId: id, checkedAt: new Date(0), endpoints: [failure] })
    await recordChecks(deps, [{ id, revision: 1, probe: { checkedAt: new Date(1).toISOString(), endpoints: [{ ...failure, profiles: null }] } }])
    const history = (await targetHealth(deps)).find(target => target.targetId === id)!.checks
    expect(history.map(check => check.endpoints[0]!.error)).toEqual(['target_unreachable', 'target_unreachable'])
    const rows = await handle.db.select().from(infrastructureChecks)
    expect(rows.find(row => row.infrastructureId === id && row.checkedAt.getTime() === 1)!.endpoints[0]!.error).toBe('target_unreachable')
  })

  it('records an unusable certificate instead of probing without it', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    const id = 'missing-certificate'
    await handle.db.insert(infrastructures).values({
      id, name: 'Missing certificate', endpoints: [{ type: 'aasRepository', url: 'https://127.0.0.1' }],
      security: { mode: 'unsecured' }, createdBy: 'admin',
      clientCertificate: { kind: 'stored', subject: 'Demo', issuer: 'Demo', notAfter: '2030-01-01', ref: null, passphraseRef: null },
    })
    const result = await checkTargets(deps, 'all', [id])
    expect(result.find(target => target.targetId === id)?.checks[0]?.endpoints).toEqual([
      { type: 'aasRepository', reachable: false, status: null, latencyMs: null, error: 'client_certificate_invalid' },
    ])
  })

  it('discards delayed results for edited and deleted configurations', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    const ids = ['edited', 'deleted']
    await handle.db.insert(infrastructures).values(ids.map(id => ({
      id, name: id, endpoints: [], security: { mode: 'unsecured' as const }, createdBy: 'admin',
    })))
    const started = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    const probes = vi.spyOn(infrastructure, 'probeInfrastructure').mockImplementation(async (_, record) => {
      if (record.endpoints.length === 0) {
        started.resolve(undefined)
        await release.promise
      }
      return { checkedAt: new Date(record.endpoints.length > 0 ? 1 : 2).toISOString(), endpoints: [] }
    })
    try {
      const delayed = checkTargets(deps, 'stale', ids)
      await started.promise
      await handle.db.update(infrastructures).set({
        revision: 2, template: 'identifiable', endpoints: [{ type: 'aasRepository', url: 'https://edited.example.org' }],
      }).where(eq(infrastructures.id, 'edited'))
      await handle.db.delete(infrastructures).where(eq(infrastructures.id, 'deleted'))
      await checkTargets(deps, 'all', ['edited'])
      release.resolve(undefined)
      const current = await delayed
      expect(current.find(item => item.targetId === 'edited')).toMatchObject({
        template: 'identifiable', checks: [{ checkedAt: new Date(1).toISOString(), endpoints: [] }],
      })
      expect(current.some(item => item.targetId === 'deleted')).toBe(false)
    } finally {
      release.resolve(undefined)
      probes.mockRestore()
    }
  })

  it.each([1, 100])('uses five statements for a stale refresh of %i targets', async count => {
    const deps = { db: handle.db } as unknown as StudioDeps
    const ids = Array.from({ length: count }, (_, index) => `batch-${count}-${index}`)
    await handle.db.insert(infrastructures).values(ids.map(id => ({
      id, name: id, endpoints: [{ type: 'aasRepository' as const, url: 'http://127.0.0.1' }],
      security: { mode: 'unsecured' as const }, createdBy: 'admin',
    })))
    const statements = vi.spyOn(PglitePreparedQuery.prototype, 'execute')
    try {
      const health = await checkTargets(deps, 'stale', ids)
      expect(health.filter(item => ids.includes(item.targetId) && item.checks.length === 1)).toHaveLength(count)
      // Initial snapshot, lock current revisions, insert, prune and final snapshot.
      expect(statements).toHaveBeenCalledTimes(5)
    } finally {
      statements.mockRestore()
    }
  })

  it('keeps the newest checks, newest first, without profiles', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    for (let index = 0; index < connectionCheckHistory + 3; index++) {
      await recordChecks(deps, [{ id: 'demo', revision: 1, probe: {
        checkedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
        endpoints: [{ type: 'aasRepository', reachable: true, status: 200, latencyMs: index, error: null, profiles: ['p'] }],
      } }])
    }
    const checks = (await targetHealth(deps)).find(item => item.targetId === 'demo')!.checks
    expect(checks).toHaveLength(connectionCheckHistory)
    expect(checks[0]!.endpoints[0]).toEqual({ type: 'aasRepository', reachable: true, status: 200, latencyMs: connectionCheckHistory + 2, error: null })
    expect(checks.at(-1)!.endpoints[0]!.latencyMs).toBe(3)
  })
})

describe('deployment suggestion', () => {
  const url = 'https://aas.example.org/api'

  it('takes an address with repositories and registries for an AAS environment', () => {
    expect(suggestDeployment(url, serviceTypes)).toEqual({ template: 'mono-all', endpoints: [{ type: 'aasEnvironment', url }] })
  })

  it('leaves registries to URLs of their own when the address has only repositories', () => {
    expect(suggestDeployment(url, ['aasRepository', 'submodelRepository', 'conceptDescriptionRepository']).template).toBe('mono-repo')
  })

  it('takes a lone AAS repository for one that reaches submodels through shells', () => {
    expect(suggestDeployment(url, ['aasRepository', 'aasDiscovery'])).toEqual({ template: 'identifiable', endpoints: [{ type: 'aasRepository', url }, { type: 'aasDiscovery', url }] })
  })

  it('lists other services separately and suggests nothing where nothing answered', () => {
    expect(suggestDeployment(url, ['aasRegistry'])).toEqual({ template: 'full', endpoints: [{ type: 'aasRegistry', url }] })
    expect(suggestDeployment(url, [])).toEqual({ template: null, endpoints: [] })
  })
})
