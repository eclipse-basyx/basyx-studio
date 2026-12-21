// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { BindingId } from './bindings'
import type { CanLabel } from './can'
import type { JsonObject } from '@basyx/studio-sdk'
import { bacnetChild, bacnetNamespace, bacnetTypeId, detectBinding, keepBacnetType } from './aid'
import { bindingOf } from './bindings'
import { childNamed, children, childText, clone, joinPath } from './elements'
import { elementAt, locate, parsePath, referenceOf, referenceTo } from './references'
import { instantiate, interfaceTemplate, newInterface, securityReference, setChildren } from './templates'

// Changes to an Asset Interfaces Description draft, for the editor. Each
// function changes the elements it is about in place and keeps every other
// element, including terms and bindings the app does not know. New elements
// come from the AID 1.2.1 template, so they carry its semantic IDs, and stand
// where the template puts them.

/** An idShort from a name: letters, digits and `_`, starting with a letter. */
export function toIdShort (name: string): string {
  const cleaned = name.trim().replaceAll(/[^\w-]+/g, '_').replaceAll(/_+/g, '_').replace(/^[_-]+|[_-]+$/g, '')
  if (!cleaned) {
    return 'property'
  }
  const named = /^[a-z]/i.test(cleaned) ? cleaned : `p_${cleaned}`
  // AAS 3 idShorts have at least two characters.
  return named.length < 2 ? `${named}_` : named
}

/** An idShort not among the element's children: `name`, `name_2`, … */
export function freeIdShort (parent: JsonObject | undefined, name: string): string {
  const taken = new Set(children(parent).map(child => String(child.idShort ?? '')))
  const stem = toIdShort(name)
  let idShort = stem
  for (let counter = 2; taken.has(idShort); counter++) {
    idShort = `${stem}_${counter}`
  }
  return idShort
}

function elementOrThrow (submodel: JsonObject, path: string): JsonObject {
  const element = elementAt(submodel, path)
  if (!element) {
    throw new Error(`No element at ${path}`)
  }
  return element
}

/** The interface an element belongs to: the first segment of its path. */
function interfaceOf (submodel: JsonObject, path: string): JsonObject {
  return elementOrThrow(submodel, String(parsePath(path)[0]))
}

/** The template interface for the binding the interface uses; HTTP's for an unknown one, for the generic parts. */
function templateFor (item: JsonObject): JsonObject {
  return interfaceTemplate(detectBinding(item).binding ?? 'http')
}

/** The template of a top-level property definition (with forms). */
function propertyTemplate (binding: BindingId): JsonObject {
  return children(childNamed(childNamed(interfaceTemplate(binding), 'InteractionMetadata'), 'properties'))[0]!
}

/** The template of a nested property (JSON schema `propertyName`, without forms). */
function nestedTemplate (binding: BindingId): JsonObject {
  return children(childNamed(propertyTemplate(binding), 'properties'))[0]!
}

/**
 * Sets the value of the Property `idShort` below `parent`, creating it from
 * the template parent's child of that name where it is missing, at the
 * template's position; an empty value removes it. A term the template does
 * not have is created with the given semantic ID and value type.
 */
export function setTerm (parent: JsonObject, template: JsonObject | undefined, idShort: string, value: string | undefined, fallback?: { semanticId: string, valueType: string }): void {
  const items = children(parent)
  const existing = items.find(child => child.idShort === idShort)
  if (value === undefined || value === '') {
    if (existing) {
      setChildren(parent, items.filter(child => child !== existing))
    }
    return
  }
  if (existing) {
    existing.value = value
    return
  }
  const source = childNamed(template, idShort)
  const created = source
    ? instantiate(source)
    : { modelType: 'Property', idShort, ...(fallback ? { semanticId: { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: fallback.semanticId }] } } : {}), valueType: fallback?.valueType ?? 'xs:string' }
  created.value = value
  insertInTemplateOrder(parent, template, created)
}

