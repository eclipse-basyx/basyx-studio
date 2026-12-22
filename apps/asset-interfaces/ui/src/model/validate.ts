// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AidForm, AidInterface, AidModel, AidProperty, TermValue } from './aid'
import type { AimcModel, MappingConfiguration } from './aimc'
import type { BindingId } from './bindings'
import type { Reference } from './references'
import type { Resolved } from './resolve'
import { flatProperties, termValue } from './aid'
import { bindingOf, enipTypes, interfaceSemanticId, isExtension, isSparkplug, propertyDefinitionId, s7Sizes } from './bindings'
import { canAddress, canSignals } from './can'
import { joinPath } from './elements'
import { missingInputs, sourcesRead } from './flow'
import { readFlow } from './flow-lua'
import { checkLua, stripLua } from './lua-check'
import { nodeIdOfHref } from './opcua'
import { locate, sameTarget } from './references'
import { canHoldValue } from './resolve'

// Findings about AID and AIMC content: errors make it invalid or keep a Data
// Mapping Processor from running it, warnings point at likely mistakes.
// `code` is the key of the finding's text (`finding.<code>`), `params` fill
// it in.

export interface Finding {
  severity: 'error' | 'warning'
  code: string
  /** The idShortPath the finding is about; `''` for the submodel. */
  path: string
  params?: Record<string, string | number>
}

function addressProblem (item: AidInterface, property: AidProperty, targets?: Set<string>): string | undefined {
  switch (item.binding) {
    case 'mtconnect': {
      return mtconnectReads(item, property) ? undefined : 'mtconnectAddress'
    }
    case 'can':
    case 'ethernetip': {
      const can = item.binding === 'can'
      const address = can ? canAddress(item, property) : enipAddress(item, property)
      if (!address) {
        return can ? 'canAddress' : 'enipAddress'
      }
      return targets?.has(address) ? (can ? 'canLoop' : 'enipLoop') : undefined
    }
    case 's7': {
      return s7Address(item, property) ? undefined : 's7Address'
    }
  }
}

/** Findings about an Asset Interfaces Description. */
export function validateAid (model: AidModel): Finding[] {
  const findings: Finding[] = []
  if (model.version === undefined) {
    findings.push({ severity: 'warning', code: 'aidUnknownVersion', path: '' })
  }
  for (const item of model.interfaces) {
    if (!item.title) {
      findings.push({ severity: 'error', code: 'interfaceTitleMissing', path: item.path })
    }
    if (!item.binding) {
      findings.push({ severity: 'warning', code: 'bindingUnknown', path: item.path })
    } else if (item.declaredBinding && item.declaredBinding !== item.binding) {
      findings.push({
        severity: 'warning',
        code: 'bindingMismatch',
        path: item.path,
        params: { declared: bindingOf(item.declaredBinding).label, used: bindingOf(item.binding).label },
      })
    }
    const defined = new Set(item.securitySchemes.map(scheme => scheme.name))
    const checkSecurity = (names: string[], path: string) => {
      for (const name of names) {
        if (!name) {
          findings.push({ severity: 'error', code: 'securityReferenceInvalid', path })
        } else if (!defined.has(name)) {
          findings.push({ severity: 'error', code: 'securityUndefined', path, params: { name } })
        }
      }
    }
    checkSecurity(item.security, joinPath(item.path, 'EndpointMetadata.security'))
    for (const property of item.properties) {
      if (!property.form) {
        findings.push({ severity: 'error', code: 'formMissing', path: property.path, params: { name: property.idShort } })
        continue
      }
      if (item.binding === 'can') {
        for (const signal of canSignals(property)) {
          if (!canAddress(item, signal)) {
            findings.push({ severity: 'error', code: 'canAddress', path: signal.path })
          }
        }
      } else if (isExtension(item.binding)) {
        const code = addressProblem(item, property)
        if (code) {
          findings.push({ severity: 'error', code, path: property.form.path })
        }
      } else if (!property.form.href) {
        findings.push({ severity: 'error', code: 'hrefMissing', path: property.form.path, params: { name: property.idShort } })
      } else if (item.binding === 'opcua' && !nodeIdOfHref(property.form.href)) {
        findings.push({ severity: 'warning', code: 'opcuaNodeId', path: property.form.path, params: { name: property.idShort } })
      }
      if (item.binding === 'bacnet' || item.binding === 'mqtt') {
        const problem = item.binding === 'mqtt' ? sparkplugProblem : bacnetProblem
        const code = problem(item, property, formWrites(item, property))
        if (code) {
          findings.push({ severity: 'warning', code, path: property.form.path, params: { name: property.idShort } })
        }
      }
      checkSecurity(property.form.security, joinPath(property.form.path, 'security'))
    }
    if (item.binding === 'iolink') {
      findings.push(...iolinkFindings(item))
    }
    const keys = new Map<string, number>()
    for (const property of flatProperties(item.properties)) {
      if (property.key) {
        keys.set(property.key, (keys.get(property.key) ?? 0) + 1)
      }
    }
    for (const [key, count] of keys) {
      if (count > 1) {
        findings.push({ severity: 'warning', code: 'keyDuplicate', path: item.path, params: { key } })
      }
    }
  }
  return findings
}

/** What keeps DataLink from reading or writing the properties of an IO-Link interface, as warnings: the AID itself is valid. */
function iolinkFindings (item: AidInterface): Finding[] {
  const findings: Finding[] = []
  if (item.properties.length > 0 && item.base && !iolinkBase(item.base)) {
    findings.push({ severity: 'warning', code: 'iolinkBase', path: joinPath(item.path, 'EndpointMetadata.base') })
  }
  for (const property of flatProperties(item.properties)) {
    const params = { name: property.idShort, id: property.idShort, type: property.type ?? '—' }
    // A nested property is only read, with its top-level property's form;
    // a top-level one that cannot be read is checked as a target.
    const top = topProperty(item, property)
    // Without a form, formMissing says it all.
    if (!top?.form) {
      continue
    }
    const nested = top.path !== property.path
    const reads = iolinkAccess(top.form, false)
    if (!reads && (nested || !iolinkAccess(top.form, true))) {
      findings.push({ severity: 'warning', code: 'iolinkAccess', path: property.form?.path ?? property.path, params })
    }
    // As a target: also its type and const, apart from the form checked above.
    const code = !nested && !reads ? deviceSinkProblems(item, property).find(entry => entry !== 'deviceSinkForm') : iolinkProblem(item, property)
    // A base that is set gets one warning for the interface; a complex
    // property is read through its nested ones.
    if (code && !(code === 'iolinkBase' && item.base) && !(code === 'iolinkComplex' && property.properties.length > 0)) {
      findings.push({ severity: 'warning', code, path: property.form?.path ?? property.path, params })
    }
  }
  return findings
}

/** What validation of a mapping needs to know about its sources beyond the AIMC content. */
export interface MappingContext {
  /** The binding of a source that is an AID property; `undefined` for other sources or unknown ones. */
  bindingOfSource?: (sourceIndex: number, configuration: MappingConfiguration) => BindingId | undefined
}

