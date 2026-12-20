// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { addressOf, readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setFormFields, setInterfaceField } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { importThingDescription, toThingDescription } from '../../apps/asset-interfaces/ui/src/model/td'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

function machine () {
  const aid = newAidSubmodel('urn:test:aid')
  const item = addInterface(aid, 'mtconnect', 'Lathe', 'https://agent.example/OKUMA/')
  const path = addProperty(aid, item, 'SpindleSpeed', { type: 'number' }, {
    terms: { mtconnect_dataItemId: 'LS1speed' },
  })
  return { aid, item, path, read: () => readAid(aid).interfaces[0]! }
}

describe('MTConnect extension', () => {
  it('round-trips an XML source with its data item ID and no AID href', () => {
    const { aid, read, path } = machine()
    const property = read().properties[0]!
    expect(validateAid(readAid(aid))).toEqual([])
    expect(readable(read(), path)).toBe(true)
    expect(deviceSinkProblems(read(), property)).toEqual(['mtconnectReadOnly'])
    expect(addressOf('mtconnect', undefined, property.form)).toBe('LS1speed')
    const td = toThingDescription(read())
    expect(td.properties).toMatchObject({
      SpindleSpeed: { readOnly: true, forms: [{ 'href': 'https://agent.example/OKUMA/current', 'mtconnect:dataItemId': 'LS1speed', 'contentType': 'application/xml' }] },
    })
    const imported = newAidSubmodel('urn:test:copy')
    importThingDescription(imported, td)
    const copy = readAid(imported).interfaces[0]!
    expect(copy.binding).toBe('mtconnect')
    expect(copy.properties[0]!.form!.href).toBeUndefined()
    expect(addressOf(copy.binding, copy.base, copy.properties[0]!.form)).toBe('LS1speed')
    expect(validateAid(readAid(imported))).toEqual([])
  })

  it('retains the declared binding when the interface has no data items yet', () => {
    const { read } = machine()
    const imported = newAidSubmodel('urn:test:copy')
    importThingDescription(imported, toThingDescription({ ...read(), properties: [] }))
    expect(readAid(imported).interfaces[0]!.binding).toBe('mtconnect')
  })

  it('keeps ordinary HTTP properties separate and flags a conflicting form target', () => {
    const { read } = machine()
    const td = toThingDescription(read())
    const imported = newAidSubmodel('urn:test:copy')
    td.base = 'https://other.example'
    td.properties = { ...td.properties as object, mtconnect_other: { type: 'string', forms: [{ href: '/value' }] } }
    importThingDescription(imported, td)
    const model = readAid(imported)
    expect(model.interfaces.map(item => item.binding)).toEqual(['mtconnect', 'http'])
    expect(validateAid(model).map(entry => entry.code)).toContain('mtconnectAddress')
  })

  it('previews malformed forms without throwing', () => {
    const imported = newAidSubmodel('urn:test:copy')
    importThingDescription(imported, { properties: { Speed: { forms: ['/sensor'] } } })
    expect(validateAid(readAid(imported)).map(entry => entry.code)).toContain('hrefMissing')
  })

  it.each(['GET', 'POST'])('checks the imported HTTP method %s and exports the XML media type', method => {
    const imported = newAidSubmodel('urn:test:copy')
    const form = {
      'href': 'https://agent/current',
      'mtconnect:dataItemId': 'speed',
      'htv:methodName': method,
      'contentType': 'application/json',
    }
    importThingDescription(imported, { base: 'https://agent', properties: { Speed: { type: 'number', forms: [form] } } })
    const item = readAid(imported).interfaces[0]!
    expect(item.binding).toBe('mtconnect')
    expect(readable(item, item.properties[0]!.path)).toBe(method === 'GET')
    expect(toThingDescription(item).properties).toMatchObject({
      Speed: { readOnly: true, forms: [{ 'contentType': 'application/xml', 'htv:methodName': method }] },
    })
  })

  it('uses the same current path as DataLink and keeps incomplete items on MTConnect', () => {
    const { aid, item, read } = machine()
    setInterfaceField(aid, item, 'base', 'https://agent/Line//Machine%201/')
    addProperty(aid, item, 'Tool', { type: 'string' })
    const td = toThingDescription(read())
    expect(td.properties).toMatchObject({ Tool: { forms: [{ href: 'https://agent/Line/Machine%201/current' }] } })
    const imported = newAidSubmodel('urn:test:copy')
    importThingDescription(imported, td)
    const model = readAid(imported)
    expect(model.interfaces.map(entry => entry.binding)).toEqual(['mtconnect'])
    expect(model.interfaces[0]!.properties).toHaveLength(2)
    expect(validateAid(model).map(entry => entry.code)).toEqual(['mtconnectAddress'])
  })

  it('maps security overrides and skips unsupported headers and unknown logins', () => {
    const imported = newAidSubmodel('urn:test:copy')
    const form = { 'href': 'https://agent/current', 'mtconnect:dataItemId': 'speed' }
    const result = importThingDescription(imported, {
      base: 'https://agent',
      securityDefinitions: { public: { scheme: 'nosec' }, operator: { scheme: 'basic' } },
      security: ['public'],
      properties: {
        Speed: { type: 'number', forms: [{ ...form, security: 'operator' }] },
        Tool: { type: 'string', forms: [{ ...form, security: ['missing'] }] },
        Status: { type: 'string', forms: [{ ...form, 'htv:headers': [{ name: 'X-Plant' }] }] },
      },
    })
    expect(result.notes.map(note => note.code)).toEqual(['mtconnectSecurity', 'mtconnectHeaders'])
    const item = readAid(imported).interfaces[0]!
    expect(item.security).toEqual(['nosec_sc'])
    expect(item.properties).toHaveLength(1)
    expect(item.properties[0]!.form!.security).toEqual(['basic_sc'])
    expect(readable(item, item.properties[0]!.path)).toBe(true)
    expect(toThingDescription(item).properties).toMatchObject({ Speed: { forms: [{ security: ['basic_sc'] }] } })
  })

  it.each([
    ['https://agent', '/current', true],
    ['https://MILL:443/Lathe', 'https://MILL:443/Lathe/current', true],
    ['https://agent', 'http://[', false],
    ['https://agent', '/other/current', false],
  ] as const)('compares the resolved form target %s and %s', (base, href, valid) => {
    const imported = newAidSubmodel('urn:test:copy')
    const form = { href, 'mtconnect:dataItemId': 'speed', 'op': 'readproperty' }
    importThingDescription(imported, { base, properties: { Speed: { type: 'number', forms: [form] } } })
    const item = readAid(imported).interfaces[0]!
    expect(readable(item, item.properties[0]!.path)).toBe(valid)
  })

  it('skips write-only properties and forms without a read operation', () => {
    const imported = newAidSubmodel('urn:test:copy')
    const form = { 'href': '/current', 'mtconnect:dataItemId': 'speed' }
    const result = importThingDescription(imported, {
      base: 'https://agent',
      properties: {
        Speed: { type: 'number', forms: [{ ...form, op: ['readproperty'] }] },
        Command: { type: 'number', writeOnly: true, forms: [form] },
        Setpoint: { type: 'number', forms: [{ ...form, op: 'writeproperty' }] },
        Output: { type: 'number', forms: [{ ...form, op: ['writeproperty'] }] },
      },
    })
    expect(result.notes.map(note => note.code)).toEqual(Array.from({ length: 3 }, () => 'mtconnectOperation'))
    expect(readAid(imported).interfaces[0]!.properties.map(entry => entry.idShort)).toEqual(['Speed'])
  })

  it('allows different names for public access on the endpoint and form', () => {
    const imported = newAidSubmodel('urn:test:copy')
    const form = { 'href': '/current', 'mtconnect:dataItemId': 'S1', 'security': 'guest' }
    const result = importThingDescription(imported, {
      base: 'https://agent',
      securityDefinitions: { public: { scheme: 'nosec' }, guest: { scheme: 'nosec' } },
      security: 'public',
      properties: { Speed: { type: 'number', forms: [form] } },
    })
    expect(result.notes).toEqual([])
    const item = readAid(imported).interfaces[0]!
    expect(item.properties[0]!.form!.security).toEqual(['nosec_sc'])
    expect(readable(item, item.properties[0]!.path)).toBe(true)
  })

  it('keeps the endpoint login when a second Basic scheme cannot be represented', () => {
    const imported = newAidSubmodel('urn:test:copy')
    const form = { 'href': '/current', 'mtconnect:dataItemId': 'speed' }
    const result = importThingDescription(imported, {
      base: 'https://agent',
      securityDefinitions: { supervisor: { scheme: 'basic' }, operator: { scheme: 'basic' } },
      security: 'operator',
      properties: {
        Speed: { type: 'number', forms: [form] },
        Tool: { type: 'string', forms: [{ ...form, security: 'supervisor' }] },
      },
    })
    expect(result.notes).toContainEqual({ code: 'mtconnectSecurity', params: { name: 'Tool' } })
    const item = readAid(imported).interfaces[0]!
    expect(item.security).toEqual(['basic_sc'])
    expect(item.properties.map(entry => entry.idShort)).toEqual(['Speed'])
  })

  it.each([true, false])('prefers the form login over an unused Basic scheme (unused first %s)', unusedFirst => {
    const imported = newAidSubmodel('urn:test:copy')
    const basic = { scheme: 'basic' }
    const logins = unusedFirst ? { unused: basic, operator: basic } : { operator: basic, unused: basic }
    const form = { 'href': '/current', 'mtconnect:dataItemId': 'speed', 'security': 'operator' }
    const result = importThingDescription(imported, {
      base: 'https://agent',
      securityDefinitions: { public: { scheme: 'nosec' }, ...logins },
      security: 'public',
      properties: {
        Speed: { type: 'number', forms: [{ ...form, security: 'unused', op: 'writeproperty' }, form] },
      },
    })
    expect(result.notes).toEqual([])
    const item = readAid(imported).interfaces[0]!
    expect(item.properties[0]!.form!.security).toEqual(['basic_sc'])
    expect(readable(item, item.properties[0]!.path)).toBe(true)
  })

  it.each([true, false])('prioritizes readable properties over invalid forms (POST first %s)', postFirst => {
    const imported = newAidSubmodel('urn:test:copy')
    const form = { 'href': '/current', 'mtconnect:dataItemId': 'speed' }
    const Speed = { type: 'number', forms: [{ ...form, security: 'operator' }] }
    const Command = { type: 'number', forms: [{ ...form, 'security': 'maintenance', 'htv:methodName': 'POST' }] }
    importThingDescription(imported, {
      base: 'https://agent',
      securityDefinitions: { public: { scheme: 'nosec' }, maintenance: { scheme: 'basic' }, operator: { scheme: 'basic' } },
      security: 'public',
      properties: postFirst ? { Command, Speed } : { Speed, Command },
    })
    const item = readAid(imported).interfaces[0]!
    expect(item.properties.map(entry => entry.idShort)).toEqual(['Speed'])
    expect(readable(item, item.properties[0]!.path)).toBe(true)
  })

  it('chooses a supported read form in either order', () => {
    const imported = newAidSubmodel('urn:test:copy')
    const read = { 'href': '/current', 'mtconnect:dataItemId': 'S1', 'op': 'readproperty' }
    const headers = { ...read, 'htv:headers': [{ name: 'X-Plant' }] }
    const write = { ...read, op: 'writeproperty' }
    const result = importThingDescription(imported, {
      base: 'https://agent',
      properties: {
        First: { type: 'number', forms: [read, headers] },
        Last: { type: 'number', forms: [headers, read] },
        AfterWrite: { type: 'number', forms: [write, read] },
        AfterPost: { type: 'number', forms: [{ ...read, 'htv:methodName': 'POST' }, read] },
      },
    })
    expect(result.notes).toEqual([])
    const item = readAid(imported).interfaces[0]!
    expect(item.properties).toHaveLength(4)
    expect(item.properties.every(property => readable(item, property.path))).toBe(true)
  })

  it('checks the base, binding, type, login and ID before reading', () => {
    const { aid, item, path, read } = machine()
    expect(readable({ ...read(), aidVersion: '1.1' }, path)).toBe(false)
    expect(readable({ ...read(), securitySchemes: [] }, path)).toBe(false)
    expect(readable({ ...read(), properties: [{ ...read().properties[0]!, type: 'object' }] }, path)).toBe(false)
    for (const base of ['mqtt://agent', 'http://user@agent', 'http://agent:0', 'http://agent/#x', 'https://agent/?path=x', 'https://agent/OKUMA%1']) {
      setInterfaceField(aid, item, 'base', base)
      expect(readable(read(), path)).toBe(false)
    }
    setInterfaceField(aid, item, 'base', 'http://[::1]:5000/Lathe%201')
    expect(readable(read(), path)).toBe(true)
    setFormFields(aid, path, { terms: { mtconnect_dataItemId: undefined } })
    expect(readable(read(), path)).toBe(false)
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('mtconnectAddress')
  })
})
