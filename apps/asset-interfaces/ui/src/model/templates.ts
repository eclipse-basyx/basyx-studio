// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { BindingId } from './bindings'
import type { Reference } from './references'
import type { JsonObject } from '@basyx/studio-sdk'
import { bindingOf, isExtension, thingDescriptionId } from './bindings'
import { cardinality, childNamed, children, clone, joinPath, supplementalSemanticIds } from './elements'
import aidTemplate from './templates/aid-1.2.1.json'
import aimcTemplate from './templates/aimc-2.0.1.json'

// New AID 1.2.1 and AIMC 2.0.1 content from the IDTA templates the app
// carries (CC BY 4.0, trimmed by scripts/trim-templates.mjs: see the app's
// NOTICE.md), instantiated as ADR 0029 does it:
// template qualifiers removed, optional elements left out unless kept, the
// kind `Instance` and no template ID.

/** Whether a qualifier only describes the template (cardinality, example values, …). */
function isTemplateQualifier (qualifier: JsonObject): boolean {
  return qualifier.kind === 'TemplateQualifier' || String(qualifier.type ?? '').startsWith('SMT/')
}

const optional = new Set(['ZeroToOne', 'ZeroToMany'])

/**
 * A copy of a template element without template qualifiers, and without the
 * optional children whose path (from the element, `EndpointMetadata.base`)
 * `keep` does not accept. List items have no idShort; their path uses `[]`.
 */
export function instantiate (element: JsonObject, keep: (path: string) => boolean = () => false, path = ''): JsonObject {
  const copy = clone(element)
  const qualifiers = Array.isArray(copy.qualifiers) ? (copy.qualifiers as JsonObject[]).filter(qualifier => !isTemplateQualifier(qualifier)) : []
  if (qualifiers.length > 0) {
    copy.qualifiers = qualifiers
  } else {
    delete copy.qualifiers
  }
  if (['Submodel', 'SubmodelElementCollection', 'SubmodelElementList', 'Entity'].includes(String(copy.modelType))) {
    const isList = copy.modelType === 'SubmodelElementList'
    const kept = children(element)
      .map(child => ({ child, childPath: isList ? `${path}[]` : joinPath(path, String(child.idShort ?? '')) }))
      .filter(({ child, childPath }) => !optional.has(cardinality(child) ?? '') || keep(childPath))
      .map(({ child, childPath }) => instantiate(child, keep, childPath))
    setChildren(copy, kept)
  }
  return copy
}

/** Sets an element's children; AAS leaves an empty list out. */
export function setChildren (element: JsonObject, items: JsonObject[]): void {
  const key = element.modelType === 'Submodel' ? 'submodelElements' : (element.modelType === 'Entity' ? 'statements' : 'value')
  if (items.length > 0) {
    element[key] = items
  } else {
    Reflect.deleteProperty(element, key)
  }
}

/** Keeps the listed paths and every path above them. */
export function keepPaths (paths: string[]): (path: string) => boolean {
  return path => paths.some(kept => kept === path || kept.startsWith(`${path}.`) || kept.startsWith(`${path}[`))
}

function submodelFrom (template: JsonObject, id: string, idShort: string, elements: JsonObject[]): JsonObject {
  const submodel = instantiate({ ...template, submodelElements: [] })
  submodel.id = id
  submodel.idShort = idShort
  submodel.kind = 'Instance'
  const administration = submodel.administration as JsonObject | undefined
  if (administration) {
    delete administration.templateId
  }
  setChildren(submodel, elements)
  return submodel
}

/** The template's interface collection for a binding. */
export function interfaceTemplate (binding: BindingId): JsonObject {
  // The extension shares the generic WoT fields. No HTTP terms are instantiated.
  if (isExtension(binding)) {
    return interfaceTemplate('http')
  }
  const ids = bindingOf(binding).semanticIds
  const template = children(aidTemplate as JsonObject).find(element => supplementalSemanticIds(element).some(id => ids.includes(id)))
  if (!template) {
    throw new Error(`The AID template has no interface for ${binding}`)
  }
  return template
}

/** A model reference to a security scheme of an interface. */
export function securityReference (submodelId: string, interfaceIdShort: string, scheme: string): Reference {
  return {
    type: 'ModelReference',
    keys: [
      { type: 'Submodel', value: submodelId },
      { type: 'SubmodelElementCollection', value: interfaceIdShort },
      { type: 'SubmodelElementCollection', value: 'EndpointMetadata' },
      { type: 'SubmodelElementCollection', value: 'securityDefinitions' },
      { type: 'SubmodelElementCollection', value: scheme },
    ],
  }
}

export interface NewInterface {
  binding: BindingId
  idShort: string
  title: string
  base?: string
}

/**
 * An interface of AID 1.2.1: title, endpoint with base and content type,
 * the `nosec_sc` scheme the endpoint uses, and no properties yet.
 */
export function newInterface (submodelId: string, options: NewInterface): JsonObject {
  const element = instantiate(interfaceTemplate(options.binding), keepPaths([
    'EndpointMetadata.base',
    'EndpointMetadata.contentType',
    'EndpointMetadata.securityDefinitions.nosec_sc',
  ]))
  if (isExtension(options.binding)) {
    element.supplementalSemanticIds = [bindingOf(options.binding).semanticIds[0], thingDescriptionId].map(value => ({
      type: 'ExternalReference', keys: [{ type: 'GlobalReference', value }],
    }))
  }
  element.idShort = options.idShort
  const title = childNamed(element, 'title')
  if (title) {
    title.value = options.title
  }
  const endpoint = childNamed(element, 'EndpointMetadata')
  const contentType = childNamed(endpoint, 'contentType')
  if ((options.binding === 'ethernetip' || options.binding === 'can') && contentType) {
    contentType.value = 'application/octet-stream'
  }
  if (options.binding === 'mtconnect' && contentType) {
    contentType.value = 'application/xml'
  }
  const base = childNamed(endpoint, 'base')
  if (base) {
    if (options.base) {
      base.value = options.base
    } else {
      setChildren(endpoint!, children(endpoint).filter(child => child !== base))
    }
  }
  const security = childNamed(endpoint, 'security')
  const [item] = children(security)
  if (security && item) {
    item.value = securityReference(submodelId, options.idShort, 'nosec_sc')
    security.value = [item]
  }
  return element
}

/** An AID 1.2.1 submodel with the given interfaces. */
export function newAidSubmodel (id: string, interfaces: NewInterface[] = [], idShort = 'AssetInterfacesDescription'): JsonObject {
  return submodelFrom(aidTemplate as JsonObject, id, idShort, interfaces.map(item => newInterface(id, item)))
}

/** An AIMC 2.0.1 submodel without mapping configurations. */
export function newAimcSubmodel (id: string, idShort = 'AssetInterfacesMappingConfiguration'): JsonObject {
  return submodelFrom(aimcTemplate as JsonObject, id, idShort, children(aimcTemplate as JsonObject).map(element => instantiate(element)))
}
