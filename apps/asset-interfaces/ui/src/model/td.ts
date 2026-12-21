// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

/* eslint-disable unicorn/prefer-https -- the binding vocabularies' namespaces use http by specification; they are names, not network URLs. */
import type { AidInterface, AidProperty } from './aid'
import type { FormFields, PropertyFields } from './aid-edit'
import type { BindingId } from './bindings'
import type { JsonObject } from '@basyx/studio-sdk'
import { readAid } from './aid'
import { addInterface, addProperty, addSecurityScheme, removeSecurityScheme, schemeTemplates, setCanSignal, setEndpointSecurity, setEndpointTerm, setInterfaceField, setPropertyFields, setSchemeField } from './aid-edit'
import { bindingOf, bindings, isSparkplug } from './bindings'
import { canAddress, canLabels, canSignals, canTerms } from './can'
import { elementAt } from './references'

// AID interfaces as W3C WoT Thing Descriptions and back. AID maps the TD
// (IDTA 02017): a property definition is a TD property affordance, its form
// a TD form, and the binding terms the TD's prefixed terms (`htv_methodName`
// is `htv:methodName`).

/** The JSON-LD prefixes of the bindings, as TDs declare them in `@context`. */
const namespaces: Partial<Record<BindingId, string>> = {
  can: `${bindingOf('can').semanticIds[0]}/`,
  http: 'http://www.w3.org/2011/http#',
  mqtt: 'http://www.w3.org/2018/wot/mqtt#',
  mtconnect: `${bindingOf('mtconnect').semanticIds[0]}#`,
  ethernetip: `${bindingOf('ethernetip').semanticIds[0]}#`,
  s7: `${bindingOf('s7').semanticIds[0]}#`,
  modbus: 'https://www.w3.org/2019/wot/modbus#',
  opcua: 'http://opcfoundation.org/UA/WoT-Binding/',
  bacnet: 'http://www.w3.org/2022/bacnet#',
}

const tdContext = 'https://www.w3.org/2022/wot/td/v1.1'

/** `htv_methodName` → `htv:methodName`. */
function tdTerm (idShort: string): string {
  return idShort.replace(/^([a-z]+v|s7|mtconnect|enip)_/, '$1:')
}