/** Whether a Lua script defines the entry point `aimc_main`. */
export function definesEntryPoint (script: string): boolean {
  // A processor calls the global `aimc_main`; a local one is not found.
  const code = stripLua(script)
  return /(?<!\blocal\s+)\bfunction\s+aimc_main\s*\(/.test(code) || /(?<!\blocal\s+)\baimc_main\s*=\s*function\s*\(/.test(code)
}

function duplicates (values: string[]): string[] {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) {
      repeated.add(value)
    }
    seen.add(value)
  }
  return [...repeated]
}

function validateConfiguration (configuration: MappingConfiguration, context: MappingContext): Finding[] {
  const findings: Finding[] = []
  const { path } = configuration
  const sourceIds = configuration.sources.map(source => source.sourceId)
  const sinkIds = configuration.sinks.map(sink => sink.sinkId)
  if (configuration.sources.length === 0) {
    findings.push({ severity: 'error', code: 'sourcesMissing', path })
  }
  if (configuration.sinks.length === 0) {
    findings.push({ severity: 'error', code: 'sinksMissing', path })
  }
  for (const [index, source] of configuration.sources.entries()) {
    const sourcePath = source.path ?? path
    if (!source.sourceId) {
      findings.push({ severity: 'error', code: 'sourceIdMissing', path: sourcePath, params: { index: index + 1 } })
    }
    if (!locate(source.reference)) {
      findings.push({ severity: 'error', code: 'sourceReferenceMissing', path: sourcePath, params: { id: source.sourceId || String(index + 1) } })
    }
    const binding = context.bindingOfSource?.(index, configuration)
    if (binding && bindingOf(binding).delivery === 'poll' && source.pollingInterval === undefined && configuration.defaultPollingInterval === undefined) {
      findings.push({ severity: 'warning', code: 'pollingMissing', path: sourcePath, params: { id: source.sourceId, protocol: bindingOf(binding).label } })
    }
    if (source.pollingInterval !== undefined && source.pollingInterval <= 0) {
      findings.push({ severity: 'error', code: 'pollingInvalid', path: sourcePath, params: { id: source.sourceId } })
    }
  }
  for (const [index, sink] of configuration.sinks.entries()) {
    const sinkPath = sink.path ?? path
    if (!sink.sinkId) {
      findings.push({ severity: 'error', code: 'sinkIdMissing', path: sinkPath, params: { index: index + 1 } })
    }
    if (!locate(sink.reference)) {
      findings.push({ severity: 'error', code: 'sinkReferenceMissing', path: sinkPath, params: { id: sink.sinkId || String(index + 1) } })
    }
  }
  for (const id of duplicates(sourceIds.filter(Boolean))) {
    findings.push({ severity: 'error', code: 'sourceIdDuplicate', path, params: { id } })
  }
  for (const id of duplicates(sinkIds.filter(Boolean))) {
    findings.push({ severity: 'error', code: 'sinkIdDuplicate', path, params: { id } })
  }
  if (configuration.defaultPollingInterval !== undefined && configuration.defaultPollingInterval <= 0) {
    findings.push({ severity: 'error', code: 'pollingInvalid', path, params: { id: 'DefaultPollingInterval' } })
  }
  if (configuration.transformation === undefined) {
    if (configuration.sources.length !== configuration.sinks.length) {
      findings.push({ severity: 'error', code: 'pairCount', path, params: { sources: configuration.sources.length, sinks: configuration.sinks.length } })
    }
    const sinkSet = new Set(sinkIds)
    const sourceSet = new Set(sourceIds)
    for (const id of sourceIds.filter(value => value && !sinkSet.has(value))) {
      findings.push({ severity: 'error', code: 'sourceUnpaired', path, params: { id } })
    }
    for (const id of sinkIds.filter(value => value && !sourceSet.has(value))) {
      findings.push({ severity: 'error', code: 'sinkUnpaired', path, params: { id } })
    }
  } else {
    findings.push(...transformationFindings(configuration.transformation, `${path}.Transformation`, sourceIds, sinkIds))
  }
  return findings
}

/** Findings about a transformation: its entry point, what keeps it from running everywhere, and what its blocks refer to. */
function transformationFindings (script: string, path: string, sourceIds: string[], sinkIds: string[]): Finding[] {
  const findings: Finding[] = []
  if (!definesEntryPoint(script)) {
    findings.push({ severity: 'error', code: 'entryPointMissing', path })
  }
  for (const issue of checkLua(script)) {
    findings.push({ severity: issue.severity, code: issue.severity === 'error' ? 'luaForbidden' : 'luaPortability', path, params: { found: issue.found, line: issue.line } })
  }
  const blocks = readFlow(script)
  if (blocks && !blocks.edited) {
    const known = new Set(sourceIds)
    for (const id of sourcesRead(blocks.graph).filter(id => !known.has(id))) {
      findings.push({ severity: 'error', code: 'blocksUnknownSource', path, params: { id } })
    }
    for (const node of blocks.graph.nodes) {
      if (missingInputs(node).length > 0) {
        findings.push({ severity: 'warning', code: 'blockInputMissing', path, params: { id: node.id } })
      }
    }
    const written = new Set(blocks.graph.outputs.filter(output => output.from).map(output => output.sinkId))
    for (const id of sinkIds.filter(value => value && !written.has(value))) {
      findings.push({ severity: 'warning', code: 'sinkNotWritten', path, params: { id } })
    }
    const targets = new Set(sinkIds)
    for (const id of written) {
      if (!targets.has(id)) {
        findings.push({ severity: 'warning', code: 'blocksUnknownSink', path, params: { id } })
      }
    }
  }
  return findings
}

/** Findings about an Asset Interfaces Mapping Configuration. */
export function validateAimc (model: AimcModel, context: MappingContext = {}): Finding[] {
  const findings: Finding[] = []
  if (model.version === '1.0') {
    findings.push({ severity: 'warning', code: 'aimcVersion1', path: '' })
  } else if (model.version === undefined) {
    findings.push({ severity: 'warning', code: 'aimcUnknownVersion', path: '' })
  }
  for (const configuration of model.configurations) {
    findings.push(...validateConfiguration(configuration, context))
  }
  return findings
}

// Writing to assets (ADR 0064): a sink that is an AID property is a device
// sink. The rules that depend only on the AID and the AIMC are DataLink's
// (its plan compiler); those that depend on its configuration are not
// repeated here and come back as DataLink's findings.

const writableTypes = new Set(['boolean', 'integer', 'number', 'string'])

