// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Binding, BindingId } from './bindings'
import type { Location } from './references'
import type { JsonObject } from '@basyx/studio-sdk'
import { bindingOf, bindings, genericFormTerms, isExtension, templateBindings, thingDescriptionId } from './bindings'
import { booleanOf, childNamed, children, childText, itemPath, joinPath, semanticId, supplementalSemanticIds, text } from './elements'
import { formatNodeId, nodeIdOfHref } from './opcua'
import { lastIdShort, locate, referenceOf } from './references'

// An Asset Interfaces Description (IDTA 02017) read into a model for the
// views and the editor. The model points into the submodel with paths and
// never replaces it: writes change the elements they edit and keep
// everything else, including bindings and terms this app does not know.

export type AidVersion = '1.0' | '1.1' | '1.2'

export const aidSubmodelSemanticIds: Record<AidVersion, string> = {
  '1.0': 'https://admin-shell.io/idta/AssetInterfacesDescription/1/0/Submodel',
  '1.1': 'https://admin-shell.io/idta/AssetInterfacesDescription/1/1/Submodel',
  '1.2': 'https://admin-shell.io/idta/AssetInterfacesDescription/1/2/Submodel',
}

/** A term with its value: a binding term, an endpoint term or a field of a security scheme. */
export interface TermValue {
  idShort: string
  value: string | undefined
  path: string
  /** The key values of a ReferenceElement, such as IO-Link's `iolv_referenceToProperty`. */
  keys?: string[]
  location?: Location
  /** The children of a collection or list, each as its terms, such as the entries of `iolv_enumeratedValues`. */
  entries?: TermValue[][]
  /** BACnet carries its scalar type as a supplemental semantic ID on the collection. */
  bacnetTypes?: string[]
  keepBacnetType?: boolean
  valueMap?: TermValue[][]
}

export interface SecurityScheme {
  /** The definition's idShort (`basic_sc`), which forms and the endpoint refer to. */
  name: string
  /** `nosec`, `basic`, `bearer`, … */
  scheme: string | undefined
  path: string
  fields: TermValue[]
}

export interface AidForm {
  path: string
  href: string | undefined
  contentType: string | undefined
  subprotocol: string | undefined
  /** The names of the security schemes the form refers to; `''` for a reference to no scheme. */
  security: string[]
  /** The binding's terms and any other term in the form, in their order. */
  terms: TermValue[]
}

export interface AidProperty {
  semanticId: string
  idShort: string
  path: string
  /** The name in the asset's payload, if it differs from the idShort. */
  key: string | undefined
  title: string | undefined
  type: string | undefined
  unit: string | undefined
  observable: boolean | undefined
  constant: string | undefined
  defaultValue: string | undefined
  min: string | undefined
  max: string | undefined
  /** Nested properties of an object. */
  properties: AidProperty[]
  /** The schema of an array's items. */
  items: AidProperty | undefined
  /** Only properties of the interaction metadata have forms; nested ones do not. */
  form: AidForm | undefined
}

export interface AidInterface {
  submodelId?: string
  aidVersion: AidVersion | undefined
  semanticId: string
  /** DataLink takes the first supplemental ID other than the Thing Description. */
  bindingSemanticId: string | undefined
  idShort: string
  path: string
  title: string | undefined
  /** The binding the interface uses; `undefined` if it is none of AID 1.2's. */
  binding: BindingId | undefined
  /** The binding its supplemental semantic IDs name, if they name one. */
  declaredBinding: BindingId | undefined
  created: string | undefined
  modified: string | undefined
  support: string | undefined
  base: string | undefined
  contentType: string | undefined
  protocolVersion: string | undefined
  endpointTerms: TermValue[]
  /** The names of the security schemes the endpoint uses; `''` for a reference to no scheme. */
  security: string[]
  securitySchemes: SecurityScheme[]
  properties: AidProperty[]
  actionCount: number
  eventCount: number
}

export interface AidModel {
  version: AidVersion | undefined
  interfaces: AidInterface[]
}

/** The AID version of a submodel semantic ID; `undefined` for another submodel. */
export function aidVersionOf (id: string): AidVersion | undefined {
  return (Object.keys(aidSubmodelSemanticIds) as AidVersion[]).find(version => aidSubmodelSemanticIds[version] === id)
}

export const bacnetNamespace = `${bindingOf('bacnet').semanticIds[0]}#`

// DataLink looks up these terms by semantic ID first, then by the template idShort.
const bacnetTerms = new Map([
  ['bacv_useService', 'usesService'],
  ['bacv_hasDataType', 'hasDataType'],
  ['bacv_hasValueMap', 'hasValueMap'],
  ['bacv_hasLogicalVal', 'hasLogicalVal'],
  ['bacv_hasProtocolVal', 'hasProtocolVal'],
])

