// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { children } from './elements'

// Model references to submodel elements: AIMC's sources and sinks, AID's
// security references. A reference names its submodel (after an optional
// shell) and then one key per element; the key after a list holds the
// item's index.

export interface Key {
  type: string
  value: string
}

export interface Reference {
  type: string
  keys: Key[]
}

/** Where a reference points: a submodel and the idShortPath in it. */
export interface Location {
  shellId?: string
  submodelId: string
  /** `''` for the submodel itself. */
  idShortPath: string
}

/** The reference in an element's value, or `null` if it has none. */
export function referenceOf (value: unknown): Reference | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const { type, keys } = value as { type?: unknown, keys?: unknown }
  if (typeof type !== 'string' || !Array.isArray(keys)) {
    return null
  }
  const valid = keys.filter((key): key is Key => typeof key?.type === 'string' && typeof key?.value === 'string')
  return valid.length === keys.length && valid.length > 0 ? { type, keys: valid } : null
}

/** The submodel and path a model reference points to; `null` for other references. */
export function locate (reference: Reference | null): Location | null {
  if (!reference || reference.type !== 'ModelReference') {
    return null
  }
  let keys = reference.keys
  let shellId: string | undefined
  if (keys[0]?.type === 'AssetAdministrationShell') {
    shellId = keys[0].value
    keys = keys.slice(1)
  }
  if (keys[0]?.type !== 'Submodel') {
    return null
  }
  let idShortPath = ''
  for (let index = 1; index < keys.length; index++) {
    const key = keys[index]!
    if (keys[index - 1]!.type === 'SubmodelElementList') {
      idShortPath += `[${key.value}]`
    } else {
      idShortPath += idShortPath ? `.${key.value}` : key.value
    }
  }
  return { ...(shellId ? { shellId } : {}), submodelId: keys[0].value, idShortPath }
}

/** `a.b[2].c` → `['a', 'b', 2, 'c']`. */
export function parsePath (path: string): Array<string | number> {
  const segments: Array<string | number> = []
  for (const match of path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    segments.push(match[2] === undefined ? match[1]! : Number(match[2]))
  }
  return segments
}

/** The elements along a path, outermost first; shorter than the path if it breaks off. */
export function elementsAlong (submodel: JsonObject, path: string): JsonObject[] {
  const found: JsonObject[] = []
  let current: JsonObject = submodel
  for (const segment of parsePath(path)) {
    const next: JsonObject | undefined = typeof segment === 'number'
      ? (current.modelType === 'SubmodelElementList' ? children(current)[segment] : undefined)
      : children(current).find(child => child.idShort === segment)
    if (!next) {
      break
    }
    found.push(next)
    current = next
  }
  return found
}

/** The element at a path, or `undefined`. */
export function elementAt (submodel: JsonObject, path: string): JsonObject | undefined {
  if (!path) {
    return submodel
  }
  const along = elementsAlong(submodel, path)
  return along.length === parsePath(path).length ? along.at(-1) : undefined
}

/** A model reference to the element at the path, with each key's model type. */
export function referenceTo (submodel: JsonObject, path: string): Reference | null {
  const along = elementsAlong(submodel, path)
  const segments = parsePath(path)
  if (along.length !== segments.length || typeof submodel.id !== 'string') {
    return null
  }
  return {
    type: 'ModelReference',
    keys: [
      { type: 'Submodel', value: submodel.id },
      ...along.map((element, index) => ({ type: String(element.modelType), value: String(segments[index]) })),
    ],
  }
}

/** The last idShort of a reference, for a short label (`Voltage_L1_N`). */
export function lastIdShort (reference: Reference | null): string {
  if (!reference) {
    return ''
  }
  for (let index = reference.keys.length - 1; index >= 0; index--) {
    const previous = reference.keys[index - 1]
    if (previous?.type !== 'SubmodelElementList') {
      return reference.keys[index]!.value
    }
  }
  return reference.keys.at(-1)!.value
}

/** Whether two references point to the same element. */
export function sameTarget (a: Reference | null, b: Reference | null): boolean {
  const left = locate(a)
  const right = locate(b)
  return left !== null && right !== null && left.submodelId === right.submodelId && left.idShortPath === right.idShortPath
}