/** A term's value as JSON: booleans and numbers by the binding's value type. */
function termJson (binding: BindingId | undefined, idShort: string, value: string): unknown {
  const term = binding ? bindingOf(binding).formTerms.find(entry => entry.idShort === idShort) ?? bindingOf(binding).endpointTerms.find(entry => entry.idShort === idShort) : undefined
  if (term?.valueType === 'xs:boolean') {
    return value === 'true'
  }
  if (term && /integer|double|decimal|float|long|int$/i.test(term.valueType) && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return value
}

function numeric (value: string | undefined): number | string | undefined {
  return value !== undefined && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value
}

function currentTarget (base: string): string | undefined {
  const url = URL.parse(base)
  if (!url) {
    return undefined
  }
  url.pathname = `${url.pathname}/current`.replace(/\/+/g, '/')
  return url.href
}

function canSignal (item: AidInterface, property: AidProperty) {
  const terms = canTerms(item, property)
  const signal: JsonObject = {}
  for (const term of terms ?? []) {
    if (term.value !== undefined && term.idShort.startsWith('canv_')) {
      signal[tdTerm(term.idShort)] = termJson('can', term.idShort, term.value)
    }
  }
  const labels = canLabels(terms)
  if (labels.length > 0) {
    signal['canv:enumeratedValues'] = labels.map(({ code, label }) => ({
      'canv:encodedPayload': Number.isSafeInteger(Number(code)) ? Number(code) : code,
      'canv:decodedPayload': label,
    }))
  }
  return signal
}

// A payload key can equal a sibling's idShort. CAN signals have byte
// addresses, so export unique idShorts when keys would drop a signal.
function namedProperties (item: AidInterface, siblings: AidProperty[]): Array<[string, AidProperty]> {
  const names = siblings.map(property => property.key || property.idShort)
  const collision = item.binding === 'can' && new Set(names).size !== names.length
  return siblings.map((property, index) => [collision ? property.idShort : names[index]!, property])
}

function affordance (item: AidInterface, property: AidProperty): JsonObject {
  const result: JsonObject = {}
  const set = (key: string, value: unknown) => {
    if (value !== undefined && value !== '') {
      result[key] = value
    }
  }
  set('title', property.title)
  set('type', property.type)
  set('unit', property.unit)
  set('observable', property.observable)
  set('const', property.constant)
  set('default', property.defaultValue)
  set('minimum', numeric(property.min))
  set('maximum', numeric(property.max))
  const nested = namedProperties(item, property.properties)
  if (nested.length > 0) {
    result.properties = Object.fromEntries(nested.map(([name, child]) => [name, affordance(item, child)]))
  }
  if (property.form) {
    const form: JsonObject = {}
    if (property.form.href) {
      form.href = property.form.href
    } else if (item.binding === 'mtconnect' && item.base) {
      form.href = currentTarget(item.base)
    } else if ((item.binding === 's7' || item.binding === 'ethernetip') && item.base) {
      // TD requires a form target. The AID instead carries the address in terms.
      form.href = item.base
    }
    if (['mtconnect', 'ethernetip', 'can'].includes(item.binding ?? '') && property.form.security.length > 0) {
      form.security = property.form.security
    }
    if (item.binding === 'mtconnect') {
      result.readOnly = true
      // Retain the binding even while the ID is still missing.
      form['mtconnect:dataItemId'] = ''
      form.contentType = 'application/xml'
    } else if (property.form.contentType) {
      form.contentType = property.form.contentType
    } else if (item.binding === 'mqtt' && isSparkplug(item.contentType)) {
      form.contentType = item.contentType
    }
    if (property.form.subprotocol) {
      form.subprotocol = property.form.subprotocol
    }
    for (const term of property.form.terms) {
      if (term.value !== undefined && term.value !== '') {
        form[tdTerm(term.idShort)] = termJson(item.binding, term.idShort, term.value)
      }
    }
    if (item.binding === 'can') {
      if (property.properties.length > 0) {
        form['canv:payloadMapping'] = nested.map(([name, child]) => ({
          'canv:referenceToProperty': name,
          ...canSignal(item, child),
        }))
      } else {
        Object.assign(form, canSignal(item, property))
      }
    }
    result.forms = [form]
  }
  return result
}

export class InvalidCanSignalError extends Error {}

/** An interface as a Thing Description. */
export function toThingDescription (item: AidInterface): JsonObject {
  // A TD has one entry per signal. Never choose between duplicate rows
  // or turn a missing code into zero when serializing a draft.
  if (item.binding === 'can') {
    const invalid = item.properties.flatMap(property => canSignals(property)).find(signal => !canAddress(item, signal))
    if (invalid) {
      throw new InvalidCanSignalError(invalid.path)
    }
  }
  const namespace = item.binding ? namespaces[item.binding] : undefined
  const prefix = item.binding ? bindingOf(item.binding).prefix.replace(/_$/, '') : undefined
  const used = item.security.filter(Boolean)
  const schemes = item.securitySchemes.length > 0 ? item.securitySchemes : [{ name: 'nosec_sc', scheme: 'nosec', path: '', fields: [] }]
  const td: JsonObject = {
    '@context': namespace && prefix ? [tdContext, { [prefix]: namespace }] : [tdContext],
    '@type': 'Thing',
    'title': item.title ?? item.idShort,
  }
  if (item.base) {
    td.base = item.base
  }
  if (item.support) {
    td.support = item.support
  }
  td.securityDefinitions = Object.fromEntries(schemes.map(scheme => [scheme.name, {
    scheme: scheme.scheme ?? 'nosec',
    ...Object.fromEntries(scheme.fields.filter(field => field.value !== undefined && field.value !== '').map(field => [field.idShort, field.value])),
  }]))
  td.security = used.length > 0 ? used : [schemes[0]!.name]
  for (const term of item.endpointTerms) {
    if (term.value !== undefined && term.value !== '') {
      td[tdTerm(term.idShort)] = termJson(item.binding, term.idShort, term.value)
    }
  }
  td.properties = Object.fromEntries(namedProperties(item, item.properties).map(([name, property]) => [name, affordance(item, property)]))
  return td
}

/** A finding of an import, as a text key (`import.<code>`) with parameters. */
export interface ImportNote {
  code: string
  params?: Record<string, string | number>
}

function bindingOfForm (form: JsonObject, base: string | undefined): BindingId | undefined {
  const keys = Object.keys(form)
  if (keys.includes('mtconnect:dataItemId')) {
    return 'mtconnect'
  }
  for (const binding of bindings) {
    const prefix = bindingOf(binding.id).prefix.replace(/_$/, ':')
    if (keys.some(key => key.startsWith(prefix))) {
      return binding.id
    }
  }
  if (keys.some(key => key.startsWith('modbus:'))) {
    return 'modbus'
  }
  if (keys.some(key => key.startsWith('opcua:'))) {
    return 'opcua'
  }
  const href = typeof form.href === 'string' ? form.href : ''
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(href)?.[1] ?? /^([a-z][a-z\d+.-]*):/i.exec(base ?? '')?.[1]
  return scheme ? bindings.find(binding => binding.schemes.includes(scheme.toLowerCase()))?.id : undefined
}

function text (value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value
  }
  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : undefined
}

