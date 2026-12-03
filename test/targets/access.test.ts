import type { AddressInfo } from 'node:net'
import type { AasTarget } from '~~/server/lib/targets/aas-target'
import { createServer } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { deleteShellWithSubmodels } from '~~/server/lib/aas/creation'
import { StudioProblem } from '~~/server/lib/problem'
import { encodeIdentifier } from '~~/server/lib/targets/http'
import { LiveAasTarget } from '~~/server/lib/targets/live-target'
import { policy, record } from '../support/live'

// Sharing (ReBAC) of shells, submodels, their elements and concept
// descriptions: each resource's `$access` path on the endpoint that serves it.

describe('the $access paths of shared resources', () => {
  let url = ''
  const paths: string[] = []

  const server = createServer((request, response) => {
    paths.push(request.url ?? '')
    response.writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ rights: [{ action: 'read', source: 'rebac' }, { action: 'update', source: 'none' }] }))
  })

  const target = () => {
    const base = record(url, { mode: 'unsecured' as const })
    return new LiveAasTarget({
      record: { ...base, endpoints: [...base.endpoints, { type: 'conceptDescriptionRepository', url }] },
      access: { accessToken: undefined, downstreamIdentity: null },
      policy: policy(url),
      requestId: 'test-request',
      onUnauthorized: async () => {},
    })
  }

  beforeAll(async () => {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await new Promise(resolve => server.close(resolve))
  })

  it('reads the effective rights of each kind of resource', async () => {
    const live = target()
    await expect(live.effectiveRights({ resource: 'shells', id: 'urn:a' })).resolves.toMatchObject({ read: true, update: false })
    await live.effectiveRights({ resource: 'submodels', id: 'urn:s' })
    await live.effectiveRights({ resource: 'submodels', id: 'urn:s', path: 'List[2].Value' })
    await live.effectiveRights({ resource: 'concept-descriptions', id: 'urn:c' })
    expect(paths).toEqual([
      `/shells/${encodeIdentifier('urn:a')}/$access/effective`,
      `/submodels/${encodeIdentifier('urn:s')}/$access/effective`,
      `/submodels/${encodeIdentifier('urn:s')}/submodel-elements/List%5B2%5D.Value/$access/effective`,
      `/concept-descriptions/${encodeIdentifier('urn:c')}/$access/effective`,
    ])
  })
})

describe('deleting a shell with submodels under sharing', () => {
  it('keeps the submodels the user may not delete, and their descriptors', async () => {
    const deleted: string[] = []
    const unregistered: string[] = []
    const fake = {
      capabilities: { sharing: true },
      submodelIds: async () => ['urn:mine', 'urn:theirs', 'urn:unknown'],
      effectiveRights: async ({ id }: { id: string }) => {
        if (id === 'urn:unknown') {
          throw new StudioProblem('target_resource_not_found')
        }
        return { read: true, update: true, delete: id === 'urn:mine', execute: false, manage: false }
      },
      deleteShell: async () => {},
      deleteSubmodel: async (id: string) => {
        deleted.push(id)
      },
      unregisterShell: async () => [],
      unregisterSubmodels: async (ids: string[]) => {
        unregistered.push(...ids)
        return []
      },
    } as unknown as AasTarget
    const steps = await deleteShellWithSubmodels({ target: fake, scheme: { type: 'uuid', prefix: '' }, plan: { registry: true, submodelRegistry: true, discovery: false } }, 'urn:shell', true)
    expect(deleted).toEqual(['urn:mine'])
    expect(unregistered).toEqual(['urn:mine'])
    expect(steps.filter(step => step.resource === 'submodel').map(step => [step.id, step.outcome])).toEqual([
      ['urn:theirs', 'skipped'],
      ['urn:unknown', 'skipped'],
      ['urn:mine', 'removed'],
    ])
  })
})
