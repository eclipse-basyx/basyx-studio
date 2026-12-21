// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { describeEndpoint } from '../../apps/asset-interfaces/ui/src/editor/presentation'
import { readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, duplicateProperty, removeElement, renameProperty, setCanSignal, setFormFields, setPropertyFields } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { canAddress, canDisplayAddress, canLabels, canTerms } from '../../apps/asset-interfaces/ui/src/model/can'
import { elementAt, referenceOf, referenceTo } from '../../apps/asset-interfaces/ui/src/model/references'
import { resolveReferences } from '../../apps/asset-interfaces/ui/src/model/resolve'
import { importThingDescription, InvalidCanSignalError, toThingDescription } from '../../apps/asset-interfaces/ui/src/model/td'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

function device () {
  const aid = newAidSubmodel('urn:test:aid')
  const item = addInterface(aid, 'can', 'Line')
  const path = addProperty(aid, item, 'Frame', { type: 'object' }, { href: 'can://0x123' })
  const speed = addProperty(aid, path, 'Speed', { type: 'integer' })
  setCanSignal(aid, speed, { canv_offset: '1', canv_length: '2', canv_valueOffset: '-50' })
  return { aid, item, path, speed, read: () => readAid(aid).interfaces[0]! }
}

describe('CAN', () => {
  it('distinguishes same-named signals after the picker closes', async () => {
    const { aid, item, speed } = device()
    const other = addProperty(aid, item, 'Motor', { type: 'object' }, { href: 'can://0x456' })
    const second = addProperty(aid, other, 'Speed', { type: 'integer' })
    setCanSignal(aid, second, { canv_offset: '1', canv_length: '2' })
    const resolved = await resolveReferences([referenceTo(aid, speed), referenceTo(aid, second)], async () => aid)
    const labels = [...resolved.values()].map(entry => describeEndpoint(() => 'Line · CAN', entry))
    expect(labels).toMatchObject([
      { title: 'Frame.Speed', subtitle: 'can://0x123 [1+2] · Line · CAN' },
      { title: 'Motor.Speed', subtitle: 'can://0x456 [1+2] · Line · CAN' },
    ])
  })

  it('resolves two signal references and maintains them through edits', () => {
    const { aid, path, read, speed } = device()
    const mode = addProperty(aid, path, 'Mode', { type: 'string' })
    const labels = [{ code: '0', label: 'Off' }, { code: '1', label: 'On' }]
    setCanSignal(aid, mode, { canv_offset: '0', canv_length: '1' }, labels)
    expect(validateAid(readAid(aid))).toEqual([])
    expect(readable(read(), speed)).toBe(true)
    expect(readable(read(), path)).toBe(false)
    const [a, b] = read().properties[0]!.properties
    expect(canLabels(canTerms(read(), b!))).toEqual(labels)
    expect(canAddress(read(), a!)).toEqual(canAddress(read(), b!))
    expect(deviceSinkProblems(read(), b!)).toEqual([])
    const imported = newAidSubmodel('urn:test:copy')
    importThingDescription(imported, toThingDescription(read()))
    const item = readAid(imported).interfaces[0]!
    expect(canLabels(canTerms(item, item.properties[0]!.properties[1]!))).toEqual(labels)
    expect(validateAid(readAid(imported))).toEqual([])
    const copy = duplicateProperty(aid, speed)
    const renamed = renameProperty(aid, copy, 'Copy')
    expect(readable(read(), renamed)).toBe(true)
    removeElement(aid, speed)
    duplicateProperty(aid, path)
    renameProperty(aid, path, 'NewFrame')
    expect(validateAid(readAid(aid))).toEqual([])
  })

  it.each([true, false])('keeps CAN code metadata on title and label edits (nested %s)', nested => {
    const { aid, item, path } = device()
    const mode = addProperty(aid, nested ? path : item, 'Mode', { type: 'string' }, nested ? undefined : { href: 'can://0x456' })
    const terms = { canv_offset: '0', canv_length: '1' }
    const labels = [{ code: '0', label: 'Off' }, { code: '1', label: 'On' }]
    setCanSignal(aid, mode, terms, labels)
    const list = (nested ? path + '.forms.canv_payloadMapping[1]' : mode + '.forms') + '.canv_enumeratedValues'
    const row = elementAt(aid, list + '[1]')!
    row.description = [{ language: 'en', text: 'Motor running' }]
    const field = elementAt(aid, list + '[1].canv_decodedPayload')!
    field.displayName = [{ language: 'de', text: 'Zustand' }]
    const before = structuredClone(row)
    setPropertyFields(aid, mode, { title: 'Motor state' })
    setCanSignal(aid, mode, terms, labels)
    expect(elementAt(aid, list + '[1]')).toEqual(before)
    elementAt(aid, list + '[1].canv_encodedPayload')!.valueType = 'xs:string'
    field.valueType = 'xs:integer'
    field.value = '1'
    setCanSignal(aid, mode, terms, [{ code: '1', label: 'Running' }])
    expect(elementAt(aid, list + '[0]')?.description).toEqual(before.description)
    expect(elementAt(aid, list + '[0].canv_encodedPayload')).toMatchObject({ value: '1', valueType: 'xs:integer' })
    expect(elementAt(aid, list + '[0].canv_decodedPayload')).toMatchObject({ value: 'Running', valueType: 'xs:string', displayName: [{ language: 'de', text: 'Zustand' }] })
  })

  it('updates the stored type of an imported integer offset when switching to a fractional offset', () => {
    const { aid, path, speed } = device()
    const offset = path + '.forms.canv_payloadMapping[0].canv_valueOffset'
    const field = elementAt(aid, offset)!
    field.valueType = 'xs:integer'
    field.displayName = [{ language: 'en', text: 'Correction' }]
    setPropertyFields(aid, speed, { type: 'number' })
    setCanSignal(aid, speed, { canv_offset: '1', canv_length: '2', canv_valueOffset: '0.5' })
    expect(elementAt(aid, offset)).toMatchObject({ valueType: 'xs:double', value: '0.5', displayName: [{ language: 'en', text: 'Correction' }] })
    expect(validateAid(readAid(aid))).toEqual([])
  })

  it('resolves a shell before the submodel in a signal reference', () => {
    const { aid, path, read, speed } = device()
    const ref = elementAt(aid, `${path}.forms.canv_payloadMapping[0].canv_referenceToProperty`)!
    const original = referenceOf(ref.value)!
    const referredSemanticId = elementAt(aid, speed)!.semanticId
    expect(referredSemanticId).toBeDefined()
    ref.value = { ...original, referredSemanticId, keys: [{ type: 'AssetAdministrationShell', value: 'urn:test:shell' }, ...original.keys] }
    expect(readable(read(), speed)).toBe(true)
    const imported = newAidSubmodel('urn:test:copy')
    importThingDescription(imported, toThingDescription(read()))
    expect(readable(readAid(imported).interfaces[0]!, speed)).toBe(true)
    const unchanged = ref.value
    renameProperty(aid, speed, 'Speed')
    expect(ref.value).toBe(unchanged)
    const renamed = renameProperty(aid, speed, 'Current')
    expect(referenceOf(ref.value)?.keys[0]?.value).toBe('urn:test:shell')
    expect(readable(read(), renamed)).toBe(true)
    const copy = duplicateProperty(aid, renamed)
    const frame = renameProperty(aid, path, 'Motor')
    for (const [index, signal] of [renamed, copy].entries()) {
      const field = elementAt(aid, `${frame}.forms.canv_payloadMapping[${index}].canv_referenceToProperty`)!
      expect(field.value).toMatchObject({ referredSemanticId })
      expect(referenceOf(field.value)?.keys[0]?.value).toBe('urn:test:shell')
      expect(readable(read(), signal.replace(path, frame))).toBe(true)
    }
  })

  it.each(['readOnly', 'writeOnly', 'duplicate', 'missing', 'foreign'])('skips a frame with a %s child mapping', problem => {
    const row = { 'canv:referenceToProperty': problem === 'foreign' ? 'Other' : 'Speed', 'canv:offset': 0, 'canv:length': 1 }
    const mapping = problem === 'duplicate' ? [row, { ...row, 'canv:offset': 3 }] : (problem === 'missing' ? [] : [row])
    const td = {
      title: 'CAN',
      properties: { Frame: {
        type: 'object',
        properties: { Speed: { type: 'integer', [problem]: true } },
        forms: [{ 'href': 'can://0x123', 'canv:payloadMapping': mapping }],
      } },
    }
    const imported = newAidSubmodel('urn:test:copy')
    const result = importThingDescription(imported, td)
    expect(result.notes.map(note => note.code)).toContain(problem.endsWith('Only') ? 'canOperation' : 'canMapping')
    expect(readAid(imported).interfaces[0]!.properties).toEqual([])
  })

  it('keeps large codes as decimal strings and refuses rounded JSON numbers', () => {
    const code = '9007199254740993'
    for (const encoded of [code, Number(code)]) {
      const td = { properties: { Mode: {
        type: 'string',
        forms: [{
          'href': 'can://0x123', 'canv:offset': 0, 'canv:length': 8,
          'canv:enumeratedValues': [{ 'canv:encodedPayload': encoded, 'canv:decodedPayload': 'Run' }],
        }],
      } } }
      const imported = newAidSubmodel('urn:test:copy')
      const result = importThingDescription(imported, td)
      const item = readAid(imported).interfaces[0]!
      if (typeof encoded === 'number') {
        expect(result.notes.map(note => note.code)).toContain('canMapping')
        expect(item.properties).toEqual([])
      } else {
        expect(canLabels(item.properties[0]!.form?.terms)[0]?.code).toBe(code)
        expect(JSON.stringify(toThingDescription(item))).toContain(code)
      }
    }
  })

  it('recreates a missing form and keeps descendants out of the frame', () => {
    const { aid, path, read, speed } = device()
    removeElement(aid, path + '.forms')
    const terms = { canv_offset: '0', canv_length: '1' }
    setCanSignal(aid, speed, terms)
    expect(readable(read(), speed)).toBe(false)
    setFormFields(aid, path, { href: 'can://0x123' })
    const other = addProperty(aid, path, 'Other', { type: 'object' })
    const sub = addProperty(aid, other, 'Sub', { type: 'integer' })
    setCanSignal(aid, sub, terms)
    removeElement(aid, sub)
    removeElement(aid, other)
    expect(readable(read(), speed)).toBe(true)
  })

  it('blocks export instead of choosing one of two offsets for a signal', () => {
    const { aid, path, read } = device()
    const list = path + '.forms.canv_payloadMapping'
    const row = elementAt(aid, list + '[0]')!
    elementAt(aid, list)!.value = [row, structuredClone(row)]
    elementAt(aid, list + '[1].canv_offset')!.value = '3'
    expect(() => toThingDescription(read())).toThrow(InvalidCanSignalError)
  })

  it('blocks export instead of assigning zero to a blank CAN code', () => {
    const { aid, item, read } = device()
    const mode = addProperty(aid, item, 'Mode', { type: 'string' }, { href: 'can://0x456' })
    setCanSignal(aid, mode, { canv_offset: '0', canv_length: '1' }, [{ code: '', label: 'Run' }])
    expect(() => toThingDescription(read())).toThrow(InvalidCanSignalError)
  })

  it('preserves empty CAN interfaces without a base', () => {
    const aid = newAidSubmodel('urn:test:aid')
    addInterface(aid, 'can', 'Bus')
    const copy = newAidSubmodel('urn:test:copy')
    importThingDescription(copy, toThingDescription(readAid(aid).interfaces[0]!))
    expect(readAid(copy).interfaces[0]!.binding).toBe('can')
  })

  it('keeps byte ranges distinct when keys and idShorts overlap', () => {
    const { aid, speed, path, read } = device()
    setPropertyFields(aid, speed, { key: 'Speed_2' })
    const other = addProperty(aid, path, 'Speed_2', { type: 'integer' })
    setCanSignal(aid, other, { canv_offset: '3', canv_length: '1' })
    const copy = newAidSubmodel('urn:test:copy')
    importThingDescription(copy, toThingDescription(read()))
    const item = readAid(copy).interfaces[0]!
    expect(item.properties[0]!.properties.map(signal => canDisplayAddress(item, signal))).toEqual(['can://0x123 [1+2]', 'can://0x123 [3+1]'])
  })

  it('validates frame limits, shifts and enumeration codes', () => {
    const { aid, item, read, speed, path } = device()
    const point = addProperty(aid, item, 'State', { type: 'string' }, { href: 'can://0x1fffffff' })
    const terms = { canv_offset: '63', canv_length: '1' }
    setCanSignal(aid, point, terms, [{ code: '255', label: 'Run' }])
    expect(readable(read(), point)).toBe(true)
    for (const code of ['-1', '256', '01']) {
      setCanSignal(aid, point, terms, [{ code, label: 'Run' }, { code: '1', label: 'Stop' }])
      expect(readable(read(), point)).toBe(false)
    }
    for (const invalid of [{ canv_length: '2' }, { canv_valueOffset: '0.5' }, { canv_offset: '-1' }]) {
      setCanSignal(aid, speed, { ...terms, ...invalid })
      expect(readable(read(), speed)).toBe(false)
    }
    setCanSignal(aid, speed, terms)
    setFormFields(aid, path, { href: 'can://0x20000000' })
    expect(readable(read(), speed)).toBe(false)
  })
})
