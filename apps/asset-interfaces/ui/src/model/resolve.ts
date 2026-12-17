// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AidInterface, AidProperty } from './aid'
import type { Location, Reference } from './references'
import type { JsonObject } from '@basyx/studio-sdk'
import { aidVersionOf, flatProperties, readAid } from './aid'
import { semanticId, text } from './elements'
import { elementAt, locate } from './references'

// What the sources and sinks of a mapping point to: an AID property (its
// interface, binding and title) or another AAS element (its submodel and
// current value). The submodels come from a getter, so the views fetch each
// one once and the tests pass fixtures.

export interface Resolved {
  location: Location | null
  /** The submodel could be read and has the element. */
  found: boolean
  submodelIdShort: string | undefined
  element: JsonObject | undefined
  /** Set if the element is a property of an AID interface. */
  aid: { item: AidInterface, property: AidProperty } | undefined
  /** Set if the element is in the actions of an AID interface, which AID 1.2 does not define. */
  action?: boolean
}

/** Reads a submodel, or answers `null` if it is missing or not readable. */
export type SubmodelGetter = (submodelId: string) => Promise<JsonObject | null>

/** A key for a location, to look resolved references up. */
export function locationKey (location: Location | null): string {
  return location ? `${location.submodelId}#${location.idShortPath}` : ''
}

/** Resolves references, reading each submodel once. */
export async function resolveReferences (references: Array<Reference | null>, getSubmodel: SubmodelGetter): Promise<Map<string, Resolved>> {
  const submodels = new Map<string, Promise<JsonObject | null>>()
  const results = new Map<string, Resolved>()
  for (const reference of references) {
    const location = locate(reference)
    const key = locationKey(location)
    if (!location || results.has(key)) {
      continue
    }
    let pending = submodels.get(location.submodelId)
    if (!pending) {
      pending = getSubmodel(location.submodelId).catch(() => null)
      submodels.set(location.submodelId, pending)
    }
    const submodel = await pending
    const element = submodel ? elementAt(submodel, location.idShortPath) : undefined
    let aid: Resolved['aid']
    const inAid = submodel !== null && aidVersionOf(semanticId(submodel)) !== undefined
    if (element && inAid) {
      for (const item of readAid(submodel).interfaces) {
        const property = flatProperties(item.properties).find(candidate => candidate.path === location.idShortPath)
        if (property) {
          aid = { item, property }
          break
        }
      }
    }
    results.set(key, {
      location,
      found: element !== undefined,
      submodelIdShort: typeof submodel?.idShort === 'string' ? submodel.idShort : undefined,
      element,
      aid,
      action: inAid && /^[^.[\]]+\.InteractionMetadata\.actions[.[]/.test(location.idShortPath),
    })
  }
  return results
}

/**
 * The submodels that resolved references read values from, with the paths
 * of the elements they refer to: not those of AID properties, which describe
 * an interface and hold no values. Auto-refresh reads only these again.
 */
export function valueSubmodels (map: Map<string, Resolved>): Map<string, string[]> {
  const paths = new Map<string, string[]>()
  for (const { location, aid } of map.values()) {
    if (location && !aid) {
      paths.set(location.submodelId, [...(paths.get(location.submodelId) ?? []), location.idShortPath])
    }
  }
  return paths
}

/** The resolved reference, or one that was not found. */
export function resolvedFor (map: Map<string, Resolved>, reference: Reference | null): Resolved {
  const location = locate(reference)
  return map.get(locationKey(location)) ?? { location, found: false, submodelIdShort: undefined, element: undefined, aid: undefined }
}

/** The current value of a Property, Range or MultiLanguageProperty, for display. */
export function displayValue (element: JsonObject | undefined): string | undefined {
  if (!element) {
    return undefined
  }
  if (element.modelType === 'Range') {
    return `${String(element.min ?? '')} … ${String(element.max ?? '')}`
  }
  if (element.modelType === 'MultiLanguageProperty' && Array.isArray(element.value)) {
    return (element.value as Array<{ text?: string }>)[0]?.text
  }
  return text(element)
}

/** Whether an element can receive a value from a mapping. */
export function canHoldValue (element: JsonObject | undefined): boolean {
  return ['Property', 'Range', 'MultiLanguageProperty', 'Blob', 'File', 'ReferenceElement'].includes(String(element?.modelType))
}
