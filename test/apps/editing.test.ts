// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import type { TestHandler } from '@basyx/studio-sdk/testing'
import { rangeFieldOf, textFieldOf } from '@basyx/studio-app-kit/aas'
import { draftRange, draftValue, editLanguage, useFieldEditor, useFieldsEditor } from '@basyx/studio-app-kit/editing'
import { createTestStudio, memoryAas } from '@basyx/studio-sdk/testing'
import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'

// Changing values in place with the app kit's `./editing`, as the Digital
// Nameplate, Contacts and Technical Data apps do: drafts of Properties,
// MultiLanguageProperties and Ranges, and saves through the test Studio
// with revisions and conflicts.

describe('changing values in place', () => {
  const property = { path: 'SerialNumber', modelType: 'Property' as const, values: [], valueId: '' }
  const mlp = { path: 'ManufacturerProductDesignation', modelType: 'MultiLanguageProperty' as const, values: [], valueId: '' }
  const texts = [{ language: 'en', text: 'Gear motor' }, { language: 'de', text: 'Getriebemotor' }]

  it('changes a MultiLanguageProperty in the language the view shows, keeping the others', () => {
    expect(editLanguage(texts, 'de-saar')).toBe('de')
    expect(editLanguage(texts, 'fr')).toBe('en')
    expect(editLanguage([], 'fr')).toBe('fr')
    expect(draftValue({ field: mlp, value: 'Getriebemotor GM-40', language: 'de', values: texts })).toEqual([{ language: 'en', text: 'Gear motor' }, { language: 'de', text: 'Getriebemotor GM-40' }])
    expect(draftValue({ field: mlp, value: 'Motoréducteur', language: 'fr', values: texts })).toEqual([...texts, { language: 'fr', text: 'Motoréducteur' }])
    expect(draftValue({ field: mlp, value: ' ', language: 'de', values: texts })).toEqual([{ language: 'en', text: 'Gear motor' }])
  })

  it('writes plain texts, which postMessage can clone, from the draft\'s reactive ones', () => {
    const draft = reactive({ field: mlp, value: 'Getriebemotor GM-40', language: 'de', values: texts.map(entry => ({ ...entry })) })
    expect(() => structuredClone(draftValue(draft))).not.toThrow()
    expect(() => structuredClone(draftValue({ ...draft, value: '' }))).not.toThrow()
  })

  it('writes a Property\'s text, and no value for an empty one', () => {
    expect(draftValue({ field: property, value: ' SN-1 ', language: '', values: [] })).toBe('SN-1')
    expect(draftValue({ field: property, value: '', language: '', values: [] })).toBeNull()
  })

  it('writes a Range with its new bounds, an empty one left out, as a plain object', () => {
    const element = reactive({ idShort: 'Temperature', modelType: 'Range', valueType: 'xs:double', min: '-20', max: '40' }) as JsonObject
    expect(draftRange({ element, value: ' -25 ', max: '45' })).toEqual({ idShort: 'Temperature', modelType: 'Range', valueType: 'xs:double', min: '-25', max: '45' })
    expect(draftRange({ element, value: '', max: '45' })).toEqual({ idShort: 'Temperature', modelType: 'Range', valueType: 'xs:double', max: '45' })
    expect(() => structuredClone(draftRange({ element, value: '1', max: '2' }))).not.toThrow()
  })

  it('reads a Range as a field with its bounds', () => {
    expect(rangeFieldOf({ path: 'A.T', element: { modelType: 'Range', valueType: 'xs:int', min: 5 } })).toEqual({ path: 'A.T', modelType: 'Range', min: '5', max: '', valueType: 'xs:int' })
    expect(rangeFieldOf({ path: 'A.P', element: { modelType: 'Property' } })).toBeUndefined()
  })
})