/** Adds a child at the template's position: before the first sibling that comes later in the template. */
function insertInTemplateOrder (parent: JsonObject, template: JsonObject | undefined, element: JsonObject): void {
  const items = children(parent)
  const order = children(template).map(child => String(child.idShort ?? ''))
  const rank = order.indexOf(String(element.idShort))
  const index = rank === -1 ? -1 : items.findIndex(child => order.indexOf(String(child.idShort)) > rank)
  setChildren(parent, index === -1 ? [...items, element] : [...items.slice(0, index), element, ...items.slice(index)])
}

/** Fields of an interface and its endpoint that the editor sets as text. */
export type InterfaceField = 'title' | 'support' | 'base' | 'contentType' | 'protocolVersion'

export function setInterfaceField (submodel: JsonObject, interfacePath: string, field: InterfaceField, value: string | undefined): void {
  const item = elementOrThrow(submodel, interfacePath)
  const template = templateFor(item)
  if (field === 'title' || field === 'support') {
    setTerm(item, template, field, value)
    return
  }
  const endpoint = childNamed(item, 'EndpointMetadata')!
  setTerm(endpoint, childNamed(template, 'EndpointMetadata'), field, value)
}

/** Sets a binding term of the endpoint, e.g. `modv_mostSignificantByte`. */
export function setEndpointTerm (submodel: JsonObject, interfacePath: string, idShort: string, value: string | undefined): void {
  const item = elementOrThrow(submodel, interfacePath)
  const { binding } = detectBinding(item)
  const term = binding ? bindingOf(binding).endpointTerms.find(entry => entry.idShort === idShort) : undefined
  setTerm(childNamed(item, 'EndpointMetadata')!, childNamed(templateFor(item), 'EndpointMetadata'), idShort, value, term)
}

/** Adds an interface for a binding with a free idShort; returns its path. */
export function addInterface (submodel: JsonObject, binding: BindingId, title: string, base?: string): string {
  const idShort = freeIdShort(submodel, `Interface${bindingOf(binding).label.replaceAll(/\W/g, '')}`)
  setChildren(submodel, [...children(submodel), newInterface(String(submodel.id), { binding, idShort, title, base })])
  return idShort
}

/** Removes an element, e.g. an interface or a property. */
export function removeElement (submodel: JsonObject, path: string): void {
  const segments = parsePath(path)
  const last = segments.at(-1)
  if (typeof last === 'number') {
    // An item of a SubmodelElementList, by its position.
    const list = elementOrThrow(submodel, path.slice(0, path.lastIndexOf('[')))
    setChildren(list, children(list).filter((_, index) => index !== last))
    return
  }
  updateCanReferences(submodel, path)
  const parentPath = path.slice(0, path.lastIndexOf(`.${last}`))
  const parent = segments.length === 1 ? submodel : elementOrThrow(submodel, parentPath)
  setChildren(parent, children(parent).filter(child => child.idShort !== last))
}

// Security

/** The security schemes of a binding's template, by definition name (`basic_sc`); OPC UA's add `opcua_channel_sc` and `opcua_authentication_sc`. */
export function schemeTemplates (binding: BindingId = 'http'): JsonObject[] {
  return children(childNamed(childNamed(interfaceTemplate(binding), 'EndpointMetadata'), 'securityDefinitions'))
}

function securityDefinitions (item: JsonObject): JsonObject {
  const endpoint = childNamed(item, 'EndpointMetadata')!
  let definitions = childNamed(endpoint, 'securityDefinitions')
  if (!definitions) {
    definitions = instantiate({ ...childNamed(childNamed(interfaceTemplate('http'), 'EndpointMetadata'), 'securityDefinitions')!, value: [] })
    insertInTemplateOrder(endpoint, childNamed(interfaceTemplate('http'), 'EndpointMetadata'), definitions)
  }
  return definitions
}