function fieldsOf (name: string, value: JsonObject): PropertyFields {
  const fields: PropertyFields = {
    title: typeof value.title === 'string' ? value.title : name,
    type: text(value.type),
    unit: text(value.unit),
    observable: typeof value.observable === 'boolean' ? value.observable : undefined,
    constant: text(value.const),
    defaultValue: text(value.default),
    min: text(value.minimum),
    max: text(value.maximum),
  }
  return Object.fromEntries(Object.entries(fields).filter(([, entry]) => entry !== undefined)) as PropertyFields
}

function objects (value: unknown): Array<[string, JsonObject]> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, JsonObject] => typeof entry[1] === 'object' && entry[1] !== null)
    : []
}

/** The TD's terms of a binding (`modv:function`) as AID idShorts (`modv_function`). */
function bindingTerms (binding: BindingId, source: JsonObject): Record<string, string | undefined> {
  const prefix = bindingOf(binding).prefix.replace(/_$/, ':')
  return Object.fromEntries(Object.entries(source)
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, value]) => [`${prefix.slice(0, -1)}_${key.slice(prefix.length)}`, text(value)]))
}

/** The scheme definition names of the binding's template by scheme (`basic` → `basic_sc`, `uav_channelsec` → `opcua_channel_sc`). */
function schemeNames (binding: BindingId): Map<string, string> {
  return new Map(schemeTemplates(binding).map(scheme => [String((scheme.value as JsonObject[]).find(field => field.idShort === 'scheme')?.value), String(scheme.idShort)]))
}

/** Adds the TD's security schemes that AID has to an interface and uses them as the TD does. */
function importSecurity (submodel: JsonObject, path: string, td: JsonObject, binding: BindingId, properties: Array<[string, JsonObject]>) {
  const names = schemeNames(binding)
  const skipped: string[] = []
  const mapped = new Map<string, string>()
  const endpoint = Array.isArray(td.security) ? td.security : [td.security]
  const definitions = objects(td.securityDefinitions)
  if (binding === 'mtconnect') {
    // AID has one entry per scheme. Reserve it for the endpoint first,
    // then for the first supported read that needs it, before unused logins.
    const available = new Map(definitions.map(([name, def]) => [name, names.get(String(def.scheme)) ?? '']))
    const priority = new Map<string, number>()
    for (const name of endpoint) {
      priority.set(String(name), 0)
    }
    for (const [, property] of properties) {
      const selected = mtconnectImport(property, td, available, text(td.base))
      const login = selected.form?.security
      const scalar = ['string', 'number', 'integer', 'boolean'].includes(String(property.type))
      const rank = selected.fallback || !scalar ? 2 : 1
      for (const name of Array.isArray(login) ? login : [login]) {
        if (typeof name === 'string') {
          priority.set(name, Math.min(priority.get(name) ?? 3, rank))
        }
      }
    }
    definitions.sort(([a], [b]) => (priority.get(a) ?? 3) - (priority.get(b) ?? 3))
  }
  for (const [name, definition] of definitions) {
    const target = names.get(String(definition.scheme))
    if (!target) {
      skipped.push(name)
      continue
    }
    if (binding === 'mtconnect' && [...mapped.values()].includes(target)) {
      // Public access has no credential. Basic logins must remain distinct.
      if (target === 'nosec_sc') {
        mapped.set(name, target)
      }
      continue
    }
    addSecurityScheme(submodel, path, target)
    for (const [field, value] of Object.entries(definition)) {
      if (field !== 'scheme' && text(value) !== undefined) {
        setSchemeField(submodel, path, target, field, text(value))
      }
    }
    mapped.set(name, target)
  }
  const security = endpoint.flatMap(name => mapped.get(String(name)) ?? [])
  if (security.length > 0) {
    setEndpointSecurity(submodel, path, security)
    if (![...mapped.values()].includes('nosec_sc')) {
      removeSecurityScheme(submodel, path, 'nosec_sc')
    }
  }
  return { skipped, mapped }
}

