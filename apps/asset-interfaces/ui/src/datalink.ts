// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AidInterface } from './model/aid'
import type { ImportedProperty } from './model/imports'
import type { Reference } from './model/references'
import type { Translate } from '@basyx/studio-app-kit/i18n'
import type { AppContext, JsonObject, StudioClient } from '@basyx/studio-sdk'
import type { Ref } from 'vue'
import { StudioError } from '@basyx/studio-sdk'
import { shallowRef, watch } from 'vue'
import { useAutoRefresh } from './context'
import { flatProperties } from './model/aid'
import { canAddress } from './model/can'
import { bacnetProblem, enipAddress, iolinkReads, mtconnectReads, s7Address, snmpReads, sparkplugProblem } from './model/validate'

// Device access through Eclipse BaSyx DataLink (ADR 0062): the app calls
// the operations browse, read and dryRun of DataLink's admin API through
// the connection `datalink` (ADR 0047). Studio connects to no device;
// DataLink does, through its allowlist and with its own credentials. Each
// of these calls is a click of the user. listMappings reads the status of
// DataLink's plans (ADR 0064), which changes nothing, at the pace of
// Studio's auto-refresh.

/** The connection's `id` in the manifest. */
const connection = 'datalink'

export type DataLinkOperation = 'browse' | 'read' | 'dryRun' | 'listMappings'

/** One node below a browsed OPC UA node, as DataLink lists it. */
export interface BrowseNode {
  nodeId: string
  href: string
  browseName: string
  browsePath?: string
  displayName: string
  nodeClass: 'Object' | 'Variable'
  dataType?: string
  type?: string
  readable?: boolean
  writable?: boolean
}

export interface BrowseLevel {
  nodes: BrowseNode[]
  truncated: boolean
}

/** A topic DataLink got a message on while it listened. */
export interface BrowseTopic {
  topic: string
  /** The topic after a `/`, so that a leading `/` or a colon stays part of it. */
  href: string
  type?: string
  contentType?: string
}

export interface BrowsedTopics {
  topics: BrowseTopic[]
  truncated: boolean
}

/** What a write to a device would send, without credentials. */
export interface WriteRequest {
  binding: string
  target: string
  method?: string
  contentType?: string
  function?: number
  registers?: number[]
  coils?: boolean[]
  node?: string
  dataType?: string
  topic?: string
  qos?: number
  retain?: boolean
  payload?: string
}

/** A source's or sink's outcome in a dry run; a device sink's with the request DataLink would send. */
export interface DryRunValue {
  id: string
  value?: unknown
  error?: string
  request?: WriteRequest
}

export interface DryRun {
  findings?: string[]
  sources: DryRunValue[]
  sinks: DryRunValue[]
  error?: string
}

export interface LastValue {
  value: unknown
  at: string
}

/** The state of a device sink of a plan. */
export interface DeviceSinkStatus {
  binding: string
  target: string
  node?: string
  topic?: string
  last?: LastValue
  pending?: LastValue
  result?: 'written' | 'sent' | 'refused' | 'failed' | 'unknown' | 'loop'
  resultAt?: string
  /** The device's answer to a refused write. */
  answer?: string
  error?: string
}

export interface SourceMetadata {
  at: string
  receivedAt?: string
  sourceTimestamp?: string
  serverTimestamp?: string
  statusCode?: number
  severity?: 'Good' | 'Uncertain' | 'Bad'
}

interface Observation {
  quality: 'Good' | 'Unknown' | 'Uncertain' | 'Bad'
  freshness: 'fresh' | 'stale' | 'unknown'
  receivedAt?: string
  sourceTimestamp?: string
  evaluatedAt?: string
  sequence?: number
}

export interface Output extends Observation {
  inputs?: string[]
  dependencies: 'direct' | 'verified' | 'all'
  reason?: string
  lastUsable?: Observation
  pending?: Observation
  active?: Observation
  failed?: Observation
  written?: Observation
  writtenAt?: string
  publication?: { state: string, lastSuccess?: string }
}

/** A plan of DataLink: the status of a mapping it runs. */
export interface MappingStatus {
  /** The AIMC submodel's ID and the mapping's index: `urn:example:aimc#0`. */
  id: string
  state: 'starting' | 'running' | 'degraded' | 'failing' | 'invalid'
  since?: string
  error?: string
  /** The source that has no value, of a degraded mapping. */
  source?: string
  /** The sink whose writes fail. */
  sink?: string
  findings?: string[]
  sources?: number
  sourceValues?: Record<string, LastValue & SourceMetadata>
  sourceFailures?: Record<string, SourceMetadata & { error: string }>
  sourceFreshness?: Record<string, { reason: string, since: string, limit: string, age?: string }>
  outputs?: Record<string, Output>
  sinkValues?: Record<string, LastValue>
  /** By SinkId. */
  deviceSinks?: Record<string, DeviceSinkStatus>
}

