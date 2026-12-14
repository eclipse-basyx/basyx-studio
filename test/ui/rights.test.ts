// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { EffectiveRights, RightAction } from '#shared/contract'
import { describe, expect, it } from 'vitest'
import { resourceKey } from '~~/app/utils/aas'
import { hasOwnGrants, rowCan, submodelCan } from '~~/app/utils/rights'

// What the element tree offers per row where the target shares access:
// the row menu (canMenu), the selection (canSelected) and the submodels a
// shell takes along when it is deleted (deletableRefs).

const none: EffectiveRights = { read: false, update: false, delete: false, execute: false, manage: false }
const rights = (...granted: RightAction[]): EffectiveRights => ({ ...none, ...Object.fromEntries(granted.map(action => [action, true])) })

const submodelRights = { mine: rights('read', 'update', 'delete', 'manage'), viewed: rights('read'), unknown: null }
function context (element?: EffectiveRights, sharing = true) {
  return {
    sharing,
    page: (action: RightAction) => action === 'read',
    submodel: (key: string, action: RightAction) => submodelCan(sharing, submodelRights, key, action),
    element,
  }
}
const element = (submodelKey: string, locator: string) => ({ submodelKey, elementKey: resourceKey(locator) })

describe('rights on tree rows', () => {
  it('give elements their own grants, but not operation variables or file parts', () => {
    expect(hasOwnGrants(element('mine', 'List[2].Value'))).toBe(true)
    expect(hasOwnGrants(element('mine', 'Operation@in.Input'))).toBe(false)
    expect(hasOwnGrants({ submodelKey: 'mine', elementKey: null })).toBe(false)
    expect(hasOwnGrants(null)).toBe(false)
  })

  it('offer a submodel row what the user may do on the submodel', () => {
    const row = { submodelKey: 'viewed', elementKey: null }
    expect(rowCan('read', row, context())).toBe(true)
    expect(rowCan('update', row, context())).toBe(false)
    expect(rowCan('manage', { submodelKey: 'mine', elementKey: null }, context())).toBe(true)
  })

  it('offer an element row its own rights, also beyond its submodel', () => {
    const row = element('viewed', 'Name')
    expect(rowCan('update', row, context(rights('read', 'update')))).toBe(true)
    expect(rowCan('manage', row, context(rights('read', 'update')))).toBe(false)
  })

  it('offer nothing while an element\'s rights are unknown or refused', () => {
    expect(rowCan('read', element('mine', 'Name'), context(undefined))).toBe(false)
  })

  it('take the submodel\'s rights for operation variables', () => {
    expect(rowCan('update', element('mine', 'Operation@in.Input'), context(undefined))).toBe(true)
    expect(rowCan('update', element('viewed', 'Operation@in.Input'), context(rights('update')))).toBe(false)
  })

  it('fall back to the page\'s rights without a row', () => {
    expect(rowCan('read', null, context())).toBe(true)
    expect(rowCan('update', null, context())).toBe(false)
  })

  it('offer everything without sharing', () => {
    expect(rowCan('delete', element('viewed', 'Name'), context(undefined, false))).toBe(true)
    expect(submodelCan(false, undefined, 'unknown', 'delete')).toBe(true)
  })

  it('let a shell take along only the submodels the user may delete', () => {
    const deletable = ['mine', 'viewed', 'unknown', 'missing'].filter(key => submodelCan(true, submodelRights, key, 'delete'))
    expect(deletable).toEqual(['mine'])
  })
})