export function bacnetChild (parent: JsonObject | undefined, name: string): JsonObject | undefined {
  const term = bacnetTerms.get(name)
  const named = term && children(parent).find(child => semanticId(child) === bacnetNamespace + term)
  return named || childNamed(parent, name)
}

function bacnetName (child: JsonObject): string {
  const id = semanticId(child)
  if (id.startsWith(bacnetNamespace)) {
    for (const [name, term] of bacnetTerms) {
      if (id === bacnetNamespace + term) {
        return name
      }
    }
  }
  return String(child.idShort)
}

export function bacnetTypeId (value: unknown): string | undefined {
  const ref = referenceOf(value)
  const id = ref?.keys.length === 1 ? ref.keys[0]?.value : undefined
  return id?.startsWith(bacnetNamespace) ? id.slice(bacnetNamespace.length) : undefined
}

// The type selector cannot restore imported children or vendor references.
export function keepBacnetType (element: JsonObject): boolean {
  return children(element).length > 0
    || (Array.isArray(element.supplementalSemanticIds) && element.supplementalSemanticIds.some(ref => bacnetTypeId(ref) === undefined))
}

export function bacnetType (property: AidProperty | undefined): string | undefined {
  return property?.form?.terms.find(term => term.idShort === 'bacv_hasDataType')?.bacnetTypes?.[0]
}

const endpointCommon = new Set(['base', 'contentType', 'protocolVersion', 'security', 'securityDefinitions'])

function termValues (element: JsonObject | undefined, path: string, skip: Set<string>): TermValue[] {
  return children(element)
    .filter(child => typeof child.idShort === 'string' && !skip.has(child.idShort))
    .filter(child => {
      const name = bacnetName(child)
      return !bacnetTerms.has(name) || bacnetChild(element, name) === child
    })
    .map(child => {
      const own = joinPath(path, String(child.idShort))
      const idShort = bacnetName(child)
      const map = idShort === 'bacv_hasDataType' ? bacnetChild(child, 'bacv_hasValueMap') : undefined
      const reference = child.modelType === 'ReferenceElement' ? referenceOf(child.value) : null
      const collection = child.modelType === 'SubmodelElementCollection' || child.modelType === 'SubmodelElementList'
      return {
        idShort,
        value: text(child),
        path: own,
        ...(idShort === 'bacv_hasDataType' && child.modelType === 'SubmodelElementCollection'
          ? {
              keepBacnetType: keepBacnetType(child),
              bacnetTypes: Array.isArray(child.supplementalSemanticIds) ? child.supplementalSemanticIds.map(ref => bacnetTypeId(ref)).filter((id): id is string => id !== undefined) : [],
              valueMap: map && children(map).map((entry, index) => termValues(entry, itemPath(joinPath(own, String(map.idShort)), index), new Set())),
            }
          : {}),
        ...(reference ? { keys: reference.keys.map(key => key.value), location: locate(reference) ?? undefined } : {}),
        ...(collection ? { entries: children(child).map((entry, index) => termValues(entry, typeof entry.idShort === 'string' ? joinPath(own, entry.idShort) : itemPath(own, index), new Set())) } : {}),
      }
    })
}

/**
 * The scheme names a `security` list refers to (each item's last key); `''`
 * for an item that refers to no scheme, such as a reference to the submodel.
 */
function securityNames (list: JsonObject | undefined): string[] {
  return children(list).map(item => {
    const reference = referenceOf(item.value)
    return reference && reference.keys.length > 1 ? lastIdShort(reference) : ''
  })
}

function readForm (element: JsonObject, path: string): AidForm {
  return {
    path,
    href: childText(element, 'href'),
    contentType: childText(element, 'contentType'),
    subprotocol: childText(element, 'subprotocol'),
    security: securityNames(childNamed(element, 'security')),
    terms: termValues(element, path, new Set(genericFormTerms)),
  }
}

function readRange (element: JsonObject | undefined): { min: string | undefined, max: string | undefined } {
  if (element?.modelType !== 'Range') {
    return { min: undefined, max: undefined }
  }
  return {
    min: typeof element.min === 'string' ? element.min : undefined,
    max: typeof element.max === 'string' ? element.max : undefined,
  }
}