/** Adds a security scheme definition from the template (`basic_sc`); returns its name. */
export function addSecurityScheme (submodel: JsonObject, interfacePath: string, name: string): string {
  const item = elementOrThrow(submodel, interfacePath)
  const definitions = securityDefinitions(item)
  const templates = schemeTemplates(detectBinding(item).binding)
  const template = templates.find(scheme => scheme.idShort === name)
  if (!template) {
    throw new Error(`No security scheme ${name} in the template`)
  }
  if (!childNamed(definitions, name)) {
    insertInTemplateOrder(definitions, { modelType: 'SubmodelElementCollection', value: templates }, instantiate(template))
  }
  return name
}

/** Sets a field of a security scheme definition, e.g. `in` of `apikey_sc`. */
export function setSchemeField (submodel: JsonObject, interfacePath: string, name: string, field: string, value: string | undefined): void {
  const item = elementOrThrow(submodel, interfacePath)
  const definition = childNamed(securityDefinitions(item), name)
  if (definition) {
    setTerm(definition, schemeTemplates(detectBinding(item).binding).find(scheme => scheme.idShort === name), field, value)
  }
}

function setSecurityList (list: JsonObject, submodelId: string, interfaceIdShort: string, names: string[]): void {
  const template = children(childNamed(childNamed(interfaceTemplate('http'), 'EndpointMetadata'), 'security'))[0]!
  setChildren(list, names.map(name => {
    const item = instantiate(template)
    item.value = securityReference(submodelId, interfaceIdShort, name)
    return item
  }))
}

/** The schemes the endpoint uses, in order. */
export function setEndpointSecurity (submodel: JsonObject, interfacePath: string, names: string[]): void {
  const item = elementOrThrow(submodel, interfacePath)
  const endpoint = childNamed(item, 'EndpointMetadata')!
  let list = childNamed(endpoint, 'security')
  if (!list) {
    list = instantiate({ ...childNamed(childNamed(interfaceTemplate('http'), 'EndpointMetadata'), 'security')!, value: [] })
    insertInTemplateOrder(endpoint, childNamed(interfaceTemplate('http'), 'EndpointMetadata'), list)
  }
  setSecurityList(list, String(submodel.id), String(item.idShort), names)
}

/** Removes a scheme definition and every reference to it in the interface. */
export function removeSecurityScheme (submodel: JsonObject, interfacePath: string, name: string): void {
  const item = elementOrThrow(submodel, interfacePath)
  const definitions = securityDefinitions(item)
  setChildren(definitions, children(definitions).filter(child => child.idShort !== name))
  const prune = (list: JsonObject | undefined) => {
    if (list) {
      setChildren(list, children(list).filter(entry => {
        const keys = (entry.value as { keys?: Array<{ value: string }> } | undefined)?.keys ?? []
        return keys.at(-1)?.value !== name
      }))
    }
  }
  prune(childNamed(childNamed(item, 'EndpointMetadata'), 'security'))
  const walk = (properties: JsonObject | undefined) => {
    for (const property of children(properties)) {
      prune(childNamed(childNamed(property, 'forms'), 'security'))
    }
  }
  walk(childNamed(childNamed(item, 'InteractionMetadata'), 'properties'))
}

// Properties

/** What the editor sets on a property; `undefined` leaves a field out. */
export interface PropertyFields {
  key?: string
  title?: string
  type?: string
  unit?: string
  observable?: boolean
  constant?: string
  defaultValue?: string
  min?: string
  max?: string
}

/** What the editor sets on a property's form; binding terms by idShort (`mqv_qos`). */
export interface FormFields {
  security?: string[]
  href?: string
  contentType?: string
  subprotocol?: string
  bacnetType?: string | null
  terms?: Record<string, string | undefined>
}

const fieldNames: Record<Exclude<keyof PropertyFields, 'min' | 'max'>, string> = {
  key: 'key',
  title: 'title',
  type: 'type',
  unit: 'unit',
  observable: 'observable',
  constant: 'const',
  defaultValue: 'default',
}

