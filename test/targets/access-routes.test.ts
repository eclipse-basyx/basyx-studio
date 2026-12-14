// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { z } from 'zod'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeKey } from '~~/server/lib/aas/keys'
import { StudioProblem } from '~~/server/lib/problem'

// The sharing route handlers (server/utils/access.ts) with the request,
// session and target replaced: which object they address, that writes need
// the CSRF token, and what they audit.

interface FakeEvent {
  params: Record<string, string>
  headers: Record<string, string>
  body?: unknown
  csrf: boolean
  res: { headers: Headers }
}

function document (revision: string) {
  return { manageable: true, grants: [], revision, principal: null, issuer: null, rights: [], inheritance: null, derivedFrom: null }
}

const target = {
  capabilities: { sharing: true },
  access: vi.fn(async () => document('"2"')),
  setAccess: vi.fn(async () => document('"3"')),
  setInheritance: vi.fn(async () => document('"4"')),
  invite: vi.fn(async () => ({ token: 'token-1', expiresAt: '2030-01-01T00:00:00Z' })),
  invitations: vi.fn(async () => []),
  revokeInvitation: vi.fn(async () => {}),
  effectiveRights: vi.fn(async () => ({ read: true, update: false, delete: false, execute: false, manage: false })),
}
const opened = { target, auditWrite: vi.fn(async () => {}) }

vi.mock('nuxt/server', () => ({
  getRequestHeader: (event: FakeEvent, name: string) => event.headers[name],
  setResponseStatus: () => {},
}))
vi.mock('~~/server/utils/handler', () => ({
  defineStudioHandler: (handler: (event: FakeEvent) => Promise<unknown>) => handler,
  routeParam: (event: FakeEvent, name: string) => {
    if (!event.params[name]) {
      throw new StudioProblem('invalid_request', `Missing ${name}.`)
    }
    return event.params[name]
  },
  readValidated: async (event: FakeEvent, schema: z.ZodType) => schema.parse(event.body),
}))
vi.mock('~~/server/utils/auth', () => ({
  requireCsrf: async (event: FakeEvent) => {
    if (!event.csrf) {
      throw new StudioProblem('csrf_rejected')
    }
  },
}))
vi.mock('~~/server/utils/target', () => ({
  openTarget: async () => opened,
  requireCapability: async () => {},
}))

const {
  defineAccessGetHandler,
  defineAccessPutHandler,
  defineInheritanceHandler,
  defineInvitationHandler,
  defineInvitationsHandler,
  defineRevokeInvitationHandler,
  defineRightsHandler,
} = await import('~~/server/utils/access')

function event (params: Record<string, string>, extra: Partial<FakeEvent> = {}): FakeEvent {
  return { params, headers: {}, csrf: true, res: { headers: new Headers() }, ...extra }
}
type Handler = (event: FakeEvent) => Promise<unknown>
const run = (handler: unknown, fake: FakeEvent) => (handler as Handler)(fake)

const submodelKey = encodeKey('urn:sm')
const grants = [{ relation: 'viewer', subjectType: 'user', issuer: 'https://idp', subject: 'alice' }]

