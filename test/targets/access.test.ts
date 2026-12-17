// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AddressInfo } from 'node:net'
import type { AasTarget } from '~~/server/lib/targets/aas-target'
import { createServer } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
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

describe('the access document of a shared resource', () => {
  let url = ''
  /** Status codes to answer instead, by path suffix (`/$access`, `/effective`, `/grants`, `/inheritance`). */
  let failures: Record<string, number> = {}
  const requests: Array<{ method: string, url: string, ifMatch: string | undefined, body: unknown }> = []

  const server = createServer((request, response) => {
    const path = request.url ?? ''
    let body = ''
    request.on('data', chunk => {
      body += chunk
    })
    request.on('end', () => {
      requests.push({ method: request.method ?? '', url: path, ifMatch: request.headers['if-match'], body: body ? JSON.parse(body) : undefined })
      const failure = Object.entries(failures).find(([suffix]) => path.endsWith(suffix))
      if (failure) {
        response.writeHead(failure[1]).end()
        return
      }
      const answers: Record<string, unknown> = {
        '/security/rebac/principal': { issuer: 'https://idp', subject: 'alice' },
        '/effective': { rights: [{ action: 'read', source: 'rebac' }, { action: 'manage', source: 'none' }] },
        '/$access': { grants: [], inheritance: [{ aasId: 'urn:aas', approvedAt: '2030-01-01T00:00:00Z' }], derivedFrom: { type: 'aas', id: 'urn:aas' } },
        '/invitations': { invitations: [{ id: 'i1', relation: 'viewer', expiresAt: '2030-01-01T00:00:00Z', maxUses: 1, usedCount: 0 }] },
      }
      const key = Object.keys(answers).find(suffix => path.endsWith(suffix))
      if (request.method === 'PUT' || request.method === 'DELETE') {
        response.writeHead(204).end()
        return
      }
      response.writeHead(200, { 'Content-Type': 'application/json', 'ETag': '"7"' }).end(JSON.stringify(key ? answers[key] : {}))
    })
  })

  const target = () => new LiveAasTarget({
    record: record(url, { mode: 'unsecured' as const }),
    access: { accessToken: undefined, downstreamIdentity: null },
    policy: policy(url),
    requestId: 'test-request',
    onUnauthorized: async () => {},
  })
  const writes = () => requests.filter(request => request.method === 'PUT' || request.method === 'DELETE').map(({ body: _body, ...request }) => request)

  beforeAll(async () => {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  beforeEach(() => {
    failures = {}
    requests.length = 0
  })

  afterAll(async () => {
    await new Promise(resolve => server.close(resolve))
  })

  it('carries the user, their rights, shell links and the source resource', async () => {
    await expect(target().access({ resource: 'submodels', id: 'urn:s' })).resolves.toEqual({
      manageable: true,
      grants: [],
      revision: '"7"',
      principal: { issuer: 'https://idp', subject: 'alice' },
      issuer: 'https://idp',
      rights: [{ action: 'read', source: 'rebac' }],
      inheritance: [{ aasId: 'urn:aas', approvedAt: '2030-01-01T00:00:00Z' }],
      derivedFrom: { type: 'aas', id: 'urn:aas' },
    })
    // Shell links belong to whole submodels only.
    await expect(target().access({ resource: 'submodels', id: 'urn:s', path: 'Name' })).resolves.toMatchObject({ inheritance: null })
  })

  it('is not manageable when the target hides the grants but reports the rights', async () => {
    failures = { '/$access': 404 }
    await expect(target().access({ resource: 'shells', id: 'urn:a' })).resolves.toMatchObject({
      manageable: false,
      grants: [],
      revision: null,
      rights: [{ action: 'read', source: 'rebac' }],
    })
  })

  it('fails when the rights fail for another reason than 404, instead of showing no rights', async () => {
    failures = { '/effective': 500 }
    await expect(target().access({ resource: 'shells', id: 'urn:a' })).rejects.toMatchObject({ code: 'target_error' })
    failures = { '/$access': 404, '/effective': 500 }
    await expect(target().access({ resource: 'shells', id: 'urn:a' })).rejects.toMatchObject({ code: 'target_error' })
    failures = { '/$access': 404, '/effective': 404 }
    await expect(target().access({ resource: 'shells', id: 'urn:a' })).rejects.toMatchObject({ code: 'target_resource_not_found' })
  })

  it('replaces the grants with the revision, and stays successful when users removed their own last right', async () => {
    const grants = [{ relation: 'viewer', subjectType: 'user' as const, issuer: 'https://idp', subject: 'bob' }]
    await expect(target().setAccess({ resource: 'shells', id: 'urn:a' }, grants, '"7"')).resolves.toMatchObject({ manageable: true })
    expect(writes()).toEqual([{ method: 'PUT', url: `/shells/${encodeIdentifier('urn:a')}/$access/grants`, ifMatch: '"7"' }])
    expect(requests.find(request => request.method === 'PUT')?.body).toEqual({ grants })

    // After the change the user can read neither the grants nor the rights.
    failures = { '/$access': 404, '/effective': 404 }
    await expect(target().setAccess({ resource: 'shells', id: 'urn:a' }, [], '"7"')).resolves.toEqual({
      manageable: false,
      grants: [],
      revision: null,
      principal: null,
      issuer: null,
      rights: [],
      inheritance: null,
      derivedFrom: null,
    })
  })

  it('replaces the shell links of whole submodels with the revision, and reports a conflict', async () => {
    const live = target()
    await live.setInheritance({ resource: 'submodels', id: 'urn:s' }, ['urn:aas'], '"7"')
    expect(writes()).toEqual([{ method: 'PUT', url: `/submodels/${encodeIdentifier('urn:s')}/$access/inheritance`, ifMatch: '"7"' }])
    expect(requests.find(request => request.method === 'PUT')?.body).toEqual({ aasIds: ['urn:aas'] })

    failures = { '/inheritance': 412 }
    await expect(live.setInheritance({ resource: 'submodels', id: 'urn:s' }, [], '"6"')).rejects.toMatchObject({ code: 'revision_conflict' })

    for (const object of [{ resource: 'shells' as const, id: 'urn:a' }, { resource: 'submodels' as const, id: 'urn:s', path: 'Name' }]) {
      await expect(live.setInheritance(object, [], '"7"')).rejects.toMatchObject({ code: 'invalid_request' })
    }
  })

  it('lists and revokes invitations', async () => {
    const live = target()
    await expect(live.invitations({ resource: 'shells', id: 'urn:a' })).resolves.toEqual([
      { id: 'i1', relation: 'viewer', expiresAt: '2030-01-01T00:00:00Z', maxUses: 1, usedCount: 0, restricted: false },
    ])
    await expect(live.revokeInvitation({ resource: 'shells', id: 'urn:a' }, 'i1')).resolves.toBeUndefined()
    expect(writes()).toEqual([{ method: 'DELETE', url: `/shells/${encodeIdentifier('urn:a')}/$access/invitations/i1`, ifMatch: undefined }])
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