function applyFields (element: JsonObject, template: JsonObject, fields: PropertyFields): void {
  for (const [field, idShort] of Object.entries(fieldNames) as Array<[keyof typeof fieldNames, string]>) {
    if (field in fields) {
      const value = fields[field]
      setTerm(element, template, idShort, typeof value === 'boolean' ? String(value) : value)
    }
  }
  if ('min' in fields || 'max' in fields) {
    const existing = childNamed(element, 'min_max')
    const min = 'min' in fields ? fields.min : (existing?.min as string | undefined)
    const max = 'max' in fields ? fields.max : (existing?.max as string | undefined)
    if (!min && !max) {
      if (existing) {
        setChildren(element, children(element).filter(child => child !== existing))
      }
    } else {
      const range = existing ?? instantiate(childNamed(template, 'min_max')!)
      if (min) {
        range.min = min
      } else {
        delete range.min
      }
      if (max) {
        range.max = max
      } else {
        delete range.max
      }
      if (!existing) {
        insertInTemplateOrder(element, template, range)
      }
    }
  }
}

/** Sets fields of a property (top-level or nested). */
export function setPropertyFields (submodel: JsonObject, propertyPath: string, fields: PropertyFields): void {
  const item = interfaceOf(submodel, propertyPath)
  const binding = detectBinding(item).binding ?? 'http'
  const nested = parsePath(propertyPath).length > 4
  applyFields(elementOrThrow(submodel, propertyPath), nested ? nestedTemplate(binding) : propertyTemplate(binding), fields)
}

/** Sets fields of a top-level property's form, creating the form if it has none. */
export function setFormFields (submodel: JsonObject, propertyPath: string, fields: FormFields): void {
  const item = interfaceOf(submodel, propertyPath)
  const binding = detectBinding(item).binding
  const property = elementOrThrow(submodel, propertyPath)
  const template = propertyTemplate(binding ?? 'http')
  const formTemplate = childNamed(template, 'forms')!
  let form = childNamed(property, 'forms')
  if (!form) {
    form = instantiate({ ...formTemplate, value: [] })
    insertInTemplateOrder(property, template, form)
  }
  for (const field of ['href', 'contentType', 'subprotocol'] as const) {
    if (field in fields) {
      setTerm(form, formTemplate, field, fields[field])
    }
  }
  if (fields.security) {
    let list = childNamed(form, 'security')
    if (!list) {
      list = instantiate({ ...childNamed(formTemplate, 'security')!, value: [] })
      insertInTemplateOrder(form, formTemplate, list)
    }
    setSecurityList(list, String(submodel.id), String(item.idShort), fields.security)
  }
  if (binding === 'bacnet' && fields.bacnetType !== undefined) {
    const name = 'bacv_hasDataType'
    const existing = bacnetChild(form, name)
    if (fields.bacnetType) {
      const type = existing ?? instantiate(childNamed(formTemplate, name)!)
      const other = Array.isArray(type.supplementalSemanticIds) ? type.supplementalSemanticIds.filter(ref => bacnetTypeId(ref) === undefined) : []
      type.supplementalSemanticIds = [...other, { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: bacnetNamespace + fields.bacnetType }] }]
      if (!existing) {
        insertInTemplateOrder(form, formTemplate, type)
      }
    } else if (existing && !keepBacnetType(existing)) {
      setChildren(form, children(form).filter(child => child !== existing))
    }
  }
  for (const [idShort, value] of Object.entries(fields.terms ?? {})) {
    const term = binding ? bindingOf(binding).formTerms.find(entry => entry.idShort === idShort) : undefined
    const existing = binding === 'bacnet' ? bacnetChild(form, idShort) : undefined
    setTerm(form, formTemplate, String(existing?.idShort ?? idShort), value, term)
  }
}

/**
 * Adds a property to an interface (`parentPath` is the interface) or to an
 * object property (nested, without form); returns its path.
 */
