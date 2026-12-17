// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { flatProperties, readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setFormFields } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { elementAt } from '../../apps/asset-interfaces/ui/src/model/references'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, iolinkProblem, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

// IO-Link through the REST API of the IO-Link master, as DataLink resolves
// it: the cases of DataLink's TestResolveIOLink and TestIOLinkField
// (internal/aid/iolink_test.go), so that the app offers Read once and
// targets exactly where DataLink reads and writes.

const property = (idShort: string, value: string) => ({ modelType: 'Property', idShort, valueType: 'xs:string', value })
const collection = (idShort: string | undefined, value: JsonObject[]) => ({ modelType: 'SubmodelElementCollection', ...(idShort ? { idShort } : {}), value })

/** An AID with one IO-Link interface and its property `p`, with the form's terms and further elements of the form. */
function aidWith (base: string, href: string, terms: Record<string, string>, type: string, more: JsonObject[] = []) {
  const aid = newAidSubmodel('urn:test:aid')
  const itf = addInterface(aid, 'iolink', 'Master', base)
  const path = addProperty(aid, itf, 'p', { type }, { href, terms })
  const form = elementAt(aid, `${path}.forms`)!
  ;(form.value as JsonObject[]).push(...more)
  return { aid, path }
}

/** What DataLink makes of the property: `ok`, the finding code, or `access` for a read the method or access rights refuse. */
function outcome (base: string, href: string, terms: Record<string, string>, write = false, type = terms.iolv_type === 'StringT' ? 'string' : 'integer', more: JsonObject[] = []): string {
  const { aid, path } = aidWith(base, href, terms, type, more)
  const item = readAid(aid).interfaces[0]!
  const found = item.properties[0]!
  if (write) {
    return deviceSinkProblems(item, found).join(' ') || 'ok'
  }
  return readable(item, path) ? 'ok' : (iolinkProblem(item, found) ?? 'access')
}