function readProperty (element: JsonObject, path: string): AidProperty {
  const nested = childNamed(element, 'properties')
  const items = childNamed(element, 'items')
  const forms = childNamed(element, 'forms')
  return {
    semanticId: semanticId(element),
    idShort: String(element.idShort ?? ''),
    path,
    key: childText(element, 'key'),
    title: childText(element, 'title'),
    type: childText(element, 'type'),
    unit: childText(element, 'unit'),
    observable: booleanOf(childText(element, 'observable')),
    constant: childText(element, 'const'),
    defaultValue: childText(element, 'default'),
    ...readRange(childNamed(element, 'min_max')),
    properties: children(nested)
      .filter(child => child.modelType === 'SubmodelElementCollection')
      .map(child => readProperty(child, joinPath(joinPath(path, 'properties'), String(child.idShort)))),
    items: items ? readProperty(items, joinPath(path, 'items')) : undefined,
    form: forms ? readForm(forms, joinPath(path, 'forms')) : undefined,
  }
}

/** The binding whose terms the interface's forms or endpoint use. */
function bindingByTerms (element: JsonObject): Binding | undefined {
  const idShorts: string[] = []
  const collect = (node: JsonObject, depth: number) => {
    for (const child of children(node)) {
      if (typeof child.idShort === 'string') {
        idShorts.push(child.idShort)
      }
      if (depth < 8) {
        collect(child, depth + 1)
      }
    }
  }
  collect(element, 0)
  // Extensions must declare their semantic IDs. A user property such
  // as s7_temperature in an OPC UA interface is not a binding term.
  return templateBindings.find(binding => idShorts.some(idShort => idShort.startsWith(binding.prefix)))
}

function bindingByScheme (base: string | undefined): Binding | undefined {
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(base ?? '')?.[1]?.toLowerCase()
  return scheme ? bindings.find(binding => binding.schemes.includes(scheme)) : undefined
}

function bindingByName (idShort: string): Binding | undefined {
  // `InterfaceMQTT`, `MQTT_2`: the binding's name after `Interface` or at the end, not anywhere (`InterfaceScanner` is no CAN).
  const name = idShort.toLowerCase().replaceAll(/[^a-z]/g, '')
  return bindings.find(binding => name.startsWith(`interface${binding.id}`) || name.endsWith(binding.id))
}

/**
 * Which binding an interface uses. The binding's own terms are the strongest
 * sign: the AID 1.1 template names OPC UA and BACnet with MQTT's semantic ID.
 * Then the supplemental semantic IDs, the idShort (`InterfaceMQTT`) and the
 * scheme of `base`, which examples do not always set right
 * (`http://…:1883` for MQTT).
 */
export function detectBinding (element: JsonObject): { binding: BindingId | undefined, declared: BindingId | undefined } {
  const ids = supplementalSemanticIds(element)
  const declared = bindings.find(binding => binding.semanticIds.some(id => ids.includes(id)))
  const base = childText(childNamed(element, 'EndpointMetadata'), 'base')
  // The legacy template mix-ups do not apply to BaSyx extensions.
  const binding = isExtension(declared?.id) || declared?.id === 'can' ? declared : bindingByTerms(element) ?? declared ?? bindingByName(String(element.idShort ?? '')) ?? bindingByScheme(base)
  return { binding: binding?.id, declared: declared?.id }
}

function readInterface (element: JsonObject, aidVersion: AidVersion | undefined, submodelId: string): AidInterface {
  const path = String(element.idShort)
  const endpoint = childNamed(element, 'EndpointMetadata')
  const endpointPath = joinPath(path, 'EndpointMetadata')
  const definitions = childNamed(endpoint, 'securityDefinitions')
  const interaction = childNamed(element, 'InteractionMetadata')
  const interactionPath = joinPath(path, 'InteractionMetadata')
  const properties = childNamed(interaction, 'properties')
  const { binding, declared } = detectBinding(element)
  return {
    aidVersion,
    submodelId,
    semanticId: semanticId(element),
    bindingSemanticId: supplementalSemanticIds(element).find(id => id !== thingDescriptionId),
    idShort: path,
    path,
    title: childText(element, 'title'),
    binding,
    declaredBinding: declared,
    created: childText(element, 'created'),
    modified: childText(element, 'modified'),
    support: childText(element, 'support'),
    base: childText(endpoint, 'base'),
    contentType: childText(endpoint, 'contentType'),
    protocolVersion: childText(endpoint, 'protocolVersion') ?? childText(element, 'protocolVersion'),
    endpointTerms: termValues(endpoint, endpointPath, endpointCommon),
    security: securityNames(childNamed(endpoint, 'security')),
    securitySchemes: children(definitions).map(definition => {
      const definitionPath = joinPath(joinPath(endpointPath, 'securityDefinitions'), String(definition.idShort))
      return {
        name: String(definition.idShort),
        scheme: childText(definition, 'scheme'),
        path: definitionPath,
        fields: termValues(definition, definitionPath, new Set(['scheme'])),
      }
    }),
    properties: children(properties)
      .filter(child => child.modelType === 'SubmodelElementCollection')
      .map(child => readProperty(child, joinPath(joinPath(interactionPath, 'properties'), String(child.idShort)))),
    actionCount: children(childNamed(interaction, 'actions')).length,
    eventCount: children(childNamed(interaction, 'events')).length,
  }
}

