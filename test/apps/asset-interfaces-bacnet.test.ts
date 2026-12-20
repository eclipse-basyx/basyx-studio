// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { bacnetType, readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setFormFields } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { elementAt } from '../../apps/asset-interfaces/ui/src/model/references'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

function point (service: string, href = '/2,1/85', wire?: string, type = 'number') {
  const aid = newAidSubmodel('urn:test:aid')
  const item = addInterface(aid, 'bacnet', 'Heating', 'bacnet://1234')
  const path = addProperty(aid, item, 'setpoint', { type }, { href, bacnetType: wire, terms: { bacv_useService: service } })
  return { aid, path }
}

describe('BACnet/IP through DataLink', () => {
  it.each(['ReadProperty', 'SubscribeCOV', ''])('reads %s but does not write', service => {
    const { aid, path } = point(service, '/analog-value,1/present-value')
    const item = readAid(aid).interfaces[0]!
    expect(readable(item, path)).toBe(true)
    expect(deviceSinkProblems(item, item.properties[0]!)).toContain('bacnetService')
  })

  it('creates a typed write and preserves it when editing another term', () => {
    const { aid, path } = point('WriteProperty', '/2,1/85', 'Real')
    setFormFields(aid, path, { href: '/2,3/85' })
    const item = readAid(aid).interfaces[0]!
    expect(bacnetType(item.properties[0])).toBe('Real')
    expect(elementAt(aid, `${path}.forms.bacv_hasDataType`)?.supplementalSemanticIds).toEqual([
      { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: 'http://www.w3.org/2022/bacnet#Real' }] },
    ])
    expect(readable(item, path)).toBe(false)
    expect(deviceSinkProblems(item, item.properties[0]!)).toEqual([])
    setFormFields(aid, path, { bacnetType: null })
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('bacnetType')
  })

  it.each([
    ['ReadProperty', 'bacnet://other/2,1/85', 'Real', 'bacnetAddress'],
    ['ReadProperty', '/1024,1/85', 'Real', 'bacnetAddress'],
    ['SubscribeCOV', '/2,1/85/0', 'Real', 'bacnetService'],
    ['SubscribeCOV', '/2,1/77', 'Real', 'bacnetService'],
    ['WriteProperty', '/2,1/85', 'Boolean', 'bacnetType'],
  ])('warns about %s %s %s', (service, href, wire, code) => {
    const { aid, path } = point(service, href, wire)
    const model = readAid(aid)
    expect(readable(model.interfaces[0]!, path)).toBe(false)
    expect(validateAid(model).map(entry => entry.code)).toContain(code)
  })

  it('keeps a boolean enumeration map and refuses duplicate meanings', () => {
    const { aid, path } = point('WriteProperty', '/5,1/85', 'Enumerated', 'boolean')
    const type = elementAt(aid, `${path}.forms.bacv_hasDataType`)!
    const entry = (code: string, text: string) => ({
      modelType: 'SubmodelElementCollection',
      value: [
        { idShort: 'bacv_hasProtocolVal', modelType: 'Property', value: code },
        { idShort: 'bacv_hasLogicalVal', modelType: 'Property', value: text },
      ],
    })
    const values: JsonObject[] = [entry('0', 'false'), entry('1', 'true')]
    type.value = [{ modelType: 'SubmodelElementList', idShort: 'bacv_hasValueMap', value: values }]
    setFormFields(aid, path, { href: '/5,2/85' })
    const item = readAid(aid).interfaces[0]!
    expect(deviceSinkProblems(item, item.properties[0]!)).toEqual([])
    values.push(entry('2', '1'))
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('bacnetMap')
  })
})