describe('IO-Link through DataLink', () => {
  it('reads and writes devices and parameters of the base\'s master, with the method and access rights DataLink takes', () => {
    const m = 'iolink.http://m'
    const cases: Array<[string, string, string, Record<string, string>, boolean, string]> = [
      ['device', 'iolink.http://192.168.0.55', '/iolink/v1/devices/Motor_1', { iolv_type: 'UInteger16' }, false, 'ok'],
      ['device write', 'iolink.https://m:8443/', '/iolink/v1/devices/master1port2', { iolv_type: 'uint8', iolv_accessRights: 'W', iolv_method: 'POST' }, true, 'ok'],
      ['process data path', m, '/iolink/v1/devices/d/processdata/getdata/value', { iolv_type: 'int16' }, false, 'ok'],
      ['parameter', m, 'iolink/v1/devices/d/parameters/16/value', { iolv_type: 'StringT', iolv_accessRights: 'RW' }, false, 'ok'],
      ['subindex write', m, '/iolink/v2/devices/d/parameters/60/subindices/2', { iolv_type: 'uint16', iolv_accessRights: 'rw' }, true, 'ok'],
      ['absolute href', m, 'iolink.http://m/iolink/v1/devices/d', { iolv_type: 'uint8' }, false, 'ok'],
      // base is optional in AID 1.2: an absolute href names the master.
      ['no base', '', 'iolink.http://m/iolink/v1/devices/d', { iolv_type: 'uint8' }, false, 'ok'],
      ['no base write', '', 'iolink.https://m/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_accessRights: 'W' }, true, 'ok'],
      ['no base, relative href', '', '/iolink/v1/devices/d', { iolv_type: 'uint8' }, false, 'iolinkBase'],
      ['no base, other scheme', '', 'http://m/iolink/v1/devices/d', { iolv_type: 'uint8' }, false, 'iolinkBase'],
      ['other master', m, 'iolink.http://other/iolink/v1/devices/d', { iolv_type: 'uint8' }, false, 'iolinkHref'],
      ['other scheme', m, 'http://m/iolink/v1/devices/d', { iolv_type: 'uint8' }, false, 'iolinkHref'],
      ['query', m, '/iolink/v1/devices/d?format=iodd', { iolv_type: 'uint8' }, false, 'iolinkHref'],
      ['profinet', 'iolink.profinet://m', '2/98/?api=19969', { iolv_type: 'uint8' }, false, 'iolinkBase'],
      ['no device', m, '/iolink/v1/masters/1', { iolv_type: 'uint8' }, false, 'iolinkHref'],
      ['no href', m, '', { iolv_type: 'uint8' }, false, 'iolinkHref'],
      ['read with POST', m, '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_method: 'POST' }, false, 'access'],
      ['IODD read only', m, '/iolink/v1/devices/d/parameters/16', { iolv_type: 'uint8', iolv_accessRights: 'ro' }, false, 'ok'],
      ['IODD write only', m, '/iolink/v1/devices/d/parameters/2', { iolv_type: 'uint8', iolv_accessRights: 'wo' }, true, 'ok'],
      ['IODD read only write', m, '/iolink/v1/devices/d/parameters/16', { iolv_type: 'uint8', iolv_accessRights: 'ro' }, true, 'deviceSinkForm'],
      ['write read only', m, '/iolink/v1/devices/d', { iolv_type: 'uint8' }, true, 'deviceSinkForm'],
      ['write with GET', m, '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_accessRights: 'RW', iolv_method: 'GET' }, true, 'deviceSinkForm'],
      ['read write only', m, '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_accessRights: 'W' }, false, 'access'],
      ['no type', m, '/iolink/v1/devices/d', {}, false, 'iolinkType'],
      ['unknown type', m, '/iolink/v1/devices/d', { iolv_type: 'Float64' }, false, 'iolinkType'],
      ['inherited name', m, '/iolink/v1/devices/d', { iolv_type: 'Constructor' }, false, 'iolinkType'],
      ['prototype', m, '/iolink/v1/devices/d', { iolv_type: '__proto__' }, false, 'iolinkType'],
      ['complex', m, '/iolink/v1/devices/d', { iolv_type: 'complex' }, false, 'iolinkComplex'],
      ['length of type', m, '/iolink/v1/devices/d', { iolv_type: 'float32', iolv_byteLength: '2' }, false, 'iolinkLayout'],
      ['float bits', m, '/iolink/v1/devices/d', { iolv_type: 'float32', iolv_bitLength: '3' }, false, 'iolinkLayout'],
      ['bit offset alone', m, '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_bitOffset: '3' }, false, 'iolinkLayout'],
      ['bits beyond the type', m, '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_bitOffset: '6', iolv_bitLength: '4' }, false, 'iolinkLayout'],
      ['bits beyond the length', m, '/iolink/v1/devices/d', { iolv_type: 'UIntegerT', iolv_byteLength: '1', iolv_bitLength: '12' }, false, 'iolinkLayout'],
      ['boolean beyond the length', m, '/iolink/v1/devices/d', { iolv_type: 'BooleanT', iolv_byteLength: '1', iolv_bitOffset: '9' }, false, 'iolinkLayout'],
      ['over 64 bits', m, '/iolink/v1/devices/d', { iolv_type: 'UIntegerT', iolv_bitLength: '72' }, false, 'iolinkLayout'],
      ['boolean for integer', m, '/iolink/v1/devices/d', { iolv_type: 'BooleanT' }, false, 'iolinkPropertyType'],
      ['open integer', m, '/iolink/v1/devices/d', { iolv_type: 'UIntegerT' }, false, 'iolinkLayout'],
      ['negative offset', m, '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_byteOffset: '-1' }, false, 'iolinkLayout'],
      ['write part', m, '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_accessRights: 'RW', iolv_byteOffset: '1' }, true, 'deviceSinkIolinkPart'],
      ['write first bit', m, '/iolink/v1/devices/d', { iolv_type: 'BooleanT', iolv_accessRights: 'W', iolv_bitOffset: '0' }, true, 'deviceSinkIolinkPart'],
      ['write bits', m, '/iolink/v1/devices/d', { iolv_type: 'UIntegerT', iolv_accessRights: 'W', iolv_bitLength: '12' }, true, 'deviceSinkIolinkPart'],
      ['write 16 bits', m, '/iolink/v1/devices/d', { iolv_type: 'UIntegerT', iolv_accessRights: 'W', iolv_bitOffset: '0', iolv_bitLength: '16' }, true, 'deviceSinkIolinkPart'],
      ['write whole bytes', m, '/iolink/v1/devices/d', { iolv_type: 'UIntegerT', iolv_accessRights: 'W', iolv_byteLength: '2' }, true, 'ok'],
      ['byte offset of open length', m, '/iolink/v1/devices/d', { iolv_type: 'BooleanT', iolv_byteOffset: '1', iolv_bitOffset: '3' }, false, 'iolinkLayout'],
    ]
    for (const [name, base, href, terms, write, want] of cases) {
      expect(outcome(base, href, terms, write), name).toBe(want)
    }
  })

  it('decodes booleans, bits and enumerated values as DataLink does', () => {
    const m = 'iolink.http://m'
    const device = '/iolink/v1/devices/d'
    const entry = (encoded: string, decoded: string) => collection(undefined, [property('iolv_encodedPayload', encoded), property('iolv_decodedPayload', decoded)])
    const values = (...entries: JsonObject[]) => [collection('iolv_enumeratedValues', entries)]
    // Hexadecimal, and 010 is ten, not octal; an enumerated value decodes to text.
    const states = values(entry('0', 'Stopped'), entry('0x1', 'Running'), entry('010', 'Fault'))
    expect(outcome(m, device, { iolv_type: 'UIntegerT', iolv_bitOffset: '4', iolv_bitLength: '2' }, false, 'string', states)).toBe('ok')
    expect(outcome(m, device, { iolv_type: 'UIntegerT', iolv_bitOffset: '4', iolv_bitLength: '2' }, false, 'integer', states)).toBe('iolinkPropertyType')
    expect(outcome(m, device, { iolv_type: 'float32' }, false, 'string', states)).toBe('iolinkEnum')
    expect(outcome(m, device, { iolv_type: 'uint8' }, false, 'string', values(entry('0', 'Off'), entry('2', 'Off')))).toBe('iolinkEnum')
    expect(outcome(m, device, { iolv_type: 'uint8' }, false, 'string', values(entry('1', 'On'), entry('1', 'Off')))).toBe('iolinkEnum')
    expect(outcome(m, device, { iolv_type: 'uint8' }, false, 'string', values(entry('one', 'On')))).toBe('iolinkEnum')
    // Go's integer literals: _ between digits, 0 for octal after the decimal try.
    expect(outcome(m, device, { iolv_type: 'uint16' }, false, 'string', values(entry('1_000', 'A'), entry('0x_1F', 'B'), entry('0b1_0', 'C'), entry('0_10', 'D')))).toBe('ok')
    expect(outcome(m, device, { iolv_type: 'uint16' }, false, 'string', values(entry('0_10', 'A'), entry('8', 'B')))).toBe('iolinkEnum')
    for (const text of ['1__0', '_1', '1_', '0x', '0b2', '9223372036854775808']) {
      expect(outcome(m, device, { iolv_type: 'uint16' }, false, 'string', values(entry(text, 'A'))), text).toBe('iolinkEnum')
    }
    expect(outcome(m, device, { iolv_type: 'uint8' }, false, 'string', values(entry('1', '')))).toBe('iolinkEnum')
    // A boolean bit is one bit, also at offset 0.
    for (const offset of ['0', '7']) {
      expect(outcome(m, device, { iolv_type: 'BooleanT', iolv_bitOffset: offset }, false, 'boolean'), offset).toBe('ok')
    }
    expect(outcome(m, device, { iolv_type: 'uint8', iolv_bitOffset: '0' })).toBe('iolinkLayout')
    expect(outcome(m, device, { iolv_type: 'BooleanT', iolv_byteLength: '9' }, false, 'boolean')).toBe('iolinkLayout')
    expect(outcome(m, device, { iolv_type: 'BooleanT', iolv_byteLength: '32', iolv_bitOffset: '200' }, false, 'boolean')).toBe('ok')
    // No type takes any datapoint; a condition is not supported yet.
    expect(outcome(m, device, { iolv_type: 'BooleanT' }, false, '')).toBe('ok')
    const condition = { modelType: 'ReferenceElement', idShort: 'iolv_referenceToCondition', value: { type: 'ModelReference', keys: [{ type: 'Submodel', value: 'urn:x' }] } }
    expect(outcome(m, device, { iolv_type: 'uint8' }, false, 'integer', [condition])).toBe('iolinkCondition')
  })

  // The AID 1.2.1 example (CC BY 4.0, admin-shell-io/submodel-templates)
  // reads a motor's three voltages through iolv_payloadMapping; its
  // references name the PROFINET interface, so they are compared from the
  // top-level property on.
  const example = (JSON.parse(readFileSync(new URL('fixtures/asset-interfaces/aid-1.2.1-example.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] })
    .submodels
    .find(item => item.idShort === 'AssetInterfacesDescription')!

  it('reads nested properties through the entry of iolv_payloadMapping that refers to them', () => {
    const aid = structuredClone(example)
    const rest = 'InterfaceIOLINK_OVER_REST.InteractionMetadata.properties.MotorVoltage'
    const item = () => readAid(aid).interfaces.find(entry => entry.idShort === 'InterfaceIOLINK_OVER_REST')!
    const voltages = flatProperties(item().properties).map(entry => entry.path).filter(path => path !== rest)
    expect(voltages).toHaveLength(3)
    // The example's type float is no JSON schema type; DataLink takes number.
    expect(voltages.map(path => readable(item(), path))).toEqual([false, false, false])
    for (const path of voltages) {
      (elementAt(aid, `${path}.type`)!).value = 'number'
    }
    expect(voltages.map(path => readable(item(), path))).toEqual([true, true, true])
    // The complex property itself is read through its nested ones, and a nested property is no target.
    expect(readable(item(), rest)).toBe(false)
    expect(iolinkProblem(item(), item().properties[0]!)).toBe('iolinkComplex')
    expect(deviceSinkProblems(item(), item().properties[0]!.properties[0]!)).toEqual(['deviceSinkNested'])
    // The property panel applies the terms that have a value, so the payload mapping stays.
    const form = item().properties[0]!.form!
    setFormFields(aid, rest, { terms: Object.fromEntries(form.terms.filter(term => term.value !== undefined).map(term => [term.idShort, term.value])) })
    expect(voltages.map(path => readable(item(), path))).toEqual([true, true, true])
    addProperty(aid, rest, 'Voltage_N', { type: 'number' })
    expect(readable(item(), `${rest}.properties.Voltage_N`)).toBe(false)
    expect(iolinkProblem(item(), item().properties[0]!.properties[3]!)).toBe('iolinkPayloadMapping')
  })

  it('warns in the description where DataLink cannot read or write', () => {
    const findings = validateAid(readAid(example)).filter(finding => finding.code.startsWith('iolink'))
    expect(findings.map(finding => [finding.code, finding.path.replace(/\.InteractionMetadata\.properties\.MotorVoltage\.properties/, '…'), finding.params?.type ?? ''])).toEqual([
      ['iolinkBase', 'InterfaceIOLINK_OVER_PROFINET.EndpointMetadata.base', ''],
      ['iolinkPropertyType', 'InterfaceIOLINK_OVER_PROFINET….Voltage_L1_N', 'float'],
      ['iolinkPropertyType', 'InterfaceIOLINK_OVER_PROFINET….Voltage_L2_N', 'float'],
      ['iolinkPropertyType', 'InterfaceIOLINK_OVER_PROFINET….Voltage_L3_N', 'float'],
      ['iolinkPropertyType', 'InterfaceIOLINK_OVER_REST….Voltage_L1_N', 'float'],
      ['iolinkPropertyType', 'InterfaceIOLINK_OVER_REST….Voltage_L2_N', 'float'],
      ['iolinkPropertyType', 'InterfaceIOLINK_OVER_REST….Voltage_L3_N', 'float'],
    ])
    expect(findings.every(finding => finding.severity === 'warning')).toBe(true)
    // A property DataLink can use has none.
    const { aid } = aidWith('iolink.http://m', '/iolink/v1/devices/d', { iolv_type: 'uint8' }, 'integer')
    expect(validateAid(readAid(aid)).filter(finding => finding.code.startsWith('iolink'))).toEqual([])
    // A method or access rights that neither read nor write, and a complex property without nested ones.
    const warned = (terms: Record<string, string>) => validateAid(readAid(aidWith('iolink.http://m', '/iolink/v1/devices/d', terms, 'integer').aid)).filter(finding => /iolink/i.test(finding.code)).map(finding => finding.code)
    expect(warned({ iolv_type: 'uint8', iolv_accessRights: 'ReadWrite' })).toEqual(['iolinkAccess'])
    expect(warned({ iolv_type: 'uint8', iolv_method: 'PUT' })).toEqual(['iolinkAccess'])
    expect(warned({ iolv_type: 'uint8', iolv_method: 'POST', iolv_accessRights: 'rw' })).toEqual([])
    expect(warned({ iolv_type: 'complex' })).toEqual(['iolinkComplex'])
    // A write-only datapoint inside a larger payload is neither read nor written.
    expect(warned({ iolv_type: 'uint8', iolv_accessRights: 'W', iolv_byteOffset: '1' })).toEqual(['deviceSinkIolinkPart'])
    expect(warned({ iolv_type: 'uint8', iolv_accessRights: 'RW', iolv_byteOffset: '1' })).toEqual([])
    // A write-only property is a target, which needs a scalar type.
    const untyped = aidWith('iolink.http://m', '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_accessRights: 'W' }, '')
    expect(validateAid(readAid(untyped.aid)).map(finding => finding.code)).toEqual(['deviceSinkType'])
    // A property without a form gets only formMissing.
    const formless = aidWith('iolink.http://m', '/iolink/v1/devices/d', {}, 'object')
    elementAt(formless.aid, formless.path)!.value = (elementAt(formless.aid, formless.path)!.value as JsonObject[]).filter(child => child.idShort !== 'forms')
    expect(validateAid(readAid(formless.aid)).map(finding => finding.code)).toEqual(['formMissing'])
    // Nested properties of a write-only form are neither read nor written.
    const valves = aidWith('iolink.http://m', '/iolink/v1/devices/d', { iolv_type: 'uint8', iolv_accessRights: 'W' }, 'integer')
    addProperty(valves.aid, valves.path, 'valve1', { type: 'boolean' })
    expect(validateAid(readAid(valves.aid)).filter(finding => finding.code.startsWith('iolink')).map(finding => [finding.code, finding.params?.name])).toEqual([
      ['iolinkAccess', 'valve1'],
      ['iolinkPayloadMapping', 'valve1'],
    ])
    // Without a base, a relative href is warned about at the property.
    const relative = aidWith('', '/iolink/v1/devices/d', { iolv_type: 'uint8' }, 'integer')
    expect(validateAid(readAid(relative.aid)).filter(finding => finding.code.startsWith('iolink')).map(finding => finding.code)).toEqual(['iolinkBase'])
  })
})
