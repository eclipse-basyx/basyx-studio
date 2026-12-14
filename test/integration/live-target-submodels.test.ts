// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { InfrastructureRecord } from '~~/server/lib/infrastructures'
import { beforeAll, describe, expect, it } from 'vitest'
import { createStandaloneSubmodel, deleteSubmodelWithReferences } from '~~/server/lib/aas/creation'
import { syncPlan } from '~~/server/lib/aas/sync'
import { executeAasMethod } from '~~/server/lib/apps/calls'
import { StudioProblem } from '~~/server/lib/problem'
import { LiveAasTarget } from '~~/server/lib/targets/live-target'
import { defaultSyncSettings } from '#shared/contract'
import { delegated, policy, record } from '../support/live'
import { openTargetUrl, securedTargetUrl, testenvAvailable, testUserAccessToken } from '../support/testenv'

// The submodel view against the open BaSyx Go AAS environment: submodels on
// their own from the submodel registry or repository, their search, and the
// shells that reference them (by query, or by reading the shells).

const motorShell = 'urn:fraunhofer:iese:dte:aas:drivemotor-dm3000:001'
const motorNameplate = 'urn:fraunhofer:iese:dte:sm:nameplate:drivemotor-dm3000:001'
const nameplateSemanticId = 'https://admin-shell.io/idta/nameplate/3/0/Nameplate'

let profiles: string[] = []

function target (listSource: InfrastructureRecord['listSource'], announced = true) {
  return new LiveAasTarget({
    record: {
      ...record(openTargetUrl, { mode: 'unsecured' }),
      template: 'mono-all',
      endpoints: [{ type: 'aasEnvironment', url: openTargetUrl }],
      listSource,
      serviceProfiles: { aasEnvironment: announced ? profiles : [] },
    },
    access: { accessToken: undefined, downstreamIdentity: null },
    policy: policy(openTargetUrl),
    requestId: 'test-request',
    onUnauthorized: async () => {},
  })
}

/** Every page of `studio.aas.findSubmodels`, as an app follows them. */
async function findAll (live: LiveAasTarget, semanticId: string, limit: number) {
  const context = { target: live, idScheme: { type: 'iri', prefix: 'https://studio.test/ids/' } as const, syncPlan: async () => ({ registry: false, submodelRegistry: false, discovery: false }) }
  const items = []
  let cursor: string | undefined
  let shellsComplete = true
  do {
    const page = await executeAasMethod(context, 'studio.aas.findSubmodels', { semanticId, limit, cursor })
    items.push(...page.items)
    shellsComplete &&= page.shellsComplete
    cursor = page.page.nextCursor ?? undefined
  } while (cursor)
  return { items, shellsComplete }
}

/** Every page of the submodel list. */
async function allSubmodels (live: LiveAasTarget) {
  const items = []
  let cursor: string | undefined
  do {
    const page = await live.listSubmodels(50, cursor)
    items.push(...page.items)
    cursor = page.page.nextCursor ?? undefined
  } while (cursor)
  return items
}

