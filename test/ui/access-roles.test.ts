// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AccessGrant } from '#shared/contract'
import { describe, expect, it } from 'vitest'
import { isPrincipal, knownRole, rolesFor, sameGrant, sortedGrants } from '~~/app/utils/access-roles'

// The roles and grants the Share dialog offers and lists.

function grant (relation: string, subject: string, subjectType: 'user' | 'group' = 'user', issuer = 'https://idp'): AccessGrant {
  return { relation, subjectType, issuer, subject }
}

describe('the roles of a shared resource', () => {
  it('leave out running operations for concept descriptions only', () => {
    expect(rolesFor('shells/a')).toContain('executor')
    expect(rolesFor('submodels/s/elements/e')).toContain('executor')
    expect(rolesFor('concept-descriptions/c')).not.toContain('executor')
    expect(rolesFor('concept-descriptions/c')).toContain('owner')
  })

  it('name roles the infrastructure defines as other', () => {
    expect(knownRole('editor')).toBe('editor')
    expect(knownRole('auditor')).toBe('other')
  })
})

describe('the grants of a shared resource', () => {
  it('are the same only with the same role, kind, issuer and subject', () => {
    expect(sameGrant(grant('viewer', 'alice'), grant('viewer', 'alice'))).toBe(true)
    expect(sameGrant(grant('viewer', 'alice'), grant('editor', 'alice'))).toBe(false)
    expect(sameGrant(grant('viewer', 'alice'), grant('viewer', 'alice', 'group'))).toBe(false)
    expect(sameGrant(grant('viewer', 'alice'), grant('viewer', 'alice', 'user', 'https://other'))).toBe(false)
  })

  it('mark the signed-in user, never a group of the same name', () => {
    const principal = { issuer: 'https://idp', subject: 'alice' }
    expect(isPrincipal(grant('owner', 'alice'), principal)).toBe(true)
    expect(isPrincipal(grant('owner', 'alice', 'group'), principal)).toBe(false)
    expect(isPrincipal(grant('owner', 'alice', 'user', 'https://other'), principal)).toBe(false)
    expect(isPrincipal(grant('owner', 'alice'), null)).toBe(false)
  })

  it('list the most rights first, then by name, other roles last', () => {
    const sorted = sortedGrants([grant('viewer', 'bob'), grant('auditor', 'ann'), grant('owner', 'zoe'), grant('viewer', 'al'), grant('editor', 'carl')])
    expect(sorted.map(item => `${item.relation}:${item.subject}`)).toEqual(['owner:zoe', 'editor:carl', 'viewer:al', 'viewer:bob', 'auditor:ann'])
  })
})
