// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { aidSubmodelSemanticIds, bacnetType, readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setEndpointSecurity, setFormFields } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { elementAt } from '../../apps/asset-interfaces/ui/src/model/references'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, pushesChanges, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

function point (service: string, href = '/2,1/85', wire?: string, type = 'number') {
  const aid = newAidSubmodel('urn:test:aid')
  const item = addInterface(aid, 'bacnet', 'Heating', 'bacnet://1234')
  const path = addProperty(aid, item, 'setpoint', { type }, { href, bacnetType: wire, terms: { bacv_useService: service } })
  return { aid, path }
}

describe('BACnet/IP through DataLink', () => {
  it.each(['ReadProperty', 'WriteProperty'])('requires AID 1.2 for %s', service => {
    const { aid, path } = point(service, '/2,1/85', 'Real')
    const check = () => {
      const item = readAid(aid).interfaces[0]!
      return service === 'ReadProperty' ? readable(item, path) : deviceSinkProblems(item, item.properties[0]!).length === 0
    }
    expect(check()).toBe(true)
    aid.semanticId = { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: aidSubmodelSemanticIds['1.1'] }] }
    expect(check()).toBe(false)
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('bacnetInterface')
  })

  it.each(['interface', 'property', 'binding'])('checks the %s semantic ID on imported points', field => {
    const { aid, path } = point('WriteProperty', '/2,1/85', 'Real')
    const element = elementAt(aid, readAid(aid).interfaces[0]!.path)!
    if (field === 'binding') {
      const ids = element.supplementalSemanticIds as JsonObject[]
      ids.unshift({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: 'urn:vendor:xyz' }] })
    } else {
      delete (field === 'interface' ? element : elementAt(aid, path)!).semanticId
    }
    const item = readAid(aid).interfaces[0]!
    expect(deviceSinkProblems(item, item.properties[0]!)).toContain('bacnetInterface')
    setFormFields(aid, path, { terms: { bacv_useService: 'ReadProperty' } })
    expect(readable(readAid(aid).interfaces[0]!, path)).toBe(false)
  })

  it('requires a declared binding even if the form has BACnet terms', () => {
    const { aid, path } = point('ReadProperty')
    const item = readAid(aid).interfaces[0]!
    delete elementAt(aid, item.path)!.supplementalSemanticIds
    expect(readable(readAid(aid).interfaces[0]!, path)).toBe(false)
  })

  it.each(['ReadProperty', 'SubscribeCOV', ''])('reads %s but does not write', service => {
    const { aid, path } = point(service, '/analog-value,1/present-value')
    const item = readAid(aid).interfaces[0]!
    expect(readable(item, path)).toBe(true)
    expect(deviceSinkProblems(item, item.properties[0]!)).toContain('bacnetService')
  })

  it.each(['ReadProperty', 'SubscribeCOV', 'bacv:SubscribeCOV'])('reports the delivery mode of %s', service => {
    const { aid } = point(service)
    const property = readAid(aid).interfaces[0]!.properties[0]!
    expect(pushesChanges('bacnet', property)).toBe(service !== 'ReadProperty')
  })

  it('keeps vendor references when changing the type', () => {
    const { aid, path } = point('WriteProperty', '/2,1/85', 'Real')
    const type = elementAt(aid, `${path}.forms.bacv_hasDataType`)!
    const vendor = { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: 'urn:vendor:xyz' }] }
    ;(type.supplementalSemanticIds as JsonObject[]).push(vendor)
    setFormFields(aid, path, { bacnetType: 'Double' })
    setFormFields(aid, path, { bacnetType: null })
    expect(type.supplementalSemanticIds).toContainEqual(vendor)
    expect(bacnetType(readAid(aid).interfaces[0]!.properties[0])).toBe('Double')
  })

  it('inherits nosec on an uppercase absolute href and rejects missing security', () => {
    const { aid, path } = point('ReadProperty', 'BACNET://1234/analog-input,1/85')
    const item = readAid(aid).interfaces[0]!
    expect(readable(item, path)).toBe(true)
    setEndpointSecurity(aid, item.path, [])
    expect(readable(readAid(aid).interfaces[0]!, path)).toBe(false)
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('bacnetSecurity')
  })

  it('requires a collection with a single-key BACnet type reference', () => {
    const { aid, path } = point('WriteProperty', '/2,1/85', 'Double')
    const type = elementAt(aid, `${path}.forms.bacv_hasDataType`)!
    type.modelType = 'Property'
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('bacnetType')
    type.modelType = 'SubmodelElementCollection'
    const ref = (type.supplementalSemanticIds as JsonObject[])[0]!
    ;(ref.keys as JsonObject[]).push({ type: 'GlobalReference', value: 'urn:test' })
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('bacnetType')
  })

  it('reads and edits BACnet terms in place by their semantic IDs', () => {
    const { aid, path } = point('WriteProperty', '/2,1/85', 'Real')
    const type = elementAt(aid, `${path}.forms.bacv_hasDataType`)!
    const service = elementAt(aid, `${path}.forms.bacv_useService`)!
    type.idShort = 'wireType'
    service.idShort = 'operation'
    const item = readAid(aid).interfaces[0]!
    expect(readable(item, path)).toBe(false)
    expect(deviceSinkProblems(item, item.properties[0]!)).toEqual([])
    setFormFields(aid, path, { bacnetType: 'Double', terms: { bacv_useService: 'ReadProperty' } })
    expect(service.value).toBe('ReadProperty')
    expect(bacnetType(readAid(aid).interfaces[0]!.properties[0])).toBe('Double')
    expect(elementAt(aid, `${path}.forms.bacv_hasDataType`)).toBeFalsy()
    expect(elementAt(aid, `${path}.forms.bacv_useService`)).toBeFalsy()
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
    expect(elementAt(aid, `${path}.forms.bacv_hasDataType`)).toBeFalsy()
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
    setFormFields(aid, path, { href: '/5,2/85', bacnetType: null })
    expect(readAid(aid).interfaces[0]!.properties[0]!.form!.terms.some(term => term.keepBacnetType)).toBe(true)
    const item = readAid(aid).interfaces[0]!
    expect(deviceSinkProblems(item, item.properties[0]!)).toEqual([])
    values.push(entry('2', '1'))
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('bacnetMap')
  })
})