describe.runIf(testenvAvailable)('LiveAasTarget submodels on their own', () => {
  beforeAll(async () => {
    profiles = (await (await fetch(`${openTargetUrl}/description`)).json() as { profiles: string[] }).profiles
  })

  it.each(['registry', 'repository'] as const)('lists submodels, cursor-paged, from the %s', async listSource => {
    const live = target(listSource)
    expect(live.capabilities.submodelListSource).toBe(listSource)
    const first = await live.listSubmodels(2, undefined)
    expect(first.items).toHaveLength(2)
    expect(first.page.hasMore).toBe(true)
    const nameplate = (await allSubmodels(live)).find(item => item.id === motorNameplate)
    expect(nameplate).toMatchObject({ idShort: 'Nameplate', semanticId: 'https://admin-shell.io/idta/nameplate/3/0/Nameplate' })
    // The repository's metadata names the kind; registry descriptors do not.
    expect(nameplate?.kind).toBe(listSource === 'repository' ? 'Instance' : null)
  })

  it('searches submodels on the repository, by expression or raw query', async () => {
    const live = target('registry')
    const found = await live.searchSubmodels({ expression: 'semanticId:idta/nameplate' }, 50, undefined)
    expect(found.endpoint).toBe('repository')
    expect(found.items.map(item => item.id)).toContain(motorNameplate)
    const exact = await live.searchSubmodels({ query: { $condition: { $eq: [{ $field: '$sm#id' }, { $strVal: motorNameplate }] } } }, 50, undefined)
    expect(exact.items.map(item => item.id)).toEqual([motorNameplate])
    const wrongRoot = await live.searchSubmodels({ query: { $condition: { $eq: [{ $field: '$aas#id' }, { $strVal: motorShell }] } } }, 50, undefined).catch((error: unknown) => error)
    expect(wrongRoot).toMatchObject({ code: 'query_invalid' })
  })

  it('refuses searches without a query endpoint', async () => {
    const error = await target('repository', false).searchSubmodels({ expression: 'nameplate' }, 10, undefined).catch((error_: unknown) => error_)
    expect(error).toBeInstanceOf(StudioProblem)
    expect((error as StudioProblem).code).toBe('query_unsupported')
  })

  it('finds the shells that reference a submodel by query, and by reading the shells without one', async () => {
    const byQuery = await target('repository').submodelOwners([motorNameplate, 'urn:studio:test:sm:nobody'])
    expect(byQuery).toMatchObject({ method: 'query', complete: true, scanned: null })
    expect(byQuery.shells[motorNameplate]!.map(shell => shell.id)).toEqual([motorShell])
    expect(byQuery.shells['urn:studio:test:sm:nobody']).toEqual([])

    for (const listSource of ['repository', 'registry'] as const) {
      const byScan = await target(listSource, false).submodelOwners([motorNameplate])
      expect(byScan).toMatchObject({ method: 'scan', complete: true })
      expect(byScan.scanned).toBeGreaterThan(0)
      expect(byScan.shells[motorNameplate]!.map(shell => shell.id)).toEqual([motorShell])
    }
  })

  it('finds submodels by semantic ID for apps, by query and by filtering the list from either source', async () => {
    const byQuery = await findAll(target('repository'), nameplateSemanticId, 50)
    expect(byQuery.shellsComplete).toBe(true)
    expect(byQuery.items.every(item => item.semanticId === nameplateSemanticId && item.status === 'available')).toBe(true)
    expect(byQuery.items.find(item => item.id === motorNameplate)).toEqual({ id: motorNameplate, idShort: 'Nameplate', semanticId: nameplateSemanticId, status: 'available', shellIds: [motorShell] })
    const ids = byQuery.items.map(item => item.id).toSorted()
    for (const listSource of ['repository', 'registry'] as const) {
      const live = target(listSource, false)
      expect(live.capabilities.submodelSearch).toBe('filter')
      // Pages of one item resume within the list's pages.
      const byScan = await findAll(live, nameplateSemanticId, 1)
      expect(byScan.items.map(item => item.id).toSorted()).toEqual(ids)
      expect(byScan.items.find(item => item.id === motorNameplate)?.shellIds).toEqual([motorShell])
    }
  })

  it('finds only the submodels the user may read on a target with access rules', async () => {
    const secured = async (username: string) => new LiveAasTarget({
      record: record(securedTargetUrl, delegated),
      access: { accessToken: await testUserAccessToken(username), downstreamIdentity: null },
      policy: policy(securedTargetUrl),
      requestId: 'test-request',
      onUnauthorized: async () => {},
    })
    const carol = await findAll(await secured('carol'), nameplateSemanticId, 10)
    expect(carol.items).toEqual([{ id: 'urn:studio:test:secured:sm:public-nameplate', idShort: expect.any(String), semanticId: nameplateSemanticId, status: 'available', shellIds: ['urn:studio:test:secured:aas:public'] }])
    await expect(findAll(await secured('bob'), nameplateSemanticId, 10)).rejects.toMatchObject({ code: 'target_forbidden' })
  })

  it('keeps a submodel registry in step without an AAS registry (mono-repo)', async () => {
    const monoRepo = {
      ...record(openTargetUrl, { mode: 'unsecured' }),
      template: 'mono-repo' as const,
      endpoints: [{ type: 'aasEnvironment' as const, url: openTargetUrl }, { type: 'submodelRegistry' as const, url: openTargetUrl }],
      sync: { ...defaultSyncSettings, serverSyncsRegistry: false },
    }
    const live = new LiveAasTarget({ record: monoRepo, access: { accessToken: undefined, downstreamIdentity: null }, policy: policy(openTargetUrl), requestId: 'test-request', onUnauthorized: async () => {} })
    const plan = syncPlan(monoRepo, null)
    expect(plan).toMatchObject({ registry: false, submodelRegistry: true })
    const context = { target: live, scheme: { type: 'iri', prefix: 'https://studio.test/ids/' } as const, plan }
    const descriptor = (id: string) => fetch(`${openTargetUrl}/submodel-descriptors/${Buffer.from(id).toString('base64url')}`)

    const { submodelId, steps } = await createStandaloneSubmodel(context, { source: 'empty', idShort: 'MonoRepoStandalone' })
    try {
      expect(steps).toContainEqual({ resource: 'submodelDescriptor', id: submodelId, outcome: 'written' })
      expect((await descriptor(submodelId)).status).toBe(200)
    } finally {
      const removed = await deleteSubmodelWithReferences(context, submodelId, true)
      expect(removed).toContainEqual({ resource: 'submodelDescriptor', id: submodelId, outcome: 'removed' })
    }
    expect((await descriptor(submodelId)).status).toBe(404)
  })
})