// As in DataLink, an MQTT href is a topic, independent of the broker's base path.
function sparkplugAddress (base: string, href: string, property: AidProperty): string | undefined {
  const metric = termValue(property.form?.terms ?? [], 'sparkplug_metric')
  if (!metric) {
    return undefined
  }
  const broker = new URL(base)
  // URL.pathname normalizes dot segments, which are literal MQTT topic levels.
  const absolute = /^(?:mqtts?|tcp):\/\/[^/?#]+([^?#]*)/i.exec(href)
  const target = absolute ? new URL(href) : undefined
  const secure = (url: URL) => url.protocol === 'mqtts:'
  const host = (url: URL) => `${url.hostname.toLowerCase()}:${url.port || (secure(url) ? '8883' : '1883')}`
  if (!['mqtt:', 'tcp:', 'mqtts:'].includes(broker.protocol) || !broker.hostname
    || (target && (secure(target) !== secure(broker) || host(target) !== host(broker)))) {
    return undefined
  }
  const topic = (absolute ? decodeURIComponent(absolute[1]!) : href).replace(/^\//, '')
  const verb = termValue(property.form?.terms ?? [], 'mqv_controlPacket') === 'publish' ? 'DCMD' : 'DDATA'
  if (topic.includes('\0') || !/^spBv1\.0\/[^/+#]+\/(?:DDATA|DCMD)\/[^/+#]+\/[^/+#]+$/.test(topic) || topic.split('/', 3)[2] !== verb) {
    return undefined
  }
  // As in DataLink, a broker is the same with and without TLS on the default ports.
  const address = secure(broker) ? host(broker).replace(/:8883$/, ':1883') : host(broker)
  return `mqtt://${address}#${topic}#${metric}`
}

export function sparkplugProblem (item: AidInterface, property: AidProperty, write: boolean): string | undefined {
  const top = property.form ? property : topProperty(item, property)
  const form = top?.form
  const term = (name: string) => termValue(form?.terms ?? [], name)
  if (!isSparkplug(form?.contentType || item.contentType)) {
    return term('sparkplug_metric') ? 'sparkplugMetric' : undefined
  }
  if (!term('sparkplug_metric')?.trim() || top !== property || !writableTypes.has(property.type ?? '')) {
    return 'sparkplugMetric'
  }
  const operation = term('mqv_controlPacket') || 'subscribe'
  if (write ? operation !== 'publish' || Number(term('mqv_qos') || 0) !== 0 || ['true', '1'].includes(term('mqv_retain') ?? '') : operation !== 'subscribe') {
    return 'sparkplugTopic'
  }
  const href = form?.href ?? ''
  try {
    return sparkplugAddress(baseOf(item, href), href, property) ? undefined : 'sparkplugTopic'
  } catch {
    return 'sparkplugTopic'
  }
}

export function mtconnectReads (item: AidInterface, property: AidProperty): boolean {
  const form = property.form
  const base = item.base ?? ''
  if (item.aidVersion !== '1.2' || item.semanticId !== interfaceSemanticId || item.bindingSemanticId !== bindingOf('mtconnect').semanticIds[0]
    || !item.properties.some(entry => entry.path === property.path)
    || property.semanticId !== propertyDefinitionId || !writableTypes.has(property.type ?? '') || !form || form.href
    || form.terms.some(term => term.idShort === 'htv_headers' && term.entries?.length)
    || !/^https?:\/\/[^/?#]+(?:\/[^?#]*)?$/i.test(base) || /[\s\\]|%(?![\da-f]{2})/i.test(base)) {
    return false
  }
  const id = termValue(form.terms, 'mtconnect_dataItemId')
  const method = termValue(form.terms, 'htv_methodName')
  const own = form.security.filter(Boolean)
  const names = own.length > 0 ? own : item.security.filter(Boolean)
  if (!id || id !== id.trim() || (method && method !== 'GET') || names.length === 0
    || names.some(name => !['nosec', 'basic'].includes(item.securitySchemes.find(scheme => scheme.name === name)?.scheme ?? ''))) {
    return false
  }
  try {
    const url = new URL(base)
    return !url.username && !url.password && url.port !== '0' && !/^https?:\/\/[^/]*(?:@|:(?:\/|$))/i.test(base)
  } catch {
    return false
  }
}

function stationBase (base: string, scheme: 's7' | 'enip'): URL | undefined {
  if (!base.toLowerCase().startsWith(`${scheme}:`) || !/^(?:s7|enip):\/\/(?:[\w.-]+|\[[a-f\d:.]+\])(?::\d+)?\/?$/i.test(base)) {
    return undefined
  }
  try {
    const url = new URL(base)
    return url.port === '0' ? undefined : url
  } catch {
    return undefined
  }
}

// URL serializes mapped addresses in hexadecimal. Match DataLink's netip.Unmap.
function stationHost (url: URL, port: string): string {
  const mapped = /^\[::ffff:([a-f\d]+):([a-f\d]+)\]$/.exec(url.hostname)
  if (!mapped) {
    return hostPort(url, port).toLowerCase()
  }
  const bytes = mapped.slice(1).flatMap(word => {
    const n = Number.parseInt(word, 16)
    return [n >> 8, n & 255]
  })
  return `${bytes.join('.')}:${url.port || port}`
}

function scalarType (type: string): string {
  if (type === 'BOOL' || type === 'STRING') {
    return type === 'BOOL' ? 'boolean' : 'string'
  }
  return ['REAL', 'LREAL'].includes(type) ? 'number' : 'integer'
}

// The same limited Logix path syntax and canonical decimal indices as DataLink.
function validTag (tag: string): boolean {
  if (tag.length > 120) {
    return false
  }
  const parts = tag.replace(/^program:[a-z_]\w{0,39}\./i, '').split('.')
  return parts.every(part => {
    const match = /^[a-z_]\w{0,39}(?:\[(\d+(?:,\d+){0,2})\])?$/i.exec(part)
    return match && (!match[1] || match[1].split(',').every(i => String(Number(i)) === i && Number(i) <= 0xFF_FF_FF_FF))
  })
}

export function enipAddress (item: AidInterface, property: AidProperty): string | undefined {
  const form = property.form
  const url = stationBase(item.base ?? '', 'enip')
  if (!url || !form || form.href || item.aidVersion !== '1.2' || item.semanticId !== interfaceSemanticId
    || property.semanticId !== propertyDefinitionId || item.bindingSemanticId !== bindingOf('ethernetip').semanticIds[0]
    || !item.properties.some(entry => entry.path === property.path)) {
    return undefined
  }
  const own = form.security.filter(Boolean)
  const names = own.length > 0 ? own : item.security.filter(Boolean)
  if (names.length === 0 || names.some(name => item.securitySchemes.find(scheme => scheme.name === name)?.scheme !== 'nosec')) {
    return undefined
  }
  const slot = termValue(item.endpointTerms, 'enip_slot') ?? ''
  const term = (name: string) => termValue(form.terms, `enip_${name}`) ?? ''
  const valid = (value: string, max: number, min = 0) => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
  const type = term('type')
  const expected = scalarType(type)
  if ((slot && !valid(slot, 255)) || !enipTypes.includes(type)
    || (property.type !== expected && !(expected === 'integer' && property.type === 'number'))) {
    return undefined
  }
  const route = slot ? `1/${Number(slot)}` : 'direct'
  const base = `enip://${stationHost(url, '44818')}/${route}`
  const tag = term('tag')
  const cls = term('class')
  const instance = term('instance')
  const attribute = term('attribute')
  if (tag) {
    // A one-element operation on the array name starts at element zero.
    const normalized = tag.toLowerCase().replace(/\[0(?:,0){0,2}\]$/, '')
    return !cls && !instance && !attribute && validTag(tag) ? `${base}/tag/${normalized}` : undefined
  }
  return valid(cls, 65_535, 1) && valid(instance, 0xFF_FF_FF_FF) && valid(attribute, 65_535, 1)
    ? `${base}/attribute/${Number(cls)}/${Number(instance)}/${Number(attribute)}`
    : undefined
}

// Canonical start address, shared by read eligibility and duplicate-sink checks.
export function s7Address (item: AidInterface, property: AidProperty): string | undefined {
  const form = property.form
  if (!form || form.href || item.aidVersion !== '1.2' || item.semanticId !== interfaceSemanticId
    || property.semanticId !== propertyDefinitionId || item.bindingSemanticId !== bindingOf('s7').semanticIds[0]) {
    return undefined
  }
  const own = form.security.filter(Boolean)
  const names = own.length > 0 ? own : item.security.filter(Boolean)
  if (names.length === 0 || names.some(name => item.securitySchemes.find(scheme => scheme.name === name)?.scheme !== 'nosec')) {
    return undefined
  }
  const url = stationBase(item.base ?? '', 's7')
  if (!url) {
    return undefined
  }
  const term = (name: string) => termValue(form.terms, `s7_${name}`) ?? ''
  const valid = (value: string, max: number, min = 0) => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
  const rack = termValue(item.endpointTerms, 's7_rack') ?? ''
  const slot = termValue(item.endpointTerms, 's7_slot') ?? ''
  const area = term('area')
  const type = term('type')
  const size = type === 'STRING' ? Number(term('length')) + 2 : s7Sizes[type]
  const expected = scalarType(type)
  if (!valid(rack, 7) || !valid(slot, 31) || !['DB', 'I', 'Q', 'M'].includes(area)
    || (area === 'DB' ? !valid(term('db'), 65_535, 1) : term('db') !== '')
    || (type === 'BOOL' ? !valid(term('bit'), 7) : term('bit') !== '')
    || (type === 'STRING' ? !valid(term('length'), 254, 1) : term('length') !== '')
    || !size || !valid(term('offset'), 2 ** 21 - size)
    || (property.type !== expected && !(expected === 'integer' && property.type === 'number'))) {
    return undefined
  }
  const block = area === 'DB' ? `DB${Number(term('db'))}` : area
  const bit = type === 'BOOL' ? `.${Number(term('bit'))}` : ''
  return `s7://${stationHost(url, '102')}/${Number(rack)}/${Number(slot)}/${block}/${Number(term('offset'))}${bit}`
}

const modbusWriteFunctions = new Set(['writeSingleCoil', 'writeMultipleCoils', 'writeSingleHoldingRegister', 'writeMultipleHoldingRegisters'])

// Canonicalize common equipment and point names alongside the numeric
// identifiers. DataLink has the full BACnet identifier registry.
const objectNames = new Map([
  ['analog-input', 0], ['analog-output', 1], ['analog-value', 2],
  ['binary-input', 3], ['binary-output', 4], ['binary-value', 5],
  ['device', 8], ['multi-state-input', 13], ['multi-state-output', 14], ['multi-state-value', 19],
])
const propertyNames = new Map([['present-value', 85], ['object-name', 77], ['description', 28], ['units', 117], ['status-flags', 111]])

function bacnetAddress (base: string, href: string): string | undefined {
  const match = /^bacnet:\/\/([\w.-]+)(?::(\d+))?\/?$/i.exec(base)
  const target = /^(?:bacnet:\/\/([\w.-]+)(?::(\d+))?\/|\/?)([a-z][\w-]*|\d+),(\d+)\/([a-z][\w-]*|\d+)(?:\/(\d+))?$/.exec(href.replace(/^bacnet:/i, 'bacnet:'))
  if (!match || !target) {
    return undefined
  }
  const host = match[1]!.toLowerCase()
  const port = Number(match[2] ?? 47_808)
  if (!port || port > 65_535 || (/^\d+$/.test(host) && Number(host) > 4_194_302)
    || ((host === '.this' || /^\d+$/.test(host)) && match[2])
    || (target[1] && (target[1].toLowerCase() !== host || Number(target[2] ?? 47_808) !== port))) {
    return undefined
  }
  const id = (text: string, names: Map<string, number>) => /^\d+$/.test(text) ? Number(text) : (names.get(text) ?? text)
  const object = id(target[3]!, objectNames)
  const instance = Number(target[4])
  const property = id(target[5]!, propertyNames)
  const index = target[6] === undefined ? undefined : Number(target[6])
  if (Number(object) > 1023 || instance > 4_194_302 || Number(property) > 4_194_303 || (index !== undefined && index > 4_294_967_294)) {
    return undefined
  }
  return `bacnet://${host.replace(/\.$/, '')}:${port}/${object},${instance}/${property}${index === undefined ? '' : `/${index}`}`
}

function bacnetService (property: AidProperty): string {
  return (termValue(property.form?.terms ?? [], 'bacv_useService') ?? '').replace(/^bacv:/, '')
}

export function pushesChanges (binding: BindingId, property: AidProperty): boolean {
  return bindingOf(binding).delivery === 'push' || (binding === 'bacnet' && bacnetService(property) === 'SubscribeCOV')
}

function bacnetMapFits (entries: TermValue[][], type: string): boolean {
  const codes = new Set<number>()
  const meanings = new Set<string | number | boolean>()
  for (const entry of entries) {
    const code = termValue(entry, 'bacv_hasProtocolVal') ?? ''
    const text = termValue(entry, 'bacv_hasLogicalVal')
    if (!/^\d+$/.test(code) || Number(code) > 4_294_967_295 || text === undefined) {
      return false
    }
    codes.add(Number(code))
    if (type === 'string') {
      meanings.add(text)
    } else if (type === 'boolean' && ['0', '1', 'true', 'false'].includes(text)) {
      meanings.add(text === 'true' || text === '1')
    } else if (type !== 'boolean' && /^[+-]?\d+$/.test(text) && Number.isSafeInteger(Number(text))) {
      meanings.add(Number(text))
    } else {
      return false
    }
  }
  return entries.length > 0 && codes.size === entries.length && meanings.size === entries.length
}

export function bacnetProblem (item: AidInterface, property: AidProperty, write: boolean): string | undefined {
  if (item.aidVersion !== '1.2' || item.semanticId !== interfaceSemanticId || property.semanticId !== propertyDefinitionId
    || item.bindingSemanticId !== bindingOf('bacnet').semanticIds[0]) {
    return 'bacnetInterface'
  }
  const form = property.form
  const href = form?.href ?? ''
  const address = bacnetAddress(baseOf(item, href), href)
  if (!form || !address) {
    return 'bacnetAddress'
  }
  const own = form.security.filter(Boolean)
  const names = own.length > 0 ? own : item.security.filter(Boolean)
  if (names.length === 0 || names.some(name => item.securitySchemes.find(scheme => scheme.name === name)?.scheme !== 'nosec')) {
    return 'bacnetSecurity'
  }
  const service = bacnetService(property)
  if (write ? service !== 'WriteProperty' : !['', 'ReadProperty', 'SubscribeCOV'].includes(service)) {
    return 'bacnetService'
  }
  if (service === 'SubscribeCOV' && !/\/[a-z0-9-]+,\d+\/85$/.test(address)) {
    return 'bacnetService'
  }
  return bacnetTypeProblem(property, form, write)
}

function bacnetTypeProblem (property: AidProperty, form: AidForm, write: boolean): string | undefined {
  const type = property.type ?? ''
  const dt = form.terms.find(term => term.idShort === 'bacv_hasDataType')
  if (!writableTypes.has(type) || (write && property.constant)) {
    return 'bacnetType'
  }
  if (!dt && !write) {
    return undefined
  }
  if (dt?.bacnetTypes?.length !== 1) {
    return 'bacnetType'
  }
  const wire = dt.bacnetTypes[0]
  if (dt.valueMap) {
    return wire === 'Enumerated' && bacnetMapFits(dt.valueMap, type) ? undefined : 'bacnetMap'
  }
  switch (wire) {
    case 'Boolean': { return type === 'boolean' ? undefined : 'bacnetType'
    }
    case 'String': { return type === 'string' ? undefined : 'bacnetType'
    }
    case 'Double':
    case 'Real': { return type === 'number' ? undefined : 'bacnetType'
    }
    case 'Enumerated':
    case 'Unsigned':
    case 'Signed': { return ['integer', 'number'].includes(type) ? undefined : 'bacnetType'
    }
    default: { return 'bacnetType'
    }
  }
}

/** The form's `snmpv_pduType` without its `snmpv:` prefix, as DataLink matches it; `''` without one. */
function snmpPduType (property: AidProperty): string {
  return (property.form ? termValue(property.form.terms, 'snmpv_pduType') ?? '' : '').replace(/^snmpv:/, '')
}

/** Whether DataLink speaks the property's SNMP version: the form's `snmpv_version`, else the endpoint's `protocolVersion`, is SNMPv1 or SNMPv2c, or neither is set. */
function snmpVersionSupported (item: AidInterface, property: AidProperty): boolean {
  const version = (property.form ? termValue(property.form.terms, 'snmpv_version') : undefined) || item.protocolVersion || ''
  return ['', 'snmpv1', 'snmpv2c'].includes(version.toLowerCase().replace(/^snmpv:/, ''))
}

/** Whether DataLink reads a top-level SNMP property: a scalar or untyped value, SNMPv1 or SNMPv2c, and a GET. */
export function snmpReads (item: AidInterface, property: AidProperty): boolean {
  const pdu = snmpPduType(property)
  return ['', 'integer', 'number', 'string'].includes(property.type ?? '') && snmpVersionSupported(item, property) && (!pdu || pdu === 'GetRequestPDU')
}

// IO-Link (AID 1.2, 2.24.6) through the REST API of the device's IO-Link
// master, as DataLink resolves it (resolveIOLink and iolinkField of its
// aid package).

/** The iolv_type names DataLink takes, without case: the kind and the size in bytes, 0 for a size from the lengths or the payload. */
const iolinkTypes: Record<string, [kind: 'boolean' | 'uint' | 'int' | 'float32' | 'string', size: number]> = {
  boolean: ['boolean', 0], booleant: ['boolean', 0],
  uint8: ['uint', 1], uint16: ['uint', 2], uint32: ['uint', 4], uint64: ['uint', 8],
  uinteger8: ['uint', 1], uinteger16: ['uint', 2], uinteger32: ['uint', 4], uinteger64: ['uint', 8], uintegert: ['uint', 0],
  int8: ['int', 1], int16: ['int', 2], int32: ['int', 4], int64: ['int', 8],
  integer8: ['int', 1], integer16: ['int', 2], integer32: ['int', 4], integer64: ['int', 8], integert: ['int', 0],
  float32: ['float32', 4], float32t: ['float32', 4],
  string: ['string', 0], stringt: ['string', 0],
}

/** A device's process data or a parameter in the master's API, with an optional `/value`: the device, and the parameter if it is one. */
const iolinkResource = /^(.*\/devices\/[^/]+)(?:\/processdata(?:\/getdata)?(?:\/value)?|(\/parameters\/[^/]+(?:\/subindices\/[^/]+)?)(?:\/value)?)?$/

/** The top-level property that is or holds the property, whose form reads and writes it. */
function topProperty (item: AidInterface, property: AidProperty): AidProperty | undefined {
  return item.properties.find(entry => flatProperties([entry]).some(nested => nested.path === property.path))
}

/** Whether `iolv_method` and `iolv_accessRights` (R if not set, without case) let DataLink read with GET, or write with POST. */
function iolinkAccess (form: AidForm, write: boolean): boolean {
  const method = termValue(form.terms, 'iolv_method') ?? ''
  const access = (termValue(form.terms, 'iolv_accessRights') || 'R').toUpperCase()
  return write
    ? ['', 'POST'].includes(method) && ['W', 'WO', 'RW'].includes(access)
    : ['', 'GET'].includes(method) && ['R', 'RO', 'RW'].includes(access)
}

/** The interface's base, else the scheme and host of an absolute href without its user, since `base` is optional in AID 1.2. */
function baseOf (item: AidInterface, href: string): string {
  const absolute = /^([a-z][a-z\d+.-]*):\/\/(?:[^/?#]*@)?([^/?#]+)/i.exec(href)
  return item.base || (absolute ? `${absolute[1]}://${absolute[2]}/` : '')
}

/** Whether the base is the master's REST API: `iolink.http` or `iolink.https` with a host. */
function iolinkBase (base: string): boolean {
  return /^iolink\.https?:\/\/[^/?#]/i.test(base)
}

/** Whether the href, resolved against the base, names a device or a parameter of the base's master, without a query or fragment, which DataLink sets itself. */
function iolinkHref (base: string, href: string): boolean {
  if (/\?[^#]|#./.test(href)) {
    return false
  }
  try {
    const http = new URL(base.replace(/^iolink\./i, ''))
    let path = href
    if (/^[a-z][a-z\d+.-]*:/i.test(href)) {
      // Only the path of an absolute href at the base's master counts.
      const master = new URL(base)
      const absolute = new URL(href)
      if (absolute.protocol.toLowerCase() !== master.protocol.toLowerCase() || absolute.host.toLowerCase() !== master.host.toLowerCase()) {
        return false
      }
      path = absolute.pathname
    }
    const resolved = new URL(path, http)
    return resolved.host === http.host && iolinkResource.test(resolved.pathname)
  } catch {
    return false
  }
}

/**
 * An encoded payload as DataLink takes it, with Go's ParseInt: a decimal
 * integer, else a literal of Go with 0x, 0o, 0 or 0b and `_` between
 * digits; `undefined` for other text or beyond 64 bits.
 */
function iolinkNumber (text: string): bigint | undefined {
  const match = /^([+-]?)(?:(\d+|[1-9](?:_?\d)*)|0x((?:_?[\da-f])+)|0o?((?:_?[0-7])+)|0b((?:_?[01])+))$/i.exec(text.trim())
  if (!match) {
    return undefined
  }
  const [, sign, decimal, hex, octal, binary] = match
  const digits = decimal ?? (hex ? `0x${hex}` : (octal ? `0o${octal}` : `0b${binary}`))
  const number = BigInt(digits.replaceAll('_', '')) * (sign === '-' ? -1n : 1n)
  return number >= -(2n ** 63n) && number < 2n ** 63n ? number : undefined
}

interface IolinkField {
  kind: 'boolean' | 'uint' | 'int' | 'float32' | 'string'
  /** The field is part of the payload: it has a byte offset or a bit length. */
  part: boolean
  enumerated: boolean
}

type IolinkCounts = Record<'byteOffset' | 'byteLength' | 'bitOffset' | 'bitLength', number>

/** Whether the bytes and bits select a datapoint of the kind and size; `bits` tells that a bit term is set, also to 0. */
function iolinkLayoutFits (kind: IolinkField['kind'], size: number, counts: IolinkCounts, bits: boolean): boolean {
  const { byteOffset, byteLength, bitOffset, bitLength } = counts
  const integer = kind === 'uint' || kind === 'int'
  const width = byteLength || size
  return !((byteLength && size && byteLength !== size)
    || (bits && kind !== 'boolean' && !integer)
    // Else the field would run to the end of the payload.
    || (byteOffset && !byteLength && !size && kind !== 'string')
    || (bits && !bitLength && kind !== 'boolean')
    || (kind === 'boolean' && bits && bitLength > 1)
    || bitLength > 64
    || (width && bitOffset + bitLength > 8 * width)
    || (integer && !size && !bitLength && (!byteLength || byteLength > 8))
    || (kind === 'boolean' && !bitLength && byteLength > 8))
}

/** The texts of `iolv_enumeratedValues` by number; `undefined` if an entry is no number with a text, or a number or text is there twice, which writes could not encode. */
function iolinkMeanings (terms: TermValue[]): Map<bigint, string> | undefined {
  const meanings = new Map<bigint, string>()
  for (const entry of terms.find(term => term.idShort === 'iolv_enumeratedValues')?.entries ?? []) {
    const encoded = iolinkNumber(termValue(entry, 'iolv_encodedPayload') ?? '')
    const decoded = termValue(entry, 'iolv_decodedPayload') ?? ''
    if (encoded === undefined || !decoded || (meanings.get(encoded) ?? decoded) !== decoded || [...meanings].some(([number, text]) => number !== encoded && text === decoded)) {
      return undefined
    }
    meanings.set(encoded, decoded)
  }
  return meanings
}

/** Where a datapoint is in the payload and how it is encoded, from `iolv_type`, the byte and bit terms and `iolv_enumeratedValues`; a finding code if DataLink cannot decode it. */
function iolinkField (terms: TermValue[]): IolinkField | string {
  const type = (termValue(terms, 'iolv_type') ?? '').toLowerCase()
  const found = Object.hasOwn(iolinkTypes, type) ? iolinkTypes[type] : undefined
  if (!found) {
    return 'iolinkType'
  }
  const [kind, size] = found
  const counts: IolinkCounts = { byteOffset: 0, byteLength: 0, bitOffset: 0, bitLength: 0 }
  let bits = false
  for (const name of Object.keys(counts) as Array<keyof IolinkCounts>) {
    const text = termValue(terms, `iolv_${name}`) ?? ''
    if (!text) {
      continue
    }
    bits ||= name.startsWith('bit')
    if (!/^[+-]?\d+$/.test(text) || Number(text) < 0 || Number(text) > 65_536) {
      return 'iolinkLayout'
    }
    counts[name] = Number(text)
  }
  // A boolean of a bit term is one bit.
  if (kind === 'boolean' && bits && counts.bitLength === 0) {
    counts.bitLength = 1
  }
  if (!iolinkLayoutFits(kind, size, counts, bits)) {
    return 'iolinkLayout'
  }
  const meanings = iolinkMeanings(terms)
  if (!meanings || (meanings.size > 0 && kind !== 'uint' && kind !== 'int')) {
    return 'iolinkEnum'
  }
  return { kind, part: counts.byteOffset !== 0 || counts.bitLength !== 0, enumerated: meanings.size > 0 }
}

/**
 * Why DataLink cannot read or write an IO-Link property, its own or a
 * nested one, apart from the method and access rights, as a finding code;
 * `undefined` if it can, or if its top-level property has no form. A
 * nested property is placed by the entry of the form's
 * `iolv_payloadMapping` whose reference ends with its path from the
 * top-level property on. `write` adds that a target covers the whole
 * payload.
 */
export function iolinkProblem (item: AidInterface, property: AidProperty, write = false): string | undefined {
  const top = topProperty(item, property)
  if (!top?.form) {
    return undefined
  }
  let terms = top.form.terms
  if (top.path !== property.path) {
    const path = [top.idShort, ...property.path.slice(top.path.length + 1).split('.')]
    const entry = terms.find(term => term.idShort === 'iolv_payloadMapping')?.entries?.find(fields => {
      const keys = fields.find(term => term.idShort === 'iolv_referenceToProperty')?.keys ?? []
      return keys.length >= path.length && keys.slice(-path.length).every((key, index) => key === path[index])
    })
    if (!entry) {
      return 'iolinkPayloadMapping'
    }
    terms = entry
  } else if ((termValue(terms, 'iolv_type') ?? '').toLowerCase() === 'complex') {
    return 'iolinkComplex'
  }
  const field = iolinkField(terms)
  if (typeof field === 'string') {
    return field
  }
  if (write && field.part) {
    return 'deviceSinkIolinkPart'
  }
  const types = field.kind === 'string' || field.enumerated ? ['string'] : (field.kind === 'boolean' ? ['boolean'] : ['number', 'integer'])
  if (property.type && !types.includes(property.type)) {
    return 'iolinkPropertyType'
  }
  if (top.form.terms.some(term => term.idShort === 'iolv_referenceToCondition' && term.keys)) {
    return 'iolinkCondition'
  }
  const href = top.form.href ?? ''
  const base = baseOf(item, href)
  if (!iolinkBase(base)) {
    return 'iolinkBase'
  }
  return iolinkHref(base, href) ? undefined : 'iolinkHref'
}

/** Whether DataLink reads an IO-Link property, its own or a nested one: with GET and read access rights, and a datapoint it decodes. */
export function iolinkReads (item: AidInterface, property: AidProperty): boolean {
  const top = topProperty(item, property)
  return top?.form !== undefined && iolinkAccess(top.form, false) && !iolinkProblem(item, property)
}

/** Whether a property's form writes: HTTP PUT, POST or PATCH, MQTT publish, a Modbus write, OPC UA, an SNMP SET, or an IO-Link POST. */
export function formWrites (item: AidInterface, property: AidProperty): boolean {
  const term = (idShort: string) => (property.form ? termValue(property.form.terms, idShort) : undefined)
  switch (item.binding) {
    case 'http': {
      return ['PUT', 'POST', 'PATCH'].includes(term('htv_methodName') ?? '')
    }
    case 'mqtt': {
      return term('mqv_controlPacket') === 'publish'
    }
    case 'modbus': {
      // modv_function decides where it is set.
      const modbusFunction = term('modv_function')
      return modbusFunction ? modbusWriteFunctions.has(modbusFunction) : ['Coil', 'HoldingRegister'].includes(term('modv_entity') ?? '')
    }
    case 'can': {
      return !!canAddress(item, property)
    }
    case 'ethernetip':
    case 's7':
    case 'opcua': {
      return property.form !== undefined
    }
    case 'bacnet': {
      return bacnetService(property) === 'WriteProperty'
    }
    case 'snmp': {
      const pdu = snmpPduType(property)
      return property.form !== undefined && (!pdu || pdu === 'SetRequestPDU')
    }
    case 'iolink': {
      return property.form !== undefined && iolinkAccess(property.form, true)
    }
    default: {
      return false
    }
  }
}

/**
 * How many coils or registers a Modbus property takes, as DataLink counts
 * them: the href's quantity, else by modv_type.
 */
function modbusCount (property: AidProperty): number {
  const term = (idShort: string) => (property.form ? termValue(property.form.terms, idShort) : undefined)
  const quantity = Number(/[?&]quantity=(\d+)/.exec(property.form?.href ?? '')?.[1] ?? 0)
  if (['writeSingleCoil', 'writeMultipleCoils'].includes(term('modv_function') ?? '') || term('modv_entity') === 'Coil') {
    return Math.max(quantity, 1)
  }
  const type = (term('modv_type') ?? '').replace(/^xsd?:/, '')
  const registers: Record<string, number> = { boolean: 1, short: 1, unsignedShort: 1, int: 2, unsignedInt: 2, float: 2, long: 4, unsignedLong: 4, double: 4, decimal: 2 }
  return quantity || (registers[type] ?? 1)
}

/** Why an AID property cannot be a device sink, as finding codes; none if it can. */
export function deviceSinkProblems (item: AidInterface, property: AidProperty): string[] {
  if (item.binding === 'mtconnect') {
    return ['mtconnectReadOnly']
  }
  if (item.binding === 'can') {
    return canSinkProblems(item, property)
  }
  if (!item.properties.some(entry => entry.path === property.path)) {
    return ['deviceSinkNested']
  }
  const term = (idShort: string) => (property.form ? termValue(property.form.terms, idShort) ?? '' : '')
  const sparkplug = item.binding === 'mqtt' && sparkplugProblem(item, property, true)
  const bacnet = item.binding === 'bacnet' && bacnetProblem(item, property, true)
  const several = item.binding === 'modbus' && modbusCount(property) > 1
  const single = several && term('modv_function').startsWith('writeSingle')
  return [
    ...(writableTypes.has(property.type ?? '') ? [] : ['deviceSinkType']),
    ...(property.constant ? ['deviceSinkConst'] : []),
    ...(item.binding === 'ethernetip' && !enipAddress(item, property) ? ['enipAddress'] : []),
    ...(item.binding === 's7' && !s7Address(item, property) ? ['s7Address'] : []),
    ...(bacnet ? [bacnet] : []),
    ...(sparkplug ? [sparkplug] : []),
    ...(item.binding === 'bacnet' || formWrites(item, property) ? [] : ['deviceSinkForm']),
    // writeSingleCoil and writeSingleHoldingRegister write one coil or register.
    ...(single ? ['deviceSinkSingle'] : []),
    // A value is one coil, or one register without modv_type, as in DataLink.
    ...(several && !single && (/Coil/.test(term('modv_function')) || term('modv_entity') === 'Coil' || !term('modv_type')) ? ['deviceSinkOneValue'] : []),
    // SNMP has no boolean type, and DataLink speaks no SNMPv3.
    ...(item.binding === 'snmp' && property.type === 'boolean' ? ['deviceSinkSnmpType'] : []),
    ...(item.binding === 'snmp' && !snmpVersionSupported(item, property) ? ['deviceSinkSnmpVersion'] : []),
    // An IO-Link datapoint DataLink cannot encode, or one inside a larger payload.
    ...(item.binding === 'iolink' && iolinkProblem(item, property, true) ? [iolinkProblem(item, property, true)!] : []),
  ]
}

/** A URL's host and port, with the binding's default port. */
function hostPort (url: URL, port: string): string {
  return url.port ? url.host : `${url.hostname}:${port}`
}

// Each binding's address of a device sink as DataLink's plan compiler names
// it (`node`), from the interface's base and the form's href; `undefined`
// where DataLink would not take them.

/** modbus://host:port/unit/table/address, the host as the href writes it. */
function modbusAddress (base: string, href: string, property: AidProperty): string | undefined {
  const at = new URL(base)
  const target = new URL(href, at)
  const [, unit, address] = /^\/*(\d+)\/(\d+)\/*$/.exec(target.pathname) ?? []
  if (!['modbus+tcp:', 'modbus:'].includes(at.protocol) || target.protocol !== at.protocol || target.host.toLowerCase() !== at.host.toLowerCase()
    || !unit || !address || Number(unit) > 255 || Number(address) > 65_535) {
    return undefined
  }
  const term = (idShort: string) => termValue(property.form!.terms, idShort) ?? ''
  const coil = ['writeSingleCoil', 'writeMultipleCoils'].includes(term('modv_function')) || (!term('modv_function') && term('modv_entity') === 'Coil')
  return `modbus://${hostPort(target, '502')}/${Number(unit)}/${coil ? 'coil' : 'holding'}/${Number(address)}`
}

/** The endpoint, its host in lower case, and the node ID as written. */
function opcuaAddress (base: string, href: string): string | undefined {
  const at = new URL(base)
  const target = new URL(href, at)
  const id = /^\?id=([^&]+)$/.exec(target.search)?.[1]
  if (at.protocol !== 'opc.tcp:' || target.protocol !== at.protocol || hostPort(target, '4840').toLowerCase() !== hostPort(at, '4840').toLowerCase()
    || target.hash || href.endsWith('#') || !id || !nodeIdOfHref(href)) {
    return undefined
  }
  // The binding's `?id=` and `/?id=` name a node of the base's server.
  const server = /^\/?\?/.test(href) ? at : target
  return `opc.tcp://${hostPort(server, '4840').toLowerCase()}${server.pathname.replace(/\/$/, '')}#${decodeURIComponent(id)}`
}

/** snmp://host:port/OID, the agent as the base writes it. */
function snmpAddress (base: string, href: string): string | undefined {
  const at = new URL(base)
  const url = /^[a-z][a-z\d+.-]*:/i.test(href) ? new URL(href) : undefined
  if (at.protocol !== 'snmp:' || (url && (url.protocol !== 'snmp:' || hostPort(url, '161').toLowerCase() !== hostPort(at, '161').toLowerCase()))) {
    return undefined
  }
  const oid = (url?.pathname ?? href).replace(/^\/*\.?/, '')
  return /^\d+(?:\.\d+)+$/.test(oid) ? `snmp://${hostPort(at, '161')}/${oid}` : undefined
}

/** The URL DataLink posts to: a parameter's value, or the output process data. */
function iolinkAddress (base: string, href: string): string | undefined {
  const master = /^iolink\.(https?):\/\/([^/?#]+)/i.exec(base)
  const path = new URL(/^[a-z][a-z\d+.-]*:/i.test(href) ? new URL(href).pathname : href, base.replace(/^iolink\./i, '')).pathname
  const [, device, parameter] = iolinkResource.exec(path) ?? []
  return master && device ? `${master[1]!.toLowerCase()}://${master[2]}${device}${parameter ?? '/processdata'}/value` : undefined
}

const deviceAddresses: Partial<Record<BindingId, (base: string, href: string, property: AidProperty) => string | undefined>> = {
  modbus: modbusAddress,
  opcua: opcuaAddress,
  bacnet: bacnetAddress,
  mqtt: sparkplugAddress,
  snmp: snmpAddress,
  iolink: iolinkAddress,
}

/**
 * Where a device sink writes, as DataLink names it to find two sinks of one
 * mapping that write the same place: a Modbus coil or register, an OPC UA
 * node, an SNMP object or an IO-Link datapoint by its address on the device.
 * `undefined` for HTTP and ordinary MQTT, which it compares by AID property, and for
 * a sink it does not take.
 */
function deviceAddress (item: AidInterface, property: AidProperty): string | undefined {
  const href = property.form?.href ?? ''
  if (item.binding === 'can') {
    return canAddress(item, property)
  }
  if (item.binding === 'ethernetip') {
    return enipAddress(item, property)
  }
  if (item.binding === 's7') {
    return s7Address(item, property)
  }
  const address = item.binding && deviceAddresses[item.binding]
  // IO-Link alone takes a form without href, which names the base's device.
  if (!address || (!href && item.binding !== 'iolink') || deviceSinkProblems(item, property).length > 0) {
    return undefined
  }
  try {
    return address(baseOf(item, href), href, property)
  } catch {
    return undefined
  }
}

/** Whether a property is written over OPC UA without channel security: no `uav_channelsec` scheme, or security mode None. */
export function insecureOpcUa (item: AidInterface, property: AidProperty): boolean {
  if (item.binding !== 'opcua') {
    return false
  }
  // The form's security, else the endpoint's, as DataLink takes it.
  const own = property.form?.security.filter(Boolean) ?? []
  const names = own.length > 0 ? own : item.security.filter(Boolean)
  const channel = item.securitySchemes.find(scheme => names.includes(scheme.name) && scheme.scheme === 'uav_channelsec')
  const mode = channel ? termValue(channel.fields, 'uav_securityMode') : undefined
  return !channel || mode?.trim().toLowerCase().replace(/^uav:/, '') === 'none'
}

/** Whether a mapping writes to assets: a sink is an AID property. */
export function writesToDevices (configuration: MappingConfiguration, resolve: (reference: Reference | null) => Resolved): boolean {
  return configuration.sinks.some(sink => resolve(sink.reference).aid !== undefined)
}

/**
 * The kind of target a mapping takes, once it has a sink: AAS elements or AID
 * properties (`device`); `undefined` without a sink. `except` leaves out the
 * sink at that position, which is being changed.
 */
export function targetKind (configuration: MappingConfiguration, resolve: (reference: Reference | null) => Resolved, except?: number): 'aas' | 'device' | undefined {
  const others = configuration.sinks.filter((_, position) => position !== except).map(sink => resolve(sink.reference))
  if (others.some(target => target.aid)) {
    return 'device'
  }
  return others.some(target => target.found) ? 'aas' : undefined
}

/** Findings about a mapping's device sinks; none for a mapping without. */
function deviceSinkFindings (configuration: MappingConfiguration, resolve: (reference: Reference | null) => Resolved): Finding[] {
  const findings: Finding[] = []
  const targets = configuration.sinks.map(sink => resolve(sink.reference))
  const devices = configuration.sinks.filter((_, index) => targets[index]!.aid)
  for (const [index, sink] of configuration.sinks.entries()) {
    const target = targets[index]!
    const path = sink.path ?? configuration.path
    if (target.action) {
      findings.push({ severity: 'error', code: 'deviceSinkAction', path, params: { id: sink.sinkId } })
    }
    if (!target.aid) {
      continue
    }
    const { item, property } = target.aid
    for (const code of deviceSinkProblems(item, property)) {
      findings.push({ severity: 'error', code, path, params: { id: sink.sinkId, name: property.idShort, type: property.type ?? '—' } })
    }
    if (insecureOpcUa(item, property)) {
      findings.push({ severity: 'warning', code: 'deviceSinkInsecure', path, params: { id: sink.sinkId } })
    }
    // SNMPv1 and SNMPv2c send the community in clear text; SNMPv3 is refused above.
    if (item.binding === 'snmp' && snmpVersionSupported(item, property)) {
      findings.push({ severity: 'warning', code: 'deviceSinkInsecureSnmp', path, params: { id: sink.sinkId } })
    }
    // An IO-Link boolean sets every bit of its bytes: true is 0xff in each.
    if (item.binding === 'iolink' && ['boolean', 'booleant'].includes((termValue(property.form?.terms ?? [], 'iolv_type') ?? '').toLowerCase())) {
      findings.push({ severity: 'warning', code: 'deviceSinkIolinkBoolean', path, params: { id: sink.sinkId } })
    }
  }
  if (devices.length > 0 && targets.some(target => target.found && !target.aid && !target.action)) {
    findings.push({ severity: 'error', code: 'deviceSinksMixed', path: configuration.path })
  }
  if (!configuration.ordered) {
    const addresses = targets.flatMap(target => target.aid ? [deviceAddress(target.aid.item, target.aid.property)] : [])
    for (const [index, sink] of devices.entries()) {
      for (const [offset, other] of devices.slice(index + 1).entries()) {
        const address = addresses[index]
        if (sameTarget(other.reference, sink.reference) || (address !== undefined && address === addresses[index + 1 + offset])) {
          findings.push({ severity: 'error', code: 'deviceSinkTwice', path: configuration.path, params: { first: sink.sinkId, second: other.sinkId } })
        }
      }
    }
  }
  return findings
}

/**
 * Findings about an AIMC with its sources and sinks resolved: those of
 * `validateAimc`, with the polling interval checked by each source's
 * binding, references to elements that are missing or not readable, sinks
 * that cannot hold a value, and device sinks that DataLink cannot write.
 */
export function validateAimcResolved (model: AimcModel, resolve: (reference: Reference | null) => Resolved): Finding[] {
  const findings = validateAimc(model, {
    bindingOfSource: (index, configuration) => resolve(configuration.sources[index]!.reference).aid?.item.binding,
  })
  for (const configuration of model.configurations) {
    const frameTargets = new Set<string>()
    for (const sink of configuration.sinks) {
      const target = resolve(sink.reference)
      if (target.aid?.item.binding === 'ethernetip' || target.aid?.item.binding === 'can') {
        const address = deviceAddress(target.aid.item, target.aid.property)
        if (address) {
          frameTargets.add(address)
        }
      }
      if (locate(sink.reference) && !target.found) {
        findings.push({ severity: 'warning', code: 'sinkNotFound', path: sink.path ?? configuration.path, params: { id: sink.sinkId } })
      } else if (target.found && !target.aid && !target.action && !canHoldValue(target.element)) {
        findings.push({ severity: 'error', code: 'sinkCannotHoldValue', path: sink.path ?? configuration.path, params: { id: sink.sinkId } })
      }
    }
    for (const source of configuration.sources) {
      const resolved = resolve(source.reference)
      if (resolved.aid) {
        const { item, property } = resolved.aid
        const code = addressProblem(item, property, frameTargets)
        if (code) {
          const path = code === 'enipLoop' || code === 'canLoop' ? configuration.path : source.path ?? configuration.path
          findings.push({ severity: 'error', code, path })
        }
      }
      if (resolved.aid?.item.binding === 'bacnet' || resolved.aid?.item.binding === 'mqtt') {
        const { item, property } = resolved.aid
        const code = item.binding === 'mqtt' ? sparkplugProblem(item, property, false) : bacnetProblem(item, property, false)
        if (code) {
          findings.push({ severity: 'error', code, path: source.path ?? configuration.path, params: { name: property.idShort } })
        }
      }
      if (locate(source.reference) && !resolved.found) {
        findings.push({ severity: 'warning', code: 'sourceNotFound', path: source.path ?? configuration.path, params: { id: source.sourceId } })
      }
    }
    findings.push(...deviceSinkFindings(configuration, resolve))
  }
  return findings
}

function canSinkProblems (item: AidInterface, property: AidProperty) {
  if (!canAddress(item, property)) {
    return ['canAddress']
  }
  return property.constant ? ['deviceSinkConst'] : []
}
