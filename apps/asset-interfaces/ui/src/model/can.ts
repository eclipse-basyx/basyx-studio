// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AidInterface, AidProperty, TermValue } from './aid'
import { addressOf, termValue } from './aid'
import { bindingOf, interfaceSemanticId, propertyDefinitionId } from './bindings'

export interface CanLabel {
  code: string
  label: string
}

export function canSignals (property: AidProperty): AidProperty[] {
  return property.type === 'object' && property.properties.length > 0 ? property.properties : [property]
}

export function canParent (item: AidInterface, property: AidProperty): AidProperty | undefined {
  return item.properties.find(top => top.path === property.path || top.properties.some(child => child.path === property.path))
}

function referencePath (item: AidInterface, entry: TermValue[]): string | undefined {
  const target = entry.find(term => term.idShort === 'canv_referenceToProperty')?.location
  return target && target.submodelId === item.submodelId ? target.idShortPath : undefined
}

/** The signal terms live on the frame form, including for a nested property. */
export function canTerms (item: AidInterface, property: AidProperty): TermValue[] | undefined {
  const top = canParent(item, property)
  const terms = top?.form?.terms
  if (!top || top.path === property.path) {
    return terms
  }
  const entries = terms?.find(term => term.idShort === 'canv_payloadMapping')?.entries
  return entries?.find(entry => referencePath(item, entry) === property.path)
}

export function canDisplayAddress (item: AidInterface, property: AidProperty): string {
  const form = canParent(item, property)?.form
  return form ? addressOf('can', undefined, { ...form, terms: canTerms(item, property) ?? [] }) ?? '' : ''
}

export function canLabels (terms: TermValue[] = []): CanLabel[] {
  return terms.find(term => term.idShort === 'canv_enumeratedValues')?.entries?.map(entry => ({
    code: termValue(entry, 'canv_encodedPayload') ?? '',
    label: termValue(entry, 'canv_decodedPayload') ?? '',
  })) ?? []
}

function validSignal (terms: TermValue[], type?: string): boolean {
  const keys = terms.filter(term => term.idShort.startsWith('canv_')).map(term => term.idShort)
  if (new Set(keys).size !== keys.length) {
    return false
  }
  const offset = termValue(terms, 'canv_offset') ?? ''
  const length = termValue(terms, 'canv_length') ?? ''
  if (!/^\d+$/.test(offset) || !/^\d+$/.test(length) || Number(length) < 1 || Number(length) > 8 || Number(offset) + Number(length) > 64) {
    return false
  }
  const shift = termValue(terms, 'canv_valueOffset')
  if (shift && (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(shift) || Math.abs(Number(shift)) > Number.MAX_SAFE_INTEGER || (type !== 'number' && !(type === 'integer' && Number.isInteger(Number(shift)))))) {
    return false
  }
  if (type !== 'string') {
    return !!type && ['integer', 'number', 'boolean'].includes(type) && !terms.some(term => term.idShort === 'canv_enumeratedValues')
  }
  const labels = canLabels(terms)
  const codes = new Set<bigint>()
  const names = new Set<string>()
  for (const { code, label } of labels) {
    if (!/^\d+$/.test(code) || BigInt(code) >= (1n << BigInt(8 * Number(length))) || !label.trim()) {
      return false
    }
    codes.add(BigInt(code))
    names.add(label)
  }
  return labels.length > 0 && codes.size === labels.length && names.size === labels.length
}

/** DataLink resolves the physical bus. Studio compares frames on the same interface. */
export function canAddress (item: AidInterface, property: AidProperty): string | undefined {
  const top = canParent(item, property)
  const form = top?.form
  if (!top || !form || item.aidVersion !== '1.2' || item.semanticId !== interfaceSemanticId
    || item.bindingSemanticId !== bindingOf('can').semanticIds[0] || top.semanticId !== propertyDefinitionId) {
    return undefined
  }
  const names = form.security.some(Boolean) ? form.security.filter(Boolean) : item.security.filter(Boolean)
  const id = /^can:\/\/0[xX]([\da-fA-F]{1,8})$/.exec(form.href ?? '')?.[1]
  if (!id || Number.parseInt(id, 16) > 0x1F_FF_FF_FF || names.length === 0 || names.some(name => item.securitySchemes.find(scheme => scheme.name === name)?.scheme !== 'nosec')) {
    return undefined
  }
  const mapping = form.terms.find(term => term.idShort === 'canv_payloadMapping')
  if (property.path === top.path) {
    if (mapping || !validSignal(form.terms, property.type)) {
      return undefined
    }
  } else {
    if (top.type !== 'object' || !mapping?.entries || form.terms.some(term => term.idShort.startsWith('canv_') && term !== mapping)) {
      return undefined
    }
    const paths = mapping.entries.map(entry => referencePath(item, entry))
    if (paths.some(path => !top.properties.some(child => child.path === path)) || paths.filter(path => path === property.path).length !== 1) {
      return undefined
    }
    if (!validSignal(canTerms(item, property) ?? [], property.type)) {
      return undefined
    }
  }
  return JSON.stringify([item.submodelId, item.path, Number.parseInt(id, 16)])
}