function firstForm (property: JsonObject): JsonObject | undefined {
  return Array.isArray(property.forms) ? property.forms[0] as JsonObject | undefined : undefined
}

interface ImportedForm {
  fallback?: boolean
  form?: JsonObject
  security?: string[]
  problem?: string
}

function unsafeCanCodes (signal: JsonObject): boolean {
  const values = signal['canv:enumeratedValues']
  if (values === undefined) {
    return false
  }
  return !Array.isArray(values) || values.length === 0 || values.some(pair => {
    const code = pair?.['canv:encodedPayload']
    return !(typeof code === 'string' || Number.isSafeInteger(code)) || typeof pair?.['canv:decodedPayload'] !== 'string'
  })
}

function canMappingProblem (property: JsonObject, form: JsonObject): string | undefined {
  const children = objects(property.properties)
  if (children.some(([, child]) => child.readOnly === true || child.writeOnly === true || child.forms !== undefined)) {
    return 'canOperation'
  }
  const mapping = form['canv:payloadMapping']
  if (property.type !== 'object') {
    return mapping === undefined && children.length === 0 && !unsafeCanCodes(form) ? undefined : 'canMapping'
  }
  const names = new Set(children.map(([name]) => name))
  if (!Array.isArray(mapping) || mapping.length === 0 || mapping.length !== names.size
    || Object.keys(form).some(key => key.startsWith('canv:') && key !== 'canv:payloadMapping')) {
    return 'canMapping'
  }
  for (const row of mapping) {
    const name = row?.['canv:referenceToProperty']
    if (typeof name !== 'string' || !names.delete(name) || unsafeCanCodes(row)) {
      return 'canMapping'
    }
  }
  return undefined
}

// AID has no direction flag for EtherNet/IP or CAN. Importing a one-way form
// would also offer it in the picker for the opposite operation.
function bidirectionalImport (binding: 'ethernetip' | 'can', property: JsonObject, td: JsonObject, mapped: Map<string, string>): ImportedForm {
  const form = firstForm(property)
  const op = form?.op
  const operations = Array.isArray(op) ? op : [op]
  if (!form || property.readOnly === true || property.writeOnly === true
    || (op !== undefined && !(operations.includes('readproperty') && operations.includes('writeproperty')))) {
    return { problem: binding === 'can' ? 'canOperation' : 'enipOperation' }
  }
  if (binding === 'can') {
    const problem = canMappingProblem(property, form)
    if (problem) {
      return { problem }
    }
  }
  const login = form.security === undefined ? td.security : form.security
  if (login === undefined) {
    return { form }
  }
  const names = Array.isArray(login) ? login : [login]
  if (names.length === 0 || names.some(name => typeof name !== 'string' || mapped.get(name) !== 'nosec_sc')) {
    return { problem: binding === 'can' ? 'canSecurity' : 'enipSecurity' }
  }
  return { form, security: form.security === undefined ? undefined : ['nosec_sc'] }
}

