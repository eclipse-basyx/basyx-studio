// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { DatabaseHandle } from '~~/server/lib/database/client'
import type { StudioDeps } from '~~/server/lib/deps'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { infrastructureChecks, infrastructures } from '~~/server/database/schema'
import { openDatabase } from '~~/server/lib/database/client'
import { applyMigrations, loadMigrationsFromDirectory } from '~~/server/lib/database/migrate'
import { listChecks, recordCheck } from '~~/server/lib/infrastructure-checks'
import { suggestDeployment } from '~~/server/lib/infrastructure-detection'
import { checkTargets, targetHealth } from '~~/server/lib/targets/health'
import { connectionCheckHistory } from '#shared/contract'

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

  it('returns fresh health with one read each of infrastructure and history', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    const checkedAt = new Date(0).toISOString()
    await recordCheck(deps, 'demo', { checkedAt, endpoints: [] })
    const expected = await targetHealth(deps)
    const reads = vi.spyOn(handle.db, 'select')
    try {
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
    await recordCheck(deps, id, { checkedAt: new Date(1).toISOString(), endpoints: [{ ...failure, profiles: null }] })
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

  it('keeps the newest checks, newest first, without profiles', async () => {
    const deps = { db: handle.db } as unknown as StudioDeps
    for (let index = 0; index < connectionCheckHistory + 3; index++) {
      await recordCheck(deps, 'demo', {
        checkedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
        endpoints: [{ type: 'aasRepository', reachable: true, status: 200, latencyMs: index, error: null, profiles: ['p'] }],
      })
    }
    const checks = (await listChecks(deps)).get('demo')!
    expect(checks).toHaveLength(connectionCheckHistory)
    expect(checks[0]!.endpoints[0]).toEqual({ type: 'aasRepository', reachable: true, status: 200, latencyMs: connectionCheckHistory + 2, error: null })
    expect(checks.at(-1)!.endpoints[0]!.latencyMs).toBe(3)
  })
})

describe('deployment suggestion', () => {
  const url = 'https://aas.example.org/api'

  it('takes an address with repositories and registries for an AAS environment', () => {
    expect(suggestDeployment(url, ['aasRepository', 'submodelRepository', 'aasRegistry'])).toEqual({ template: 'mono-all', endpoints: [{ type: 'aasEnvironment', url }] })
  })

  it('leaves registries to URLs of their own when the address has only repositories', () => {
    expect(suggestDeployment(url, ['aasRepository', 'submodelRepository']).template).toBe('mono-repo')
  })

  it('takes a lone AAS repository for one that reaches submodels through shells', () => {
    expect(suggestDeployment(url, ['aasRepository', 'aasDiscovery'])).toEqual({ template: 'identifiable', endpoints: [{ type: 'aasRepository', url }, { type: 'aasDiscovery', url }] })
  })

  it('lists other services separately and suggests nothing where nothing answered', () => {
    expect(suggestDeployment(url, ['aasRegistry'])).toEqual({ template: 'full', endpoints: [{ type: 'aasRegistry', url }] })
    expect(suggestDeployment(url, [])).toEqual({ template: null, endpoints: [] })
  })
})
