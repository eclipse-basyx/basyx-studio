// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { freeIdShort } from './aid-edit'
import { children, itemPath, joinPath } from './elements'
import { elementAt } from './references'
import { canHoldValue } from './resolve'
import { setChildren } from './templates'

// Where mapped values can go: the elements of a submodel that hold a value,
// targets that fit a source by name, and new properties created for sources
// that have no target yet.

export interface TargetCandidate {
  submodelId: string
  submodelIdShort: string
  path: string
  element: JsonObject
}

/** The elements of a submodel that can receive a value, depth first. */
export function valueElements (submodel: JsonObject): TargetCandidate[] {
  const found: TargetCandidate[] = []
  const walk = (element: JsonObject, path: string) => {
    for (const [index, child] of children(element).entries()) {
      const childPath = element.modelType === 'SubmodelElementList' ? itemPath(path, index) : joinPath(path, String(child.idShort ?? ''))
      if (canHoldValue(child)) {
        found.push({ submodelId: String(submodel.id), submodelIdShort: String(submodel.idShort ?? ''), path: childPath, element: child })
      }
      walk(child, childPath)
    }
  }
  walk(submodel, '')
  return found
}

/** A name without case, separators and digits' padding: `Power.Total` and `power_total` are both `powertotal`. */
export function normalizeName (name: string): string {
  return name.toLowerCase().replaceAll(/[^a-z\d]/g, '')
}

/**
 * Targets whose path fits a source's name, best first: the same name, a
 * path that ends with it (`OperationalData › Power.Total` for
 * `power_total`), or a last idShort that equals the name's last word.
 */
export function suggestTargets (name: string, candidates: TargetCandidate[], limit = 3): TargetCandidate[] {
  const wanted = normalizeName(name)
  const lastWord = normalizeName(name.split(/[\W_]+/).findLast(Boolean) ?? name)
  const score = (candidate: TargetCandidate): number => {
    const path = normalizeName(candidate.path)
    const last = normalizeName(candidate.path.split(/[.[\]]+/).findLast(Boolean) ?? '')
    if (path === wanted || last === wanted) {
      return 3
    }
    if (wanted.length > 2 && path.endsWith(wanted)) {
      return 2
    }
    return lastWord.length > 1 && last === lastWord && path.includes(wanted.slice(0, 3)) ? 1 : 0
  }
  return candidates
    .map(candidate => ({ candidate, value: score(candidate) }))
    .filter(entry => entry.value > 0)
    .toSorted((a, b) => b.value - a.value)
    .slice(0, limit)
    .map(entry => entry.candidate)
}

/** The XSD type of a Property for an AID property's JSON schema type. */
export function valueTypeFor (type: string | undefined): string {
  switch (type) {
    case 'number': {
      return 'xs:double'
    }
    case 'integer': {
      return 'xs:long'
    }
    case 'boolean': {
      return 'xs:boolean'
    }
    default: {
      return 'xs:string'
    }
  }
}

/**
 * Adds a Property for a mapped value below a collection of a submodel
 * (`''` for the submodel itself) under a free idShort; returns its path.
 */
export function addTargetProperty (submodel: JsonObject, containerPath: string, name: string, valueType: string): string {
  const container = containerPath ? elementAt(submodel, containerPath) : submodel
  if (!container || !['Submodel', 'SubmodelElementCollection'].includes(String(container.modelType))) {
    throw new Error(`No collection at ${containerPath}`)
  }
  const idShort = freeIdShort(container, name)
  setChildren(container, [...children(container), { modelType: 'Property', idShort, valueType }])
  return joinPath(containerPath, idShort)
}
