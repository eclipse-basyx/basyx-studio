// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'

// Reading AAS JSON in the asset interfaces model. Without Vue or Vuetify, so
// the model can be unit-tested. AID and AIMC name their elements exactly
// (`Voltage_L1_N`, `htv_methodName`), so lookups by idShort are exact, unlike
// the app kit's `child()`, which ignores a trailing number.

function objects (value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter((item): item is JsonObject => typeof item === 'object' && item !== null) : []
}

/** The children of a submodel, collection, list or entity. */
export function children (element: JsonObject | undefined): JsonObject[] {
  if (!element) {
    return []
  }
  switch (element.modelType) {
    case 'Submodel': {
      return objects(element.submodelElements)
    }
    case 'SubmodelElementCollection':
    case 'SubmodelElementList': {
      return objects(element.value)
    }
    case 'Entity': {
      return objects(element.statements)
    }
    default: {
      return []
    }
  }
}

/** The child with exactly this idShort. */
export function childNamed (element: JsonObject | undefined, idShort: string): JsonObject | undefined {
  return children(element).find(child => child.idShort === idShort)
}

/** `base.idShort`, or `idShort` at the top. */
export function joinPath (base: string, idShort: string): string {
  return base ? `${base}.${idShort}` : idShort
}

/** The path of a list's item: `base[index]`. */
export function itemPath (base: string, index: number): string {
  return `${base}[${index}]`
}

/** The value of the first key of a reference; empty without one. */
export function firstKeyValue (reference: unknown): string {
  const keys = (reference as { keys?: Array<{ value?: unknown }> } | undefined)?.keys ?? []
  return typeof keys[0]?.value === 'string' ? keys[0].value.trim() : ''
}

/** The element's semantic ID (first key); empty without one. */
export function semanticId (element: JsonObject | undefined): string {
  return element ? firstKeyValue(element.semanticId) : ''
}

/** The element's supplemental semantic IDs (first key of each). */
export function supplementalSemanticIds (element: JsonObject | undefined): string[] {
  return objects(element?.supplementalSemanticIds).map(reference => firstKeyValue(reference)).filter(Boolean)
}

/** The value of a Property as text; `undefined` if the child is missing or has no value. */
export function text (element: JsonObject | undefined): string | undefined {
  const value = element?.value
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return undefined
}

/** The value of the Property child with this idShort. */
export function childText (element: JsonObject | undefined, idShort: string): string | undefined {
  return text(childNamed(element, idShort))
}

/** `true`, `false` or `undefined` for a boolean Property's text. */
export function booleanOf (value: string | undefined): boolean | undefined {
  if (value === undefined) {
    return undefined
  }
  const normalized = value.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1') {
    return true
  }
  if (normalized === 'false' || normalized === '0') {
    return false
  }
  return undefined
}

/** A number from a Property's text; `undefined` if it is not one. */
export function numberOf (value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined
  }
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

/** The SMT/Cardinality qualifier of a template element: `One`, `ZeroToOne`, `ZeroToMany` or `OneToMany`. */
export function cardinality (element: JsonObject): string | undefined {
  const qualifier = objects(element.qualifiers).find(entry => entry.type === 'SMT/Cardinality')
  // IDTA templates also spell it `ZerotoOne`.
  const value = text(qualifier)
  return value ? value.replace(/^Zeroto/, 'ZeroTo').replace(/^Oneto/, 'OneTo') : undefined
}

/**
 * A deep copy of JSON content. Through JSON rather than structuredClone,
 * which cannot copy the reactive proxies Vue wraps content in.
 */
export function clone<T> (value: T): T {
  // eslint-disable-next-line unicorn/prefer-structured-clone -- structuredClone throws on Vue's reactive proxies.
  return JSON.parse(JSON.stringify(value)) as T
}

/** A Blob's value (base64) as UTF-8 text. */
export function decodeBase64 (value: string): string {
  const binary = atob(value)
  const bytes = Uint8Array.from(binary, character => character.codePointAt(0)!)
  // Strict: binary content (a precompiled chunk) is no text, and a byte order mark stays.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

/** UTF-8 text as a Blob's value (base64). */
export function encodeBase64 (value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte)
  }
  return btoa(binary)
}

/** An external reference with one global key, as semantic IDs are written. */
export function globalReference (value: string): JsonObject {
  return { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value }] }
}