/** Whether an element of the submodel is an interface: by semantic ID, or by its parts in content that has none. */
function isInterface (element: JsonObject): boolean {
  if (element.modelType !== 'SubmodelElementCollection') {
    return false
  }
  const id = semanticId(element)
  return id.endsWith('/Interface') || (!id && childNamed(element, 'InteractionMetadata') !== undefined)
}

/** The model of an AID submodel. */
export function readAid (submodel: JsonObject): AidModel {
  const version = aidVersionOf(semanticId(submodel))
  return {
    version,
    interfaces: children(submodel).filter(element => isInterface(element)).map(element => readInterface(element, version, String(submodel.id))),
  }
}

/** All properties of an interface with forms, depth first, for pickers and counts. */
export function flatProperties (properties: AidProperty[]): AidProperty[] {
  return properties.flatMap(property => [property, ...flatProperties(property.properties)])
}

/** A term's value by idShort. */
export function termValue (terms: TermValue[], idShort: string): string | undefined {
  return terms.find(term => term.idShort === idShort)?.value
}

/** `href` resolved against `base` when both make a URL; otherwise `href` as it is. */
export function resolveHref (base: string | undefined, href: string | undefined): string | undefined {
  if (!href) {
    return base
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || !base) {
    return href
  }
  try {
    // A base without a path gets one, so `L1` resolves to `…/L1`.
    const url = new URL(base)
    return new URL(href, url.href.endsWith('/') ? url : new URL(`${url.href}/`)).href
  } catch {
    return href
  }
}

/** What the views show as a property's address in the asset, by binding. */
export function addressOf (binding: BindingId | undefined, base: string | undefined, form: AidForm | undefined): string | undefined {
  if (!form) {
    return undefined
  }
  const href = form.href?.trim()
  switch (binding) {
    case 'can': {
      const offset = termValue(form.terms, 'canv_offset')
      const length = termValue(form.terms, 'canv_length')
      return offset && length ? `${href ?? ''} [${offset}+${length}]` : href
    }
    case 'ethernetip': {
      const term = (name: string) => termValue(form.terms, `enip_${name}`)
      const path = term('tag') || ['class', 'instance', 'attribute'].map(name => term(name) || '?').join('/')
      return `${path} ${term('type') ?? ''}`.trim()
    }
    case 'mtconnect': {
      return termValue(form.terms, 'mtconnect_dataItemId')
    }
    case 's7': {
      const term = (name: string) => termValue(form.terms, `s7_${name}`)
      const area = term('area') === 'DB' ? `DB${term('db') ?? '?'}` : term('area')
      const bit = term('type') === 'BOOL' ? `.${term('bit') ?? '?'}` : ''
      return `${area ?? '?'} ${term('offset') ?? '?'}${bit} ${term('type') ?? ''}`
    }
    case 'http': {
      const method = termValue(form.terms, 'htv_methodName')
      const url = resolveHref(base, href)
      return method && url ? `${method} ${url}` : url
    }
    case 'mqtt': {
      // The topic: `/a/b` and `a/b` both name `a/b`, as DataLink and the Node-RED export read them.
      return href?.replace(/^\//, '')
    }
    case 'modbus': {
      // `1?quantity=2` or `/1/40001?quantity=2`: an address with an optional unit and quantity.
      const match = /^\/?(?:(\d+)\/)?(\d+)(?:\?quantity=(\d+))?$/.exec(href ?? '')
      if (!match) {
        return href
      }
      const quantity = match[3] && match[3] !== '1' ? ` ×${match[3]}` : ''
      return `${match[1] ? `${match[1]}/` : ''}${match[2]}${quantity}`
    }
    case 'opcua': {
      const node = nodeIdOfHref(href)
      return node ? formatNodeId(node) : href
    }
    default: {
      return href
    }
  }
}

/** The binding's display name, or the interface's idShort for an unknown one. */
export function bindingLabel (item: AidInterface): string {
  return item.binding ? bindingOf(item.binding).label : item.idShort
}
