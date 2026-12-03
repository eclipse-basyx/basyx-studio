import type { AccessDocument, AccessObject, AccessResource, EffectiveRights, InvitationResult } from '#shared/contract'
import type { RequestEvent } from 'nuxt/server'
import { getRequestHeader } from 'nuxt/server'
import { allRights } from '~~/server/lib/aas/basyx-go'
import { decodeKey } from '~~/server/lib/aas/keys'
import { StudioProblem } from '~~/server/lib/problem'
import { requireCsrf } from '~~/server/utils/auth'
import { elementRoute } from '~~/server/utils/elements'
import { defineStudioHandler, readValidated, routeParam } from '~~/server/utils/handler'
import { openTarget, requireCapability } from '~~/server/utils/target'
import { accessGrantsInputSchema, invitationInputSchema } from '#shared/contract'

// The sharing routes of shells, submodels, their elements and concept
// descriptions (ReBAC): the same four handlers, for the resource named by
// the route parameters.
type AccessKind = AccessResource | 'elements'

const keys = {
  'shells': { param: 'shellKey', label: 'shell key' },
  'submodels': { param: 'submodelKey', label: 'submodel key' },
  'concept-descriptions': { param: 'cdKey', label: 'concept description key' },
} satisfies Record<AccessResource, { param: string, label: string }>

function objectOf (event: RequestEvent, kind: AccessKind): AccessObject {
  if (kind !== 'elements') {
    return { resource: kind, id: decodeKey(routeParam(event, keys[kind].param), keys[kind].label) }
  }
  // Grants follow an element's idShortPath; operation variables and file parts have none of their own.
  const route = elementRoute(event)
  if (route.rest.length > 0 || route.idShortPath.includes('@')) {
    throw new StudioProblem('invalid_request', 'Only addressable elements can be shared.')
  }
  return { resource: 'submodels', id: route.submodelId, path: route.idShortPath }
}

/** Who has access to a resource (ReBAC grants), with the revision to change them. */
export function defineAccessGetHandler (kind: AccessKind) {
  return defineStudioHandler(async (event): Promise<AccessDocument> => {
    const object = objectOf(event, kind)
    const opened = await openTarget(event)
    await requireCapability(opened, 'sharing')
    const document = await opened.target.access(object)
    if (document.revision) {
      event.res.headers.set('ETag', document.revision)
    }
    return document
  })
}

/** Replaces the grants of a resource; `If-Match` must carry the revision that was read. */
export function defineAccessPutHandler (kind: AccessKind) {
  return defineStudioHandler(async (event): Promise<AccessDocument> => {
    await requireCsrf(event)
    const object = objectOf(event, kind)
    const revision = getRequestHeader(event, 'if-match')
    if (!revision) {
      throw new StudioProblem('precondition_required')
    }
    const { grants } = await readValidated(event, accessGrantsInputSchema)
    const opened = await openTarget(event)
    await requireCapability(opened, 'sharing')
    const details = { operation: 'setAccess', ...object, grants: grants.length }
    try {
      const document = await opened.target.setAccess(object, grants, revision)
      await opened.auditWrite('success', details)
      return document
    } catch (error) {
      await opened.auditWrite('failure', { ...details, code: error instanceof StudioProblem ? error.code : 'internal_error' })
      throw error
    }
  })
}

/** Creates an invitation that grants a relation on the resource to whoever accepts it. */
export function defineInvitationHandler (kind: AccessKind) {
  return defineStudioHandler(async (event): Promise<InvitationResult> => {
    await requireCsrf(event)
    const object = objectOf(event, kind)
    const input = await readValidated(event, invitationInputSchema)
    const opened = await openTarget(event)
    await requireCapability(opened, 'sharing')
    const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
    const details = { operation: 'invite', ...object, relation: input.relation, maxUses: input.maxUses }
    try {
      const invitation = await opened.target.invite(object, input.relation, expiresAt, input.maxUses)
      await opened.auditWrite('success', details)
      return invitation
    } catch (error) {
      await opened.auditWrite('failure', { ...details, code: error instanceof StudioProblem ? error.code : 'internal_error' })
      throw error
    }
  })
}

/**
 * The signed-in user's rights on a resource, so the UI hides actions that
 * would be refused. Without sharing the target decides per request; every
 * action is offered (D15).
 */
export function defineRightsHandler (kind: AccessKind) {
  return defineStudioHandler(async (event): Promise<EffectiveRights> => {
    const object = objectOf(event, kind)
    const opened = await openTarget(event)
    return opened.target.capabilities.sharing ? opened.target.effectiveRights(object) : allRights
  })
}