/** Why a call has no result. */
export type DataLinkProblem
  = | { kind: 'busy' }
    | { kind: 'forbidden' }
    | { kind: 'findings', findings: string[] }
    | { kind: 'unexpected', status: number }
    | { kind: 'message', text: string }

export type DataLinkResult<T> = { ok: true, value: T } | { ok: false, problem: DataLinkProblem }

/**
 * Whether the app offers DataLink's calls: a DataLink is bound to the
 * target's infrastructure (ADR 0048) and the user may change the target
 * (`mode: edit`, ADR 0059). Without one the app works as before.
 */
export function datalinkAvailable (context: AppContext): boolean {
  return context.connections?.[connection]?.bound === true && context.mode === 'edit'
}

/**
 * What DataLink browses: an interface with `nosec` by its `base` as the
 * editor holds it, any other by a reference to the saved interface, so that
 * DataLink takes the security and the bound credential from the stored AID
 * and Studio never sends one (ADR 0062, admin API 0.5.0).
 */
export type BrowseTarget = { base: string } | { interface: Reference }

/** The schemes DataLink connects with, per binding. */
const browseSchemes: Record<string, string[]> = {
  opcua: ['nosec', 'uav_channelsec', 'uav_authentication'],
  mqtt: ['nosec', 'basic'],
}

/**
 * Whether DataLink can browse the interface: OPC UA over opc.tcp, or MQTT
 * over mqtt, tcp or mqtts (TLS), with schemes it connects with. It answers with
 * a message for terms it does not support.
 */