export function addProperty (submodel: JsonObject, parentPath: string, name: string, fields: PropertyFields = {}, form?: FormFields): string {
  const item = interfaceOf(submodel, parentPath)
  const binding = detectBinding(item).binding ?? 'http'
  const nested = parsePath(parentPath).length > 1
  let container: JsonObject
  let containerPath: string
  let template: JsonObject
  if (nested) {
    const parent = elementOrThrow(submodel, parentPath)
    const parentTemplate = propertyTemplate(binding)
    container = childNamed(parent, 'properties') ?? (() => {
      const created = instantiate({ ...childNamed(parentTemplate, 'properties')!, value: [] })
      insertInTemplateOrder(parent, parentTemplate, created)
      return created
    })()
    containerPath = joinPath(parentPath, 'properties')
    template = nestedTemplate(binding)
  } else {
    const interaction = childNamed(item, 'InteractionMetadata')!
    const interactionTemplate = childNamed(interfaceTemplate(binding), 'InteractionMetadata')
    container = childNamed(interaction, 'properties') ?? (() => {
      const created = instantiate({ ...childNamed(interactionTemplate, 'properties')!, value: [] })
      insertInTemplateOrder(interaction, interactionTemplate, created)
      return created
    })()
    containerPath = joinPath(joinPath(parentPath, 'InteractionMetadata'), 'properties')
    template = propertyTemplate(binding)
  }
  const idShort = freeIdShort(container, name)
  const element = instantiate({ ...template, value: [] })
  element.idShort = idShort
  setChildren(container, [...children(container), element])
  const path = joinPath(containerPath, idShort)
  // Fields left undefined keep the defaults: the name as title.
  applyFields(element, template, { title: name, ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) })
  if (!nested) {
    setFormFields(submodel, path, form ?? {})
  }
  return path
}

function siblings (submodel: JsonObject, path: string): { container: JsonObject, items: JsonObject[], index: number } {
  const segments = parsePath(path)
  const containerPath = path.slice(0, path.length - String(segments.at(-1)).length - 1)
  const container = elementOrThrow(submodel, containerPath)
  const items = children(container)
  return { container, items, index: items.findIndex(child => child.idShort === segments.at(-1)) }
}

/** Moves a property up (-1) or down (+1) among its siblings. */
export function moveProperty (submodel: JsonObject, path: string, offset: -1 | 1): void {
  const { container, items, index } = siblings(submodel, path)
  const target = index + offset
  if (index === -1 || target < 0 || target >= items.length) {
    return
  }
  const reordered = [...items]
  ;[reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!]
  setChildren(container, reordered)
}

/** Copies a property next to it under a free idShort; returns the copy's path. */
export function duplicateProperty (submodel: JsonObject, path: string): string {
  const { container, items, index } = siblings(submodel, path)
  const copy = clone(items[index]!)
  copy.idShort = freeIdShort(container, String(copy.idShort))
  setChildren(container, [...items.slice(0, index + 1), copy, ...items.slice(index + 1)])
  const next = joinPath(path.slice(0, path.lastIndexOf('.')), String(copy.idShort))
  updateCanReferences(submodel, path, next, true)
  return next
}

/** Renames a property; returns its new path. AIMC references to the old path break. */
export function renameProperty (submodel: JsonObject, path: string, name: string): string {
  const { container, items, index } = siblings(submodel, path)
  const element = items[index]!
  const current = String(element.idShort)
  const idShort = toIdShort(name) === current ? current : freeIdShort(container, name)
  element.idShort = idShort
  const next = `${path.slice(0, path.length - current.length)}${idShort}`
  updateCanReferences(submodel, path, next)
  return next
}

function canReference (submodel: JsonObject, entry: JsonObject): string | undefined {
  const ref = locate(referenceOf(childNamed(entry, 'canv_referenceToProperty')?.value))
  return ref?.submodelId === submodel.id ? ref?.idShortPath : undefined
}

