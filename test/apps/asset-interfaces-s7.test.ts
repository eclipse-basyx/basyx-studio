// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { addressOf, readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setEndpointTerm, setFormFields, setInterfaceField } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { importThingDescription, toThingDescription } from '../../apps/asset-interfaces/ui/src/model/td'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, s7Address, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

function device () {
  const aid = newAidSubmodel('urn:test:aid')
  const item = addInterface(aid, 's7', 'Heating', 's7://PLC')
  setEndpointTerm(aid, item, 's7_rack', '0')
  setEndpointTerm(aid, item, 's7_slot', '1')
  const path = addProperty(aid, item, 'Relay', { type: 'boolean' }, {
    terms: { s7_area: 'DB', s7_db: '1', s7_bit: '0', s7_offset: '04', s7_type: 'BOOL' },
  })
  return { aid, item, path, read: () => readAid(aid).interfaces[0]! }
}

describe('Siemens S7 extension', () => {
  it('keeps an OPC UA property named s7_temperature on its declared binding', () => {
    const aid = newAidSubmodel('urn:test:opc')
    const item = addInterface(aid, 'opcua', 'PLC', 'opc.tcp://plc')
    addProperty(aid, item, 's7_temperature', { type: 'number' }, { href: '?id=ns=2;s=Temperature' })
    expect(readAid(aid).interfaces[0]!.binding).toBe('opcua')
  })

  it('keeps S7 when the property name looks like an OPC UA term', () => {
    const { aid, item, read } = device()
    addProperty(aid, item, 'uav_temperature', { type: 'number' }, {
      terms: { s7_area: 'M', s7_offset: '0', s7_type: 'REAL' },
    })
    expect(read().binding).toBe('s7')
    expect(validateAid(readAid(aid))).toEqual([])
  })

  it('round-trips an absolute bit address without an href', () => {
    const { aid, path, read } = device()
    const property = read().properties[0]!
    expect(validateAid(readAid(aid))).toEqual([])
    expect(readable(read(), path)).toBe(true)
    expect(deviceSinkProblems(read(), property)).toEqual([])
    expect(addressOf('s7', undefined, property.form)).toBe('DB1 04.0 BOOL')
    const imported = newAidSubmodel('urn:test:import')
    const td = toThingDescription(read())
    expect(td.properties).toMatchObject({ Relay: { forms: [{ href: 's7://PLC' }] } })
    importThingDescription(imported, td)
    const copy = readAid(imported).interfaces[0]!
    expect(copy.binding).toBe('s7')
    expect(s7Address(copy, copy.properties[0]!)).toBe('s7://plc:102/0/1/DB1/4.0')
  })

  it('retains a conflicting TD form target for validation', () => {
    const { read } = device()
    const td = toThingDescription(read())
    td.base = 's7://other'
    const imported = newAidSubmodel('urn:test:import')
    importThingDescription(imported, td)
    const model = readAid(imported)
    expect(model.interfaces[0]!.properties[0]!.form!.href).toBe('s7://PLC')
    expect(validateAid(model).map(entry => entry.code)).toContain('s7Address')
  })

  it.each([
    ['STRING', 'string', 256],
    ['LREAL', 'number', 8],
    ['DINT', 'integer', 4],
    ['WORD', 'integer', 2],
    ['BYTE', 'integer', 1],
  ] as const)('checks the last byte of %s including any length header', (type, propertyType, size) => {
    const { aid, item, read } = device()
    const offset = 2 ** 21 - size
    const path = addProperty(aid, item, 'Last', { type: propertyType }, {
      terms: { s7_area: 'M', s7_type: type, s7_offset: String(offset), s7_length: type === 'STRING' ? '254' : undefined },
    })
    expect(s7Address(read(), read().properties[1]!)).toBe(`s7://plc:102/0/1/M/${offset}`)
    setFormFields(aid, path, { terms: { s7_offset: String(offset + 1) } })
    expect(s7Address(read(), read().properties[1]!)).toBeUndefined()
  })

  it('rejects invalid endpoints and incompatible terms for reads and writes', () => {
    const { aid, item, path, read } = device()
    const rejected = () => {
      expect(readable(read(), path)).toBe(false)
      expect(deviceSinkProblems(read(), read().properties[0]!)).toContain('s7Address')
      expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('s7Address')
    }
    setInterfaceField(aid, item, 'base', 's7://user@plc')
    rejected()
    setInterfaceField(aid, item, 'base', 's7://[::1]:1102')
    setEndpointTerm(aid, item, 's7_slot', '32')
    rejected()
    setEndpointTerm(aid, item, 's7_slot', '0')
    expect(readable(read(), path)).toBe(true)
    setFormFields(aid, path, { terms: { s7_bit: '8' } })
    rejected()
    setFormFields(aid, path, { terms: { s7_bit: undefined, s7_type: 'REAL' } })
    rejected()
  })
})
