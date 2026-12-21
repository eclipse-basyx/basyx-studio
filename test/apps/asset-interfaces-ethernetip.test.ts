// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { addressOf, readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setEndpointTerm, setFormFields, setInterfaceField } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { importThingDescription, toThingDescription } from '../../apps/asset-interfaces/ui/src/model/td'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, enipAddress, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

function device () {
  const aid = newAidSubmodel('urn:test:aid')
  const item = addInterface(aid, 'ethernetip', 'Line', 'enip://PLC')
  const path = addProperty(aid, item, 'Speed', { type: 'number' }, {
    terms: { enip_tag: 'Program:Main.Line[2,0].Speed', enip_type: 'REAL' },
  })
  return { aid, item, path, read: () => readAid(aid).interfaces[0]! }
}

describe('EtherNet/IP extension', () => {
  it('preserves direct and routed addresses across Thing Description export and import', () => {
    const { aid, item, path, read } = device()
    expect(enipAddress(read(), read().properties[0]!)).toBe('enip://plc:44818/direct/tag/program:main.line[2,0].speed')
    setEndpointTerm(aid, item, 'enip_slot', '0')
    addProperty(aid, item, 'Counter', { type: 'integer' }, {
      terms: { enip_class: '100', enip_instance: '01', enip_attribute: '5', enip_type: 'DINT' },
    })
    expect(validateAid(readAid(aid))).toEqual([])
    expect(readable(read(), path)).toBe(true)
    const counter = read().properties[1]!
    expect(deviceSinkProblems(read(), counter)).toEqual([])
    expect(addressOf('ethernetip', undefined, counter.form)).toBe('100/01/5 DINT')
    const imported = newAidSubmodel('urn:test:import')
    importThingDescription(imported, toThingDescription(read()))
    const copy = readAid(imported).interfaces[0]!
    expect(copy.binding).toBe('ethernetip')
    expect(enipAddress(copy, copy.properties[0]!)).toBe('enip://plc:44818/1/0/tag/program:main.line[2,0].speed')
    expect(enipAddress(copy, copy.properties[1]!)).toBe('enip://plc:44818/1/0/attribute/100/1/5')
  })

  it('keeps form security overrides and skips unsupported security and one-way operations', () => {
    const aid = newAidSubmodel('urn:test:import')
    const form = { 'href': 'enip://plc', 'enip:tag': 'A', 'enip:type': 'REAL', 'security': 'public' }
    const { notes } = importThingDescription(aid, {
      base: 'enip://plc',
      securityDefinitions: { public: { scheme: 'nosec' }, operator: { scheme: 'basic' } },
      security: ['operator'],
      properties: {
        Speed: { type: 'number', forms: [{ ...form, op: ['readproperty', 'writeproperty'] }] },
        Missing: { type: 'number', forms: [{ ...form, security: 'missing' }] },
        Protected: { type: 'number', forms: [{ ...form, security: ['operator'] }] },
        Read: { type: 'number', readOnly: true, forms: [form] },
        Write: { type: 'number', writeOnly: true, forms: [form] },
        ReadOp: { type: 'number', forms: [{ ...form, op: 'readproperty' }] },
        WriteOp: { type: 'number', forms: [{ ...form, op: ['writeproperty'] }] },
      },
    })
    expect(notes.map(note => note.code)).toEqual(['enipSecurity', 'enipSecurity', 'enipOperation', 'enipOperation', 'enipOperation', 'enipOperation'])
    const item = readAid(aid).interfaces[0]!
    expect(item.properties).toHaveLength(1)
    expect(item.security).toEqual(['basic_sc'])
    expect(item.properties[0]!.form!.security).toEqual(['nosec_sc'])
    const copy = newAidSubmodel('urn:test:copy')
    expect(importThingDescription(copy, toThingDescription(item)).notes).toEqual([])
    const restored = readAid(copy).interfaces[0]!
    expect(restored.security).toEqual(['basic_sc'])
    expect(enipAddress(restored, restored.properties[0]!)).toBe('enip://plc:44818/direct/tag/a')
  })

  it('rejects invalid addresses for sources and sinks', () => {
    const { aid, item, path, read } = device()
    const rejected = () => {
      expect(readable(read(), path)).toBe(false)
      expect(deviceSinkProblems(read(), read().properties[0]!)).toContain('enipAddress')
      expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('enipAddress')
    }
    setInterfaceField(aid, item, 'base', 'enip://user@plc')
    rejected()
    setInterfaceField(aid, item, 'base', 'enip://[::1]:44847')
    setEndpointTerm(aid, item, 'enip_slot', '256')
    rejected()
    setEndpointTerm(aid, item, 'enip_slot', '255')
    expect(readable(read(), path)).toBe(true)
    for (const tag of ['Flags.1', 'A[01]', 'A[4294967296]', 'A[0,1,2,3]', 'A..B']) {
      setFormFields(aid, path, { terms: { enip_tag: tag } })
      rejected()
    }
    setFormFields(aid, path, { terms: { enip_tag: 'A', enip_class: '1', enip_instance: '0', enip_attribute: '1' } })
    rejected()
    setFormFields(aid, path, { terms: { enip_tag: undefined } })
    expect(readable(read(), path)).toBe(true)
    setFormFields(aid, path, { terms: { enip_attribute: '65536' } })
    rejected()
    setFormFields(aid, path, { terms: { enip_attribute: '1', enip_type: 'BOOL' } })
    rejected()
  })
})