describe('the sharing route handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('address a shell, a submodel, a concept description and an element', async () => {
    await run(defineAccessGetHandler('shells'), event({ shellKey: encodeKey('urn:aas') }))
    await run(defineAccessGetHandler('submodels'), event({ submodelKey }))
    await run(defineAccessGetHandler('concept-descriptions'), event({ cdKey: encodeKey('urn:cd') }))
    await run(defineAccessGetHandler('elements'), event({ submodelKey, elementKey: encodeKey('List[2].Value') }))
    expect(target.access.mock.calls.map(call => (call as unknown[])[0])).toEqual([
      { resource: 'shells', id: 'urn:aas' },
      { resource: 'submodels', id: 'urn:sm' },
      { resource: 'concept-descriptions', id: 'urn:cd' },
      { resource: 'submodels', id: 'urn:sm', path: 'List[2].Value' },
    ])
  })

  it('send the access revision as ETag', async () => {
    const fake = event({ submodelKey })
    await run(defineAccessGetHandler('submodels'), fake)
    expect(fake.res.headers.get('ETag')).toBe('"2"')
  })

  it('refuse operation variables and file parts, which have no grants of their own', async () => {
    for (const locator of ['Operation@in.Input', 'Document.File@content']) {
      await expect(run(defineAccessGetHandler('elements'), event({ submodelKey, elementKey: encodeKey(locator) })))
        .rejects
        .toMatchObject({ code: 'invalid_request' })
    }
    expect(target.access).not.toHaveBeenCalled()
  })

  it('refuse writes without the CSRF token, before reaching the target', async () => {
    const put = event({ submodelKey }, { csrf: false, headers: { 'if-match': '"2"' }, body: { grants } })
    await expect(run(defineAccessPutHandler('submodels'), put)).rejects.toMatchObject({ code: 'csrf_rejected' })
    const invite = event({ submodelKey, elementKey: encodeKey('Name') }, { csrf: false, body: { relation: 'viewer' } })
    await expect(run(defineInvitationHandler('elements'), invite)).rejects.toMatchObject({ code: 'csrf_rejected' })
    expect(target.setAccess).not.toHaveBeenCalled()
    expect(target.invite).not.toHaveBeenCalled()
    expect(opened.auditWrite).not.toHaveBeenCalled()
  })

  it('need If-Match to replace grants', async () => {
    await expect(run(defineAccessPutHandler('submodels'), event({ submodelKey }, { body: { grants } })))
      .rejects
      .toMatchObject({ code: 'precondition_required' })
  })

  it('audit what they change, and failures with their code', async () => {
    const elementKey = encodeKey('Name')
    await run(defineAccessPutHandler('elements'), event({ submodelKey, elementKey }, { headers: { 'if-match': '"2"' }, body: { grants } }))
    expect(target.setAccess).toHaveBeenCalledWith({ resource: 'submodels', id: 'urn:sm', path: 'Name' }, grants, '"2"')
    expect(opened.auditWrite).toHaveBeenLastCalledWith('success', { operation: 'setAccess', resource: 'submodels', id: 'urn:sm', path: 'Name', grants: 1 })

    target.invite.mockRejectedValueOnce(new StudioProblem('target_resource_not_found'))
    await expect(run(defineInvitationHandler('concept-descriptions'), event({ cdKey: encodeKey('urn:cd') }, { body: { relation: 'editor' } })))
      .rejects
      .toMatchObject({ code: 'target_resource_not_found' })
    expect(opened.auditWrite).toHaveBeenLastCalledWith('failure', {
      operation: 'invite',
      resource: 'concept-descriptions',
      id: 'urn:cd',
      relation: 'editor',
      maxUses: expect.any(Number),
      restricted: false,
      code: 'target_resource_not_found',
    })
  })

  it('audit removing your own last right as a success, with the access you have left', async () => {
    const left = { ...document('"3"'), manageable: false, revision: null }
    target.setAccess.mockResolvedValueOnce(left as never)
    await expect(run(defineAccessPutHandler('shells'), event({ shellKey: encodeKey('urn:aas') }, { headers: { 'if-match': '"2"' }, body: { grants: [] } })))
      .resolves
      .toEqual(left)
    expect(opened.auditWrite).toHaveBeenLastCalledWith('success', { operation: 'setAccess', resource: 'shells', id: 'urn:aas', grants: 0 })
  })

  it('still read the deprecated lifetime in days, without hours', async () => {
    const before = Date.now()
    await run(defineInvitationHandler('shells'), event({ shellKey: encodeKey('urn:aas') }, { body: { relation: 'viewer', expiresInDays: 1 } }))
    await run(defineInvitationHandler('shells'), event({ shellKey: encodeKey('urn:aas') }, { body: { relation: 'viewer' } }))
    const lifetimes = target.invite.mock.calls.map(call => Date.parse((call as unknown as [unknown, { expiresAt: string }])[1].expiresAt) - before)
    expect(lifetimes[0]).toBeGreaterThanOrEqual(86_400_000 - 1000)
    expect(lifetimes[0]).toBeLessThanOrEqual(86_400_000 + 1000)
    expect(lifetimes[1]).toBeGreaterThanOrEqual(7 * 86_400_000 - 1000)
    expect(lifetimes[1]).toBeLessThanOrEqual(7 * 86_400_000 + 1000)
  })

  it('create invitations that expire after the chosen hours, for one user if named', async () => {
    const before = Date.now()
    const expectedPrincipal = { issuer: 'https://idp', subject: 'bob' }
    await run(defineInvitationHandler('shells'), event({ shellKey: encodeKey('urn:aas') }, { body: { relation: 'viewer', expiresInHours: 1, maxUses: 3, expectedPrincipal } }))
    const [object, invitation] = target.invite.mock.calls[0] as unknown as [unknown, { expiresAt: string, maxUses: number, expectedPrincipal: unknown }]
    expect(object).toEqual({ resource: 'shells', id: 'urn:aas' })
    expect(invitation).toMatchObject({ relation: 'viewer', maxUses: 3, expectedPrincipal })
    const lifetime = Date.parse(invitation.expiresAt) - before
    expect(lifetime).toBeGreaterThanOrEqual(3_600_000 - 1000)
    expect(lifetime).toBeLessThanOrEqual(3_600_000 + 1000)
    expect(opened.auditWrite).toHaveBeenLastCalledWith('success', expect.objectContaining({ operation: 'invite', restricted: true }))
  })

  it('list and revoke the invitations of a resource', async () => {
    await run(defineInvitationsHandler('elements'), event({ submodelKey, elementKey: encodeKey('Name') }))
    expect(target.invitations).toHaveBeenCalledWith({ resource: 'submodels', id: 'urn:sm', path: 'Name' })

    await expect(run(defineRevokeInvitationHandler('shells'), event({ shellKey: encodeKey('urn:aas'), invitationId: 'inv-1' }, { csrf: false })))
      .rejects
      .toMatchObject({ code: 'csrf_rejected' })
    for (const invitationId of ['../grants', 'a b', 'x'.repeat(201)]) {
      await expect(run(defineRevokeInvitationHandler('shells'), event({ shellKey: encodeKey('urn:aas'), invitationId })))
        .rejects
        .toMatchObject({ code: 'invalid_request' })
    }
    expect(target.revokeInvitation).not.toHaveBeenCalled()
    await run(defineRevokeInvitationHandler('shells'), event({ shellKey: encodeKey('urn:aas'), invitationId: 'inv-1' }))
    expect(target.revokeInvitation).toHaveBeenCalledWith({ resource: 'shells', id: 'urn:aas' }, 'inv-1')
    expect(opened.auditWrite).toHaveBeenLastCalledWith('success', { operation: 'revokeInvitation', resource: 'shells', id: 'urn:aas', invitationId: 'inv-1' })
  })

  it('replace the shell links of a submodel with If-Match', async () => {
    const aasIds = ['urn:aas']
    await expect(run(defineInheritanceHandler(), event({ submodelKey }, { body: { aasIds } })))
      .rejects
      .toMatchObject({ code: 'precondition_required' })
    await run(defineInheritanceHandler(), event({ submodelKey }, { headers: { 'if-match': '"3"' }, body: { aasIds } }))
    expect(target.setInheritance).toHaveBeenCalledWith({ resource: 'submodels', id: 'urn:sm' }, aasIds, '"3"')
    expect(opened.auditWrite).toHaveBeenLastCalledWith('success', { operation: 'setInheritance', resource: 'submodels', id: 'urn:sm', shells: 1 })
  })

  it('offer every right without sharing, and ask the target with it', async () => {
    await expect(run(defineRightsHandler('elements'), event({ submodelKey, elementKey: encodeKey('Name') })))
      .resolves
      .toMatchObject({ read: true, update: false })
    expect(target.effectiveRights).toHaveBeenCalledWith({ resource: 'submodels', id: 'urn:sm', path: 'Name' })

    target.capabilities.sharing = false
    try {
      await expect(run(defineRightsHandler('submodels'), event({ submodelKey })))
        .resolves
        .toEqual({ read: true, update: true, delete: true, execute: true, manage: true })
    } finally {
      target.capabilities.sharing = true
    }
  })
})