export function browsable (item: AidInterface): boolean {
  const base = item.base ?? ''
  const schemes = browseSchemes[item.binding ?? ''] ?? []
  return (item.binding === 'opcua' ? /^opc\.tcp:\/\//i.test(base) : item.binding === 'mqtt' && /^(?:mqtts?|tcp):\/\//i.test(base))
    // Scheme names as DataLink matches them: exactly.
    && item.security.filter(Boolean).every(name => schemes.includes(item.securitySchemes.find(scheme => scheme.name === name)?.scheme ?? ''))
}

/** Whether the interface uses security, so that it is browsed by reference. */
export function secured (item: AidInterface): boolean {
  return item.security.filter(Boolean).some(name => item.securitySchemes.find(scheme => scheme.name === name)?.scheme !== 'nosec')
}

/**
 * Whether DataLink can read the property at `path` once: it reads HTTP,
 * MQTT, Modbus, OPC UA, BACnet, SNMP and IO-Link, OPC UA with the security it
 * browses with, of OPC UA and SNMP only properties of the interface itself,
 * not nested ones, and of IO-Link those whose datapoint it decodes. It
 * answers 422 for the others.
 */
export function readable (item: AidInterface, path: string): boolean {
  if (item.binding === 'opcua') {
    return browsable(item) && item.properties.some(property => property.path === path)
  }
  if (item.binding === 'mqtt') {
    const property = flatProperties(item.properties).find(entry => entry.path === path)
    return property !== undefined && !sparkplugProblem(item, property, false)
  }
  if (item.binding === 'mtconnect') {
    return item.properties.some(property => property.path === path && mtconnectReads(item, property))
  }
  if (item.binding === 'can') {
    return flatProperties(item.properties).some(property => property.path === path && canAddress(item, property))
  }
  if (item.binding === 'ethernetip') {
    return item.properties.some(property => property.path === path && enipAddress(item, property))
  }
  if (item.binding === 's7') {
    return item.properties.some(property => property.path === path && s7Address(item, property))
  }
  if (item.binding === 'bacnet') {
    const property = item.properties.find(entry => entry.path === path)
    return property !== undefined && !bacnetProblem(item, property, false)
  }
  if (item.binding === 'snmp') {
    const property = item.properties.find(entry => entry.path === path)
    return property !== undefined && snmpReads(item, property)
  }
  if (item.binding === 'iolink') {
    const property = flatProperties(item.properties).find(entry => entry.path === path)
    return property !== undefined && iolinkReads(item, property)
  }
  return item.binding !== undefined && ['http', 'modbus'].includes(item.binding)
}

/** The text of an error answer, cut where a proxy sends a whole page. */
function errorText (body: unknown): string | undefined {
  const error = typeof body === 'string' ? body.trim() : (body as { error?: unknown } | null)?.error
  if (typeof error !== 'string' || !error) {
    return undefined
  }
  return error.length > 500 ? `${error.slice(0, 500)}…` : error
}

async function call<T> (client: StudioClient, operation: DataLinkOperation, body?: JsonObject): Promise<DataLinkResult<T>> {
  let answer
  try {
    answer = await client.connections.call({ connection, operation, ...(body ? { body } : {}) })
  } catch (error) {
    // Studio's own limit of four calls in flight per session (ADR 0047).
    if (error instanceof StudioError && error.code === 'connection_busy') {
      return { ok: false, problem: { kind: 'busy' } }
    }
    return { ok: false, problem: { kind: 'message', text: error instanceof Error ? error.message : String(error) } }
  }
  if (answer.status >= 200 && answer.status < 300 && (operation !== 'listMappings' || answer.status === 200)) {
    // Studio does not check answers: a proxy's 204 or HTML page is no result.
    return typeof answer.body === 'object' && answer.body !== null && !Array.isArray(answer.body)
      ? { ok: true, value: answer.body as T }
      : { ok: false, problem: { kind: 'unexpected', status: answer.status } }
  }
  if (answer.status === 429) {
    return { ok: false, problem: { kind: 'busy' } }
  }
  if (answer.status === 403) {
    return { ok: false, problem: { kind: 'forbidden' } }
  }
  const findings = (answer.body as { findings?: unknown } | null)?.findings
  if (answer.status === 422 && operation === 'dryRun' && Array.isArray(findings) && findings.length > 0) {
    return { ok: false, problem: { kind: 'findings', findings: findings.map(String) } }
  }
  return { ok: false, problem: { kind: 'message', text: errorText(answer.body) ?? `HTTP ${answer.status}` } }
}

function targetBody (target: BrowseTarget): JsonObject {
  return 'base' in target ? { base: target.base } : { interface: target.interface as unknown as JsonObject }
}

/** Lists one level below `node`, or below the Objects folder without one. */
export async function browse (client: StudioClient, target: BrowseTarget, node?: BrowseNode): Promise<DataLinkResult<BrowseLevel>> {
  const body: JsonObject = node ? { ...targetBody(target), node: node.nodeId } : { ...targetBody(target), browsePath: '/Objects' }
  if (node?.browsePath) {
    body.browsePath = node.browsePath
  }
  return call<BrowseLevel>(client, 'browse', body)
}

/**
 * Lists the topics under `filter` that publish while DataLink listens, for
 * five seconds; retained ones included.
 */
export async function browseTopics (client: StudioClient, target: BrowseTarget, filter: string): Promise<DataLinkResult<BrowsedTopics>> {
  return call<BrowsedTopics>(client, 'browse', { ...targetBody(target), filter })
}

/** Reads the property of a stored AID once. */
export async function readOnce (client: StudioClient, property: Reference): Promise<DataLinkResult<{ value: unknown }>> {
  return call(client, 'read', { property: property as unknown as JsonObject })
}

/**
 * Runs a MappingConfiguration (AAS JSON, the script base64 as in the draft)
 * once, without writing. `values` are those of its AAS sources by
 * SourceId, which DataLink does not read.
 */
export async function dryRun (client: StudioClient, mapping: JsonObject, values?: Record<string, unknown>): Promise<DataLinkResult<DryRun>> {
  return call(client, 'dryRun', values ? { mapping, values: values as JsonObject } : { mapping })
}

/** The status of the plans of the DataLink that answers. */
export async function listMappings (client: StudioClient): Promise<DataLinkResult<{ mappings: MappingStatus[] }>> {
  const result = await call<{ mappings: MappingStatus[] }>(client, 'listMappings')
  if (result.ok && (!Array.isArray(result.value.mappings) || result.value.mappings.some(item => typeof item?.id !== 'string' || typeof item.state !== 'string'))) {
    return { ok: false, problem: { kind: 'unexpected', status: 200 } }
  }
  return result
}

/**
 * The plans of one AIMC by the mapping's index; DataLink's IDs are
 * `<submodel ID>#<index>`. An AIMC that DataLink can not run at all, such as
 * AIMC 1.0, is one plan with the submodel ID, kept under -1.
 */
export function statusesOf (mappings: MappingStatus[], submodelId: string): Map<number, MappingStatus> {
  const prefix = `${submodelId}#`
  return new Map(mappings
    .filter(mapping => mapping.id === submodelId || (mapping.id.startsWith(prefix) && /^\d+$/.test(mapping.id.slice(prefix.length))))
    .map(mapping => [mapping.id === submodelId ? -1 : Number(mapping.id.slice(prefix.length)), mapping]))
}

/**
 * DataLink's status of an AIMC's mappings, where a DataLink is bound, also
 * for users who may not edit: read now and at the pace of Studio's
 * auto-refresh. `undefined` without a DataLink or before the first answer.
 */
export function useMappingStatus (client: StudioClient, context: Ref<AppContext>, submodelId: string): { status: Ref<DataLinkResult<Map<number, MappingStatus>> | undefined>, read: () => Promise<void>, clear: () => void } {
  const status = shallowRef<DataLinkResult<Map<number, MappingStatus>>>()
  let generation = 0
  function clear () {
    generation++
    status.value = undefined
  }
  async function read () {
    const current = ++generation
    // A view embedded in another app's page may not call connections.
    if (!context.value.target || context.value.connections?.[connection]?.bound !== true || context.value.embedded) {
      status.value = undefined
      return
    }
    const id = context.value.submodel?.id ?? submodelId
    const result = await listMappings(client)
    if (current === generation) {
      status.value = result.ok ? { ok: true, value: statusesOf(result.value.mappings, id) } : result
    }
  }
  watch([() => context.value.target?.id, () => context.value.connections?.[connection]?.bound, () => context.value.embedded, () => context.value.submodel?.id], () => {
    status.value = undefined
    void read()
  }, { immediate: true, flush: 'sync' })
  // Every call is audited; a refusal does not end by waiting, so the timer stops reading.
  useAutoRefresh(context, async () => {
    if (status.value?.ok === false && status.value.problem.kind === 'forbidden') {
      return
    }
    await read()
  })
  return { status, read, clear }
}

/** A request DataLink would send, in one line: method and URL (also of an IO-Link master), Modbus function and registers, OPC UA node and type, MQTT topic, or SNMP agent, OID and type. */
export function requestText (t: Translate, request: WriteRequest): string {
  const parts = [
    request.method,
    request.target,
    request.function === undefined ? undefined : t('datalink.modbusFunction', { code: request.function }),
    request.registers ? t('datalink.registers', { values: request.registers.join(', ') }) : undefined,
    request.coils ? t('datalink.coils', { values: request.coils.join(', ') }) : undefined,
    request.node,
    request.dataType,
    request.topic,
    // DataLink leaves out QoS 0.
    request.binding === 'mqtt' ? `QoS ${request.qos ?? 0}` : undefined,
    request.retain ? 'retain' : undefined,
    request.contentType,
  ]
  return parts.filter(part => part !== undefined && part !== '').join(' · ')
}

/** What the user sees for a problem; a 403 of a browse or read can also mean the allowlist. */
export function problemText (t: Translate, operation: DataLinkOperation, problem: DataLinkProblem): string {
  switch (problem.kind) {
    case 'busy': {
      return t('datalink.busy')
    }
    case 'forbidden': {
      if (operation === 'listMappings') {
        return t('datalink.forbiddenStatus')
      }
      return operation === 'dryRun' ? t('datalink.forbiddenRun') : t('datalink.forbidden')
    }
    case 'findings': {
      return t('datalink.findings', { findings: problem.findings.join(' ') })
    }
    case 'unexpected': {
      return t('datalink.unexpected', { status: problem.status })
    }
    default: {
      return problem.text
    }
  }
}

/** The property a picked variable becomes: its href, browse path and the type DataLink suggests. */
export function propertyOfNode (node: BrowseNode): ImportedProperty {
  const name = node.displayName || node.browseName.replace(/^\d+:/, '')
  return {
    name,
    fields: { title: name, ...(node.type ? { type: node.type } : {}) },
    form: { href: node.href, terms: node.browsePath ? { uav_browsePath: node.browsePath } : {} },
  }
}

/**
 * The property a picked topic becomes: subscribed, with the href, the type
 * and the content type DataLink suggests, named by its last level. A type
 * without a content type means JSON payloads; the form says so, as a form
 * without one takes the interface's, which may be text or bytes.
 */
export function propertyOfTopic (topic: BrowseTopic): ImportedProperty {
  const name = topic.topic.split('/').findLast(Boolean) ?? topic.topic
  const contentType = topic.contentType ?? (topic.type ? 'application/json' : undefined)
  return {
    name,
    fields: { title: name, observable: true, ...(topic.type ? { type: topic.type } : {}) },
    form: { href: topic.href, ...(contentType ? { contentType } : {}), terms: { mqv_controlPacket: 'subscribe' } },
  }
}