describe('the field editor', () => {
  const submodelId = 'urn:example:sm:technical-data'
  /** `slow` holds the first call of a method until its promise settles, as a slow network would. */
  function setup (slow?: { method: 'studio.aas.getElement' | 'studio.aas.setElementValue', until: Promise<void> }) {
    const aas = memoryAas({
      submodels: [{
        modelType: 'Submodel',
        id: submodelId,
        idShort: 'TechnicalData',
        submodelElements: [
          { modelType: 'Property', idShort: 'RatedPower', valueType: 'xs:double', value: '3.0' },
          { modelType: 'Range', idShort: 'AmbientTemperature', valueType: 'xs:double', min: '-20', max: '40' },
        ],
      }],
    })
    const handlers = { ...aas.handlers }
    if (slow) {
      const handler = aas.handlers[slow.method] as TestHandler<typeof slow.method>
      let first = true
      handlers[slow.method] = (async (params: never, studio: never) => {
        if (first) {
          first = false
          await slow.until
        }
        return handler(params, studio)
      }) as never
    }
    const studio = createTestStudio({ handlers, context: { mode: 'edit' } })
    const saved: string[] = []
    const options = { client: studio.client, t: (key: string) => key, locale: () => 'en', submodelId: () => submodelId, onSaved: async (label: string) => void saved.push(label) }
    const element = (idShort: string) => (aas.submodels[0]!.submodelElements as JsonObject[]).find(entry => entry.idShort === idShort)!
    return { aas, editor: useFieldEditor(options), fields: useFieldsEditor(options), saved, element }
  }

  it('saves a Property with its revision', async () => {
    const { editor, saved, element } = setup()
    await editor.start(textFieldOf({ path: 'RatedPower', element: element('RatedPower') })!, 'Rated power')
    expect(editor.draft.value).toMatchObject({ value: '3.0', max: '' })
    editor.draft.value!.value = '3.2'
    await editor.save()
    expect(element('RatedPower').value).toBe('3.2')
    expect(saved).toEqual(['Rated power'])
    expect(editor.draft.value).toBeNull()
  })

  it('saves a Range\'s bounds with putElement', async () => {
    const { editor, element } = setup()
    await editor.start(rangeFieldOf({ path: 'AmbientTemperature', element: element('AmbientTemperature') })!, 'Ambient temperature')
    expect(editor.draft.value).toMatchObject({ value: '-20', max: '40' })
    editor.draft.value!.value = ''
    editor.draft.value!.max = '45'
    await editor.save()
    expect(element('AmbientTemperature')).toEqual({ modelType: 'Range', idShort: 'AmbientTemperature', valueType: 'xs:double', max: '45' })
  })

  it('keeps the draft with the conflict when the value changed in the meantime', async () => {
    const { editor, element } = setup()
    await editor.start(textFieldOf({ path: 'RatedPower', element: element('RatedPower') })!, 'Rated power')
    element('RatedPower').value = '2.9'
    editor.draft.value!.value = '3.2'
    await editor.save()
    expect(editor.draft.value?.error).toBe('edit.conflict')
    expect(element('RatedPower').value).toBe('2.9')
  })

  it('saves several fields in one form, only those that changed', async () => {
    const { fields, saved, element } = setup()
    await fields.start([
      { field: textFieldOf({ path: 'RatedPower', element: element('RatedPower') })!, label: 'Rated power' },
      { field: rangeFieldOf({ path: 'AmbientTemperature', element: element('AmbientTemperature') })!, label: 'Ambient temperature' },
    ])
    expect(fields.drafts.value?.map(draft => [draft.value, draft.max])).toEqual([['3.0', ''], ['-20', '40']])
    fields.drafts.value![1]!.max = '45'
    await fields.save()
    expect(element('RatedPower').value).toBe('3.0')
    expect(element('AmbientTemperature').max).toBe('45')
    expect(saved).toEqual(['Ambient temperature'])
    expect(fields.drafts.value).toBeNull()
  })

  it('keeps the form at a conflict, with what was saved before it', async () => {
    const { fields, element } = setup()
    await fields.start([
      { field: textFieldOf({ path: 'RatedPower', element: element('RatedPower') })!, label: 'Rated power' },
      { field: rangeFieldOf({ path: 'AmbientTemperature', element: element('AmbientTemperature') })!, label: 'Ambient temperature' },
    ])
    element('AmbientTemperature').min = '-30'
    fields.drafts.value![0]!.value = '3.2'
    fields.drafts.value![1]!.max = '45'
    await fields.save()
    expect(element('RatedPower').value).toBe('3.2')
    expect(fields.drafts.value?.map(draft => draft.error)).toEqual([null, 'edit.conflict'])
    expect(element('AmbientTemperature').max).toBe('40')

    // Saving again writes the first field on top of its own save, not as a conflict with it.
    fields.drafts.value![0]!.value = '3.3'
    await fields.save()
    expect(element('RatedPower').value).toBe('3.3')
    expect(fields.drafts.value?.map(draft => draft.error)).toEqual([null, 'edit.conflict'])
  })

  it('leaves a newer form alone when a save finishes after it was opened', async () => {
    let release!: () => void
    const { fields, element } = setup({ method: 'studio.aas.setElementValue', until: new Promise(resolve => (release = resolve)) })
    await fields.start([{ field: textFieldOf({ path: 'RatedPower', element: element('RatedPower') })!, label: 'Rated power' }])
    fields.drafts.value![0]!.value = '3.2'
    const saving = fields.save()
    // The first menu is dismissed while it saves, and another pencil opened.
    fields.cancel()
    await fields.start([{ field: rangeFieldOf({ path: 'AmbientTemperature', element: element('AmbientTemperature') })!, label: 'Ambient temperature' }])
    fields.drafts.value![0]!.max = '45'
    expect(fields.saving.value).toBe(false)
    release()
    await saving
    expect(element('RatedPower').value).toBe('3.2')
    expect(fields.drafts.value?.map(draft => [draft.label, draft.max])).toEqual([['Ambient temperature', '45']])
  })

  it('does not replace a newer form with a read that finishes late', async () => {
    let release!: () => void
    const { fields, element } = setup({ method: 'studio.aas.getElement', until: new Promise(resolve => (release = resolve)) })
    const first = fields.start([{ field: textFieldOf({ path: 'RatedPower', element: element('RatedPower') })!, label: 'Rated power' }])
    fields.cancel()
    await fields.start([{ field: rangeFieldOf({ path: 'AmbientTemperature', element: element('AmbientTemperature') })!, label: 'Ambient temperature' }])
    release()
    await first
    expect(fields.drafts.value?.map(draft => draft.label)).toEqual(['Ambient temperature'])
  })
})
