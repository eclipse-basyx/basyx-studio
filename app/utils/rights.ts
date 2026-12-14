// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { EffectiveRights, RightAction } from '#shared/contract'
import { decodeResourceKey } from './aas'

// The user's rights on the rows of the element tree where the target shares
// access (ReBAC, D15). Without sharing the target decides per request, so
// everything is offered.

/** A tree row: a submodel (`elementKey` null) or one of its elements. */
export interface RightsRow {
  submodelKey: string
  elementKey: string | null
}

/**
 * Elements are shared on their own: a grant follows the idShortPath and
 * covers the element and its descendants. Operation variables and file parts
 * (`@` in the locator) have no grants of their own and take their submodel's.
 */
export function hasOwnGrants (row: RightsRow | null): boolean {
  const locator = row?.elementKey ? decodeResourceKey(row.elementKey) : null
  return locator !== null && !locator.includes('@')
}

/** A right on a submodel; a submodel whose rights are unknown offers nothing. */
export function submodelCan (sharing: boolean, rights: Record<string, EffectiveRights | null> | undefined, submodelKey: string, action: RightAction): boolean {
  return !sharing || (rights?.[submodelKey]?.[action] ?? false)
}

/**
 * A right on a row: an element's own effective rights (they include its
 * submodel's), else its submodel's; the page's rights without a row.
 */
export function rowCan (action: RightAction, row: RightsRow | null, context: {
  sharing: boolean
  page: (action: RightAction) => boolean
  submodel: (submodelKey: string, action: RightAction) => boolean
  element: EffectiveRights | undefined
}): boolean {
  if (!row) {
    return context.page(action)
  }
  if (!context.sharing) {
    return true
  }
  return hasOwnGrants(row) ? (context.element?.[action] ?? false) : context.submodel(row.submodelKey, action)
}