function mtconnectSettings (form: JsonObject, td: JsonObject, mapped: Map<string, string>): ImportedForm {
  const op = form.op
  if (op !== undefined && !(Array.isArray(op) ? op : [op]).includes('readproperty')) {
    return { problem: 'mtconnectOperation' }
  }
  const headers = form['htv:headers']
  if (headers !== undefined && (!Array.isArray(headers) || headers.length > 0)) {
    return { problem: 'mtconnectHeaders' }
  }
  // Never silently fall back to the endpoint login if the form overrides it.
  const login = form.security ?? td.security
  if (login === undefined) {
    return {}
  }
  const names = Array.isArray(login) ? login : [login]
  const schemes = names.flatMap(key => mapped.get(String(key)) ?? [])
  if (schemes.length !== names.length || schemes.length === 0 || schemes.some(name => name !== 'basic_sc' && name !== 'nosec_sc')) {
    return { problem: 'mtconnectSecurity' }
  }
  return form.security === undefined ? {} : { security: schemes }
}

/** Pick a readable form, retaining an invalid address for correction if it is the only choice. */
function mtconnectImport (property: JsonObject, td: JsonObject, mapped: Map<string, string>, base?: string): ImportedForm {
  if (property.writeOnly === true || !Array.isArray(property.forms)) {
    return { problem: 'mtconnectOperation' }
  }
  const target = base && currentTarget(base)
  let fallback: ImportedForm | undefined
  let problem: string | undefined
  for (const form of property.forms) {
    if (!form || typeof form !== 'object' || !('mtconnect:dataItemId' in form)) {
      continue
    }
    const settings = mtconnectSettings(form, td, mapped)
    if (settings.problem) {
      problem ??= settings.problem
      continue
    }
    const candidate = { form, security: settings.security }
    const id = text(form['mtconnect:dataItemId'])
    const method = form['htv:methodName']
    if (id && id === id.trim() && (!method || method === 'GET')
      && (!form.href || (target && URL.parse(form.href, base)?.href === target))) {
      return candidate
    }
    fallback ??= { ...candidate, fallback: true }
  }
  return fallback ?? { problem: problem ?? 'mtconnectOperation' }
}

function rows (value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(row => row && typeof row === 'object') : []
}

function importSignal (submodel: JsonObject, path: string, signal: JsonObject) {
  setCanSignal(submodel, path, bindingTerms('can', signal), rows(signal['canv:enumeratedValues']).map(pair => ({
    code: text(pair['canv:encodedPayload']) ?? '',
    label: text(pair['canv:decodedPayload']) ?? '',
  })))
}

/** Adds a TD property affordance, its form and its nested properties below `parentPath`. */
function importProperty (submodel: JsonObject, binding: BindingId, parentPath: string, name: string, value: JsonObject, base?: string, selected?: ImportedForm): string {
  const form = selected?.form ?? firstForm(value)
  const formFields: FormFields | undefined = form
    ? { href: text(form.href), contentType: text(form.contentType), subprotocol: text(form.subprotocol), terms: bindingTerms(binding, form) }
    : undefined
  if (formFields && selected?.security) {
    formFields.security = selected.security
  }
  if (binding === 'mtconnect' && formFields?.terms) {
    const target = base && currentTarget(base)
    if (target && formFields.href && URL.parse(formFields.href, base)?.href === target) {
      delete formFields.href
    }
    formFields.contentType = 'application/xml'
    formFields.terms.htv_methodName = text(form?.['htv:methodName'])
  }
  if ((binding === 's7' || binding === 'ethernetip') && formFields && formFields.href === base) {
    delete formFields.href
  }
  if (binding === 'mqtt' && formFields?.terms && form?.sparkplug_metric !== undefined) {
    formFields.terms.sparkplug_metric = text(form.sparkplug_metric)
  }
  const path = addProperty(submodel, parentPath, name, fieldsOf(name, value), formFields)
  if (elementAt(submodel, path)?.idShort !== name) {
    // The TD's name is not a valid idShort: AID keeps it as `key`.
    setPropertyFields(submodel, path, { key: name })
  }
  importChildren(submodel, binding, path, value, form)
  return path
}

