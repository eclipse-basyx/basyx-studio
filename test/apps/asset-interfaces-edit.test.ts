// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { jsonization, verification } from '@aas-core-works/aas-core3.1-typescript'
import { describe, expect, it } from 'vitest'
import { addressOf, readAid, termValue } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, addSecurityScheme, duplicateProperty, freeIdShort, moveProperty, removeElement, removeSecurityScheme, renameProperty, setEndpointSecurity, setEndpointTerm, setFormFields, setInterfaceField, setPropertyFields, setSchemeField, toIdShort } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { childNamed, children } from '../../apps/asset-interfaces/ui/src/model/elements'
import { parseModbusCsv, parseTopics, splitCsv } from '../../apps/asset-interfaces/ui/src/model/imports'
import { elementAt } from '../../apps/asset-interfaces/ui/src/model/references'
import { importThingDescription, toThingDescription } from '../../apps/asset-interfaces/ui/src/model/td'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

// The asset interfaces editor's changes to AID drafts, its Thing Description
// import and export and its CSV and topic imports. Every result must stay
// valid AAS (AAS Core 3.1) and keep what the editor does not touch.

const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
const demoAid = () => structuredClone(demo.submodels.find(item => item.idShort === 'AssetInterfacesDescription')!)
const example = JSON.parse(readFileSync(new URL('fixtures/asset-interfaces/aid-1.2.1-example.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }

function verify (value: JsonObject): string[] {
  const parsed = jsonization.submodelFromJsonable(value as never)
  if (parsed.error !== null) {
    return [`${parsed.error.path}: ${parsed.error.message}`]
  }
  return [...verification.verify(parsed.mustValue())].map(error => `${error.path}: ${error.message}`)
}

describe('editing an AID', () => {
  it('makes idShorts from names', () => {
    expect(toIdShort('Voltage L1–N')).toBe('Voltage_L1_N')
    expect(toIdShort('3000')).toBe('p_3000')
    expect(toIdShort('  ')).toBe('property')
    // AAS 3 idShorts have at least two characters.
    expect(toIdShort('T')).toBe('T_')
    expect(freeIdShort({ modelType: 'SubmodelElementCollection', value: [{ idShort: 'ab' }, { idShort: 'ab_2' }] }, 'ab')).toBe('ab_3')
  })

  it('adds an interface with properties and forms that verify', () => {
    const submodel = newAidSubmodel('urn:test:aid')
    const path = addInterface(submodel, 'modbus', 'Meter over Modbus', 'modbus+tcp://meter:502/1/')
    expect(path).toBe('InterfaceModbus')
    setEndpointTerm(submodel, path, 'modv_mostSignificantWord', 'true')
    const voltage = addProperty(submodel, path, 'Voltage L1', { type: 'number', unit: 'V', min: '0', max: '400' }, { href: '3000?quantity=2', terms: { modv_function: 'readHoldingRegisters', modv_type: 'xsd:float' } })
    expect(voltage).toBe('InterfaceModbus.InteractionMetadata.properties.Voltage_L1')
    const status = addProperty(submodel, path, 'status', { type: 'object' }, { href: '4000' })
    addProperty(submodel, status, 'state', { type: 'string' })
    expect(verify(submodel)).toEqual([])
    const item = readAid(submodel).interfaces[0]!
    expect(item.binding).toBe('modbus')
    expect(termValue(item.endpointTerms, 'modv_mostSignificantWord')).toBe('true')
    expect(item.properties[0]).toMatchObject({ idShort: 'Voltage_L1', title: 'Voltage L1', type: 'number', unit: 'V', min: '0', max: '400' })
    expect(addressOf('modbus', item.base, item.properties[0]!.form)).toBe('3000 ×2')
    expect(item.properties[1]!.properties.map(property => property.idShort)).toEqual(['state'])
    expect(item.properties[1]!.properties[0]!.form).toBeUndefined()
    expect(validateAid(readAid(submodel))).toEqual([])
  })

  it('puts new fields where the template has them and removes empty ones', () => {
    const submodel = newAidSubmodel('urn:test:aid')
    const path = addInterface(submodel, 'http', 'API')
    const property = addProperty(submodel, path, 'temperature', {}, { href: '/t', terms: { htv_methodName: 'GET' } })
    setPropertyFields(submodel, property, { unit: 'Cel', type: 'number', observable: true })
    const element = elementAt(submodel, property)!
    // The template's order: key, type, title, observable, const, default, unit, …, forms.
    expect(children(element).map(child => child.idShort)).toEqual(['type', 'title', 'observable', 'unit', 'forms'])
    setPropertyFields(submodel, property, { unit: '', min: '', max: '' })
    expect(children(element).map(child => child.idShort)).toEqual(['type', 'title', 'observable', 'forms'])
    setInterfaceField(submodel, path, 'base', 'http://device/')
    setInterfaceField(submodel, path, 'title', '')
    expect(readAid(submodel).interfaces[0]).toMatchObject({ base: 'http://device/', title: undefined })
    expect(verify(submodel)).toEqual([])
  })

  it('keeps elements it does not know', () => {
    const submodel = structuredClone(example.submodels.find(item => item.idShort === 'AssetInterfacesDescription')!)
    const before = JSON.stringify(elementAt(submodel, 'InterfaceHTTP.InteractionMetadata.properties.Voltage_L1_N.forms'))
    expect(before).toContain('htv_pollingTime')
    setFormFields(submodel, 'InterfaceHTTP.InteractionMetadata.properties.Voltage_L1_N', { href: 'L1/value' })
    const after = elementAt(submodel, 'InterfaceHTTP.InteractionMetadata.properties.Voltage_L1_N.forms')!
    expect(JSON.stringify(after)).toContain('htv_pollingTime')
    expect(childNamed(after, 'href')?.value).toBe('L1/value')
    // Interfaces the edit did not touch stay byte for byte.
    const original = example.submodels.find(item => item.idShort === 'AssetInterfacesDescription')!
    expect(children(submodel).slice(1)).toEqual(children(original).slice(1))
  })

  it('removes an item of a list by its position', () => {
    const submodel: JsonObject = { modelType: 'Submodel', submodelElements: [{ modelType: 'SubmodelElementList', idShort: 'items', value: [{ modelType: 'Property', valueType: 'xs:string', value: 'a' }, { modelType: 'Property', valueType: 'xs:string', value: 'b' }] }] }
    removeElement(submodel, 'items[0]')
    expect(children(childNamed(submodel, 'items')).map(item => item.value)).toEqual(['b'])
  })

  it('reads OPC UA addresses that are no clean node IDs', () => {
    const form = (href: string) => ({ path: '', href, contentType: undefined, subprotocol: undefined, security: [], terms: [] })
    expect(addressOf('opcua', undefined, form('?id=ns=2;s=Level%'))).toBe('ns=2;s=Level%')
    expect(addressOf('opcua', undefined, form('?id=ns=2;s=Level'))).toBe('ns=2;s=Level')
  })

  it('moves, duplicates, renames and removes properties', () => {
    const submodel = demoAid()
    const base = 'InterfaceHTTP.InteractionMetadata.properties'
    moveProperty(submodel, `${base}.voltage_l2`, -1)
    const names = () => readAid(submodel).interfaces[0]!.properties.map(property => property.idShort)
    expect(names()).toEqual(['voltage_l2', 'voltage_l1', 'voltage_l3', 'status'])
    moveProperty(submodel, `${base}.voltage_l2`, -1)
    expect(names()[0]).toBe('voltage_l2')
    expect(duplicateProperty(submodel, `${base}.status`)).toBe(`${base}.status_2`)
    expect(renameProperty(submodel, `${base}.status_2`, 'health')).toBe(`${base}.health`)
    removeElement(submodel, `${base}.voltage_l3`)
    expect(names()).toEqual(['voltage_l2', 'voltage_l1', 'status', 'health'])
    removeElement(submodel, 'InterfaceOPCUA')
    expect(readAid(submodel).interfaces.map(item => item.idShort)).toEqual(['InterfaceHTTP', 'InterfaceMQTT', 'InterfaceMODBUS'])
    expect(verify(submodel)).toEqual([])
  })

  it('adds, uses and removes security schemes', () => {
    const submodel = demoAid()
    addSecurityScheme(submodel, 'InterfaceMQTT', 'apikey_sc')
    setSchemeField(submodel, 'InterfaceMQTT', 'apikey_sc', 'in', 'header')
    setSchemeField(submodel, 'InterfaceMQTT', 'apikey_sc', 'name', 'X-Key')
    setEndpointSecurity(submodel, 'InterfaceMQTT', ['apikey_sc'])
    let item = readAid(submodel).interfaces[1]!
    expect(item.security).toEqual(['apikey_sc'])
    expect(item.securitySchemes.find(scheme => scheme.name === 'apikey_sc')).toMatchObject({ scheme: 'apikey', fields: [{ idShort: 'name', value: 'X-Key' }, { idShort: 'in', value: 'header' }] })
    expect(verify(submodel)).toEqual([])
    removeSecurityScheme(submodel, 'InterfaceMQTT', 'apikey_sc')
    item = readAid(submodel).interfaces[1]!
    expect(item.security).toEqual([])
    expect(item.securitySchemes.map(scheme => scheme.name)).toEqual(['nosec_sc'])
  })

  it('adds the OPC UA security schemes as the template writes them, for OPC UA only', () => {
    const submodel = demoAid()
    const path = addInterface(submodel, 'opcua', 'Controller', 'opc.tcp://device:4840')
    expect(() => addSecurityScheme(submodel, 'InterfaceMQTT', 'opcua_channel_sc')).toThrow()
    addSecurityScheme(submodel, path, 'opcua_authentication_sc')
    addSecurityScheme(submodel, path, 'opcua_channel_sc')
    setSchemeField(submodel, path, 'opcua_channel_sc', 'uav_securityMode', 'SignAndEncrypt')
    setSchemeField(submodel, path, 'opcua_channel_sc', 'uav_securityPolicy', 'http://opcfoundation.org/UA/SecurityPolicy#Basic256Sha256')
    setSchemeField(submodel, path, 'opcua_authentication_sc', 'uav_userIdentityToken', 'username')
    setEndpointSecurity(submodel, path, ['opcua_channel_sc', 'opcua_authentication_sc'])

    const definitions = childNamed(childNamed(elementAt(submodel, path), 'EndpointMetadata'), 'securityDefinitions')
    // In the template's order, ahead of the WoT schemes.
    expect(children(definitions).map(definition => definition.idShort)).toEqual(['opcua_channel_sc', 'opcua_authentication_sc', 'nosec_sc'])
    const channel = childNamed(definitions, 'opcua_channel_sc')!
    expect(channel.semanticId).toEqual({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: 'http://opcfoundation.org/UA/WoT-Binding/OPCUASecurityChannelScheme' }] })
    expect(children(channel).map(term => [term.idShort, term.value, (term.semanticId as { keys: Array<{ value: string }> }).keys[0]!.value])).toEqual([
      ['scheme', 'uav_channelsec', 'https://www.w3.org/2019/wot/security#SecurityScheme'],
      ['uav_securityMode', 'SignAndEncrypt', 'http://opcfoundation.org/UA/WoT-Binding/securityMode'],
      ['uav_securityPolicy', 'http://opcfoundation.org/UA/SecurityPolicy#Basic256Sha256', 'http://opcfoundation.org/UA/WoT-Binding/securityPolicy'],
    ])
    expect(children(childNamed(definitions, 'opcua_authentication_sc')).map(term => [term.idShort, term.value])).toEqual([['scheme', 'uav_authentication'], ['uav_userIdentityToken', 'username']])

    const item = readAid(submodel).interfaces.find(entry => entry.path === path)!
    expect(item.security).toEqual(['opcua_channel_sc', 'opcua_authentication_sc'])
    expect(item.securitySchemes.find(scheme => scheme.name === 'opcua_authentication_sc')).toMatchObject({ scheme: 'uav_authentication', fields: [{ idShort: 'uav_userIdentityToken', value: 'username' }] })
    expect(verify(submodel)).toEqual([])
  })
})

describe('Thing Descriptions', () => {
  it('exports an interface with prefixed terms and typed values', () => {
    const modbus = readAid(demoAid()).interfaces[2]!
    const td = toThingDescription(modbus)
    expect(td['@context']).toEqual(['https://www.w3.org/2022/wot/td/v1.1', { modv: 'https://www.w3.org/2019/wot/modbus#' }])
    expect(td).toMatchObject({ 'title': 'PM-200 Modbus TCP', 'base': 'modbus+tcp://pm-200.local:502/1/', 'security': ['nosec_sc'], 'modv:mostSignificantByte': true })
    expect((td.properties as JsonObject).current_l1).toEqual({
      title: 'Current L1',
      type: 'number',
      unit: 'A',
      forms: [{ 'href': '3000?quantity=2', 'modv:function': 'readHoldingRegisters', 'modv:type': 'xsd:float' }],
    })
  })

  it('round-trips the demo\'s interfaces through Thing Descriptions', () => {
    for (const item of readAid(demoAid()).interfaces) {
      const submodel = newAidSubmodel('urn:test:aid')
      const { interfaces } = importThingDescription(submodel, toThingDescription(item))
      expect(interfaces).toHaveLength(1)
      expect(verify(submodel)).toEqual([])
      const imported = readAid(submodel).interfaces[0]!
      expect(imported.binding).toBe(item.binding)
      expect(imported.title).toBe(item.title)
      expect(imported.base).toBe(item.base)
      expect(imported.security).toEqual(item.security)
      expect(imported.endpointTerms.map(term => [term.idShort, term.value])).toEqual(item.endpointTerms.map(term => [term.idShort, term.value]))
      const shape = (properties: typeof item.properties): unknown => properties.map(property => ({
        name: property.idShort,
        title: property.title,
        type: property.type,
        unit: property.unit,
        address: addressOf(item.binding, item.base, property.form),
        terms: property.form?.terms.map(term => [term.idShort, term.value]),
        nested: shape(property.properties),
      }))
      expect(shape(imported.properties)).toEqual(shape(item.properties))
    }
  })

  it('round-trips the OPC UA security schemes through Thing Descriptions', () => {
    const source = newAidSubmodel('urn:test:aid')
    const path = addInterface(source, 'opcua', 'Controller', 'opc.tcp://device:4840')
    addSecurityScheme(source, path, 'opcua_channel_sc')
    addSecurityScheme(source, path, 'opcua_authentication_sc')
    setSchemeField(source, path, 'opcua_channel_sc', 'uav_securityMode', 'SignAndEncrypt')
    setSchemeField(source, path, 'opcua_channel_sc', 'uav_securityPolicy', 'Basic256Sha256')
    setSchemeField(source, path, 'opcua_authentication_sc', 'uav_userIdentityToken', 'username')
    setEndpointSecurity(source, path, ['opcua_channel_sc', 'opcua_authentication_sc'])
    const item = readAid(source).interfaces[0]!

    const submodel = newAidSubmodel('urn:test:aid')
    const { notes } = importThingDescription(submodel, toThingDescription(item))
    const imported = readAid(submodel).interfaces[0]!
    expect(notes).toEqual([])
    expect(imported.binding).toBe('opcua')
    expect(imported.security).toEqual(item.security)
    expect(imported.securitySchemes.map(scheme => [scheme.name, scheme.fields.map(field => [field.idShort, field.value])])).toEqual(item.securitySchemes.map(scheme => [scheme.name, scheme.fields.map(field => [field.idShort, field.value])]))
    expect(verify(submodel)).toEqual([])
  })

  it('splits a Thing Description by binding and keeps names that are no idShorts as key', () => {
    const submodel = newAidSubmodel('urn:test:aid')
    const { interfaces, notes } = importThingDescription(submodel, {
      title: 'Lamp',
      base: 'http://lamp.local/',
      securityDefinitions: { basic: { scheme: 'basic', in: 'header' }, chan: { scheme: 'uav_channelsec' }, custom: { scheme: 'uma' } },
      security: ['basic'],
      properties: {
        'on/off': { type: 'boolean', forms: [{ 'href': 'state', 'htv:methodName': 'GET' }] },
        'brightness': { type: 'integer', minimum: 0, maximum: 100, forms: [{ 'href': 'mqtt://broker/lamp/brightness', 'mqv:qos': '1' }] },
        'hours': { type: 'number', forms: [{ href: 'opc.tcp://lamp.local:4840/?id=ns=2;s=Hours' }] },
      },
      actions: { toggle: { forms: [{ href: 'toggle' }] } },
    })
    expect(interfaces).toEqual(['InterfaceHTTP', 'InterfaceMQTT', 'InterfaceOPCUA'])
    // `chan` is skipped for HTTP and MQTT but taken by OPC UA, so only `custom` is left out.
    expect(notes).toEqual([{ code: 'actionsSkipped', params: { count: 1 } }, { code: 'schemeSkipped', params: { name: 'custom' } }])
    const [http, mqtt, opcua] = readAid(submodel).interfaces
    expect(opcua!.securitySchemes.map(scheme => scheme.name)).toContain('opcua_channel_sc')
    expect(http).toMatchObject({ title: 'Lamp (HTTP)', base: 'http://lamp.local/', security: ['basic_sc'] })
    expect(http!.securitySchemes.map(scheme => scheme.name)).toEqual(['basic_sc'])
    expect(http!.properties[0]).toMatchObject({ idShort: 'on_off', key: 'on/off', type: 'boolean' })
    expect(mqtt).toMatchObject({ title: 'Lamp (MQTT)', base: undefined })
    expect(mqtt!.properties[0]).toMatchObject({ idShort: 'brightness', min: '0', max: '100' })
    expect(termValue(mqtt!.properties[0]!.form!.terms, 'mqv_qos')).toBe('1')
    expect(verify(submodel)).toEqual([])
  })
})

describe('imports', () => {
  it('splits CSV lines with quotes', () => {
    expect(splitCsv('a;"b;c";"d ""e"""', ';')).toEqual(['a', 'b;c', 'd "e"'])
  })

  it('reads a Modbus register list', () => {
    const result = parseModbusCsv([
      'Name;Register;Type;Unit;Description',
      'voltage_l1;3000;float;V;Voltage L1',
      'state;100;uint16;;Operating state',
      'energy;3200;double;kWh;',
      'counter;3300;xsd:long;;',
      'power;3400;float32;W;',
      'reading;3500;FLOAT64;;',
      ';4000;float;;',
      'broken;x;float;;',
    ].join('\n'))
    expect(result.errors).toEqual([{ line: 8, code: 'nameMissing' }, { line: 9, code: 'addressInvalid', params: { value: 'x' } }])
    expect(result.properties.map(property => [property.name, property.form.href, property.fields.type, property.form.terms?.modv_type])).toEqual([
      ['voltage_l1', '3000?quantity=2', 'number', 'xsd:float'],
      ['state', '100', 'integer', 'xsd:unsignedShort'],
      ['energy', '3200?quantity=4', 'number', 'xsd:double'],
      // Without a quantity column: 64 bits in four registers, 32 in two.
      ['counter', '3300?quantity=4', 'integer', 'xsd:long'],
      ['power', '3400?quantity=2', 'number', 'xsd:float'],
      ['reading', '3500?quantity=4', 'number', 'xsd:double'],
    ])
    expect(result.properties[0]!.fields).toMatchObject({ title: 'Voltage L1', unit: 'V' })
    expect(parseModbusCsv('foo,bar\n1,2').errors).toEqual([{ line: 1, code: 'headerMissing', params: { columns: 'name, address' } }])
  })

  it('reads MQTT topics', () => {
    const result = parseTopics('# meter\nplant/meter/power\nplant/meter/energy;energy_total;number;kWh\nplant/+/x\n')
    expect(result.errors).toEqual([{ line: 4, code: 'topicInvalid', params: { value: 'plant/+/x' } }])
    expect(result.properties.map(property => [property.name, property.form.href, property.fields.unit])).toEqual([
      ['power', 'plant/meter/power', undefined],
      ['energy_total', 'plant/meter/energy', 'kWh'],
    ])
  })

  it('adds imported properties that verify', () => {
    const submodel = newAidSubmodel('urn:test:aid')
    const path = addInterface(submodel, 'modbus', 'Meter')
    for (const property of parseModbusCsv('name,address,type\nvoltage,3000,float\nstate,100,uint16').properties) {
      addProperty(submodel, path, property.name, property.fields, property.form)
    }
    expect(verify(submodel)).toEqual([])
    expect(readAid(submodel).interfaces[0]!.properties.map(property => property.idShort)).toEqual(['voltage', 'state'])
  })
})
