// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AccessGrant, AccessPrincipal, RightAction } from '#shared/contract'
import { accessRelations } from '#shared/contract'

/** The order of roles in lists: most rights first. */
export const roleOrder = ['owner', 'editor', 'executor', 'viewer'] as const

export const roleIcons: Record<string, string> = {
  viewer: 'mdi-eye-outline',
  editor: 'mdi-pencil-outline',
  executor: 'mdi-play-circle-outline',
  owner: 'mdi-shield-crown-outline',
}

export const rightIcons: Record<RightAction, string> = {
  read: 'mdi-eye-outline',
  update: 'mdi-pencil-outline',
  delete: 'mdi-delete-outline',
  execute: 'mdi-play-circle-outline',
  manage: 'mdi-account-key-outline',
}

/** The roles of a shared resource (its path below the target): concept descriptions have no operations to run. */
export function rolesFor (path: string): string[] {
  return accessRelations.filter(role => role !== 'executor' || !path.startsWith('concept-descriptions/'))
}

/** The i18n key of a role, `other` for one the infrastructure defines. */
export function knownRole (relation: string): string {
  return (accessRelations as readonly string[]).includes(relation) ? relation : 'other'
}

export function isPrincipal (grant: AccessGrant, principal: AccessPrincipal | null): boolean {
  return grant.subjectType === 'user' && grant.issuer === principal?.issuer && grant.subject === principal.subject
}

export function sameGrant (left: AccessGrant, right: AccessGrant): boolean {
  return left.relation === right.relation && left.subjectType === right.subjectType && left.issuer === right.issuer && left.subject === right.subject
}

/** Grants with the most rights first, then by name. */
export function sortedGrants (grants: AccessGrant[]): AccessGrant[] {
  const rank = (relation: string) => {
    const index = (roleOrder as readonly string[]).indexOf(relation)
    return index === -1 ? roleOrder.length : index
  }
  return grants.toSorted((left, right) => rank(left.relation) - rank(right.relation) || left.subject.localeCompare(right.subject))
}

/** A change in the Share dialog that cannot be undone, shown for confirmation before `run`. */
export interface PendingConfirmation {
  title: string
  text: string
  /** The label of the confirming button. */
  confirm: string
  run: () => void
}