// The mapping stays on the frame when a signal moves or is removed.
function updateCanReferences (submodel: JsonObject, path: string, next?: string, copy = false) {
  if (next === path) {
    return
  }
  const parts = (next ?? path).split('.')
  if (parts.length !== 6 && (parts.length !== 4 || !next)) {
    return
  }
  const form = elementAt(submodel, parts.slice(0, 4).join('.') + '.forms')
  const list = childNamed(form, 'canv_payloadMapping')
  if (!list) {
    return
  }
  const entries = children(list).flatMap(entry => {
    const target = canReference(submodel, entry)
    if (!target || (target !== path && !target.startsWith(path + '.properties.'))) {
      return [entry]
    }
    if (!next) {
      return []
    }
    const duplicate = copy && parts.length === 6
    const row = duplicate ? clone(entry) : entry
    const field = childNamed(row, 'canv_referenceToProperty')!
    // Only the renamed idShort changes. Keep the shell and referredSemanticId.
    const keys = referenceOf(field.value)!.keys
    const submodelIndex = keys[0]?.type === 'AssetAdministrationShell' ? 1 : 0
    const key = keys[submodelIndex + parts.length]
    if (key) {
      key.value = parts.at(-1)!
    }
    return duplicate ? [entry, row] : [row]
  })
  if (entries.length > 0) {
    setChildren(list, entries)
  } else {
    setChildren(form!, children(form).filter(item => item !== list))
  }
}

function ensureList (parent: JsonObject, template: JsonObject, name: string) {
  const source = childNamed(template, name)!
  let list = childNamed(parent, name)
  if (!list) {
    list = instantiate({ ...source, value: [] })
    insertInTemplateOrder(parent, template, list)
  }
  return { list, row: children(source)[0]! }
}

function setCanTerm (parent: JsonObject, template: JsonObject, key: string, value: string | undefined, valueType?: string) {
  setTerm(parent, template, key, value)
  const field = childNamed(parent, key)
  if (field) {
    field.valueType = valueType ?? childNamed(template, key)!.valueType
  }
}

export function setCanSignal (submodel: JsonObject, path: string, terms: Record<string, string | undefined>, labels: CanLabel[] = []) {
  const parts = path.split('.')
  if (parts.length !== 4 && parts.length !== 6) {
    return
  }
  const frame = parts.slice(0, 4).join('.')
  setFormFields(submodel, frame, {})
  let form = elementOrThrow(submodel, frame + '.forms')
  let template = childNamed(propertyTemplate('can'), 'forms')!
  if (parts.length > 4) {
    const { list, row } = ensureList(form, template, 'canv_payloadMapping')
    template = row
    const entry = children(list).find(child => canReference(submodel, child) === path)
    form = entry ?? instantiate({ ...row, value: [] })
    if (!entry) {
      const ref = instantiate(childNamed(row, 'canv_referenceToProperty')!)
      ref.value = referenceTo(submodel, path)
      setChildren(form, [ref])
      setChildren(list, [...children(list), form])
    }
  }
  for (const key of ['canv_offset', 'canv_length', 'canv_valueOffset']) {
    setCanTerm(form, template, key, terms[key])
  }
  const name = 'canv_enumeratedValues'
  if (labels.length === 0) {
    setTerm(form, template, name, undefined)
    return
  }
  const { list, row } = ensureList(form, template, name)
  const existing = new Map(children(list).map(pair => [childText(pair, 'canv_encodedPayload'), pair]))
  setChildren(list, labels.map(({ code, label }) => {
    const pair = existing.get(code) ?? instantiate({ ...row, value: [] })
    existing.delete(code)
    // IDTA 02017 Table 44. The bundled template reverses these types.
    setCanTerm(pair, row, 'canv_encodedPayload', code, 'xs:integer')
    setCanTerm(pair, row, 'canv_decodedPayload', label, 'xs:string')
    return pair
  }))
}
