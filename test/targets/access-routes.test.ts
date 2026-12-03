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

const target = {
  capabilities: { sharing: true },
  access: vi.fn(async () => ({ grants: [], revision: '"2"', issuer: 'https://idp' })),
  setAccess: vi.fn(async () => ({ grants: [], revision: '"3"', issuer: 'https://idp' })),
  invite: vi.fn(async () => ({ token: 'token-1', expiresAt: '2030-01-01T00:00:00Z' })),
  effectiveRights: vi.fn(async () => ({ read: true, update: false, delete: false, execute: false, manage: false })),
}
const opened = { target, auditWrite: vi.fn(async () => {}) }

vi.mock('nuxt/server', () => ({
  getRequestHeader: (event: FakeEvent, name: string) => event.headers[name],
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

const { defineAccessGetHandler, defineAccessPutHandler, defineInvitationHandler, defineRightsHandler } = await import('~~/server/utils/access')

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
      code: 'target_resource_not_found',
    })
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