function importChildren (submodel: JsonObject, binding: BindingId, path: string, value: JsonObject, form?: JsonObject) {
  if (binding === 'can' && form) {
    importSignal(submodel, path, form)
  }
  for (const [childName, child] of objects(value.properties)) {
    const childPath = importProperty(submodel, binding, path, childName, child)
    if (binding === 'can') {
      const row = rows(form?.['canv:payloadMapping']).find(entry => entry['canv:referenceToProperty'] === childName)
      if (row) {
        importSignal(submodel, childPath, row)
      }
    }
  }
}

/** The TD's properties by the binding their first form uses. */
function propertiesByBinding (td: JsonObject, base: string | undefined): Map<BindingId, Array<[string, JsonObject]>> {
  const groups = new Map<BindingId, Array<[string, JsonObject]>>()
  for (const [name, property] of objects(td.properties)) {
    const form = firstForm(property)
    const binding = (form && bindingOfForm(form, base)) ?? bindingOfForm({}, base) ?? 'http'
    groups.set(binding, [...(groups.get(binding) ?? []), [name, property]])
  }
  if (groups.size === 0) {
    const context = td['@context']
    const mtconnect = Array.isArray(context) && context.some(entry => entry?.mtconnect === namespaces.mtconnect)
    const can = Array.isArray(context) && context.some(entry => entry?.canv === namespaces.can)
    groups.set(can ? 'can' : (mtconnect ? 'mtconnect' : bindingOfForm({}, base) ?? 'http'), [])
  }
  return groups
}

/**
 * Adds a Thing Description to an AID draft: one interface per binding its
 * forms use, with title, base, security schemes, the binding's endpoint
 * terms and the properties. Returns the paths of the new interfaces and
 * notes about what was left out.
 */
export function importThingDescription (submodel: JsonObject, td: JsonObject): { interfaces: string[], notes: ImportNote[] } {
  const notes: ImportNote[] = []
  const base = typeof td.base === 'string' ? td.base : undefined
  const title = typeof td.title === 'string' ? td.title : 'Thing'
  const skippedAffordances = [...objects(td.actions), ...objects(td.events)].length
  if (skippedAffordances > 0) {
    notes.push({ code: 'actionsSkipped', params: { count: skippedAffordances } })
  }
  const groups = propertiesByBinding(td, base)
  const baseScheme = /^([a-z][a-z\d+.-]*):/i.exec(base ?? '')?.[1]?.toLowerCase()
  const created: string[] = []
  // Each binding has schemes of its own (OPC UA's uav_*): a scheme is left out only if no interface took it.
  let skipped: string[] | undefined
  for (const [binding, properties] of groups) {
    const ownBase = groups.size === 1 || (baseScheme !== undefined && bindingOf(binding).schemes.includes(baseScheme)) ? base : undefined
    const path = addInterface(submodel, binding, groups.size === 1 ? title : `${title} (${bindingOf(binding).label})`, ownBase)
    created.push(path)
    if (typeof td.support === 'string') {
      setInterfaceField(submodel, path, 'support', td.support)
    }
    for (const [idShort, value] of Object.entries(bindingTerms(binding, td))) {
      setEndpointTerm(submodel, path, idShort, value)
    }
    const { skipped: skippedHere, mapped } = importSecurity(submodel, path, td, binding, properties)
    skipped = skipped ? skipped.filter(name => skippedHere.includes(name)) : skippedHere
    for (const [name, property] of properties) {
      let selected: ImportedForm | undefined
      if (binding === 'mtconnect') {
        selected = mtconnectImport(property, td, mapped, ownBase)
      } else if (binding === 'ethernetip' || binding === 'can') {
        selected = bidirectionalImport(binding, property, td, mapped)
      }
      if (selected?.problem) {
        notes.push({ code: selected.problem, params: { name } })
        continue
      }
      importProperty(submodel, binding, path, name, property, ownBase, selected)
    }
  }
  notes.push(...(skipped ?? []).map(name => ({ code: 'schemeSkipped', params: { name } })))
  return { interfaces: created, notes }
}

/** The interfaces of an AID draft, read again after changes, by path. */
export function interfaceAt (submodel: JsonObject, path: string): AidInterface | undefined {
  return readAid(submodel).interfaces.find(item => item.path === path)
}
