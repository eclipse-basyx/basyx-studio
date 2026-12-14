// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AidInterface } from './model/aid'
import type { ImportedProperty } from './model/imports'
import type { Reference } from './model/references'
import type { Translate } from '@basyx/studio-app-kit/i18n'
import type { AppContext, JsonObject, StudioClient } from '@basyx/studio-sdk'
import { StudioError } from '@basyx/studio-sdk'

// Device access through Eclipse BaSyx DataLink (ADR 0062): the app calls
// the operations browse, read and dryRun of DataLink's admin API through
// the connection `datalink` (ADR 0047). Studio connects to no device;
// DataLink does, through its allowlist and with its own credentials. Each
// call is a click of the user.

/** The connection's `id` in the manifest. */
const connection = 'datalink'

export type DataLinkOperation = 'browse' | 'read' | 'dryRun'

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

/** A source's or sink's outcome in a dry run. */
export interface DryRunValue {
  id: string
  value?: unknown
  error?: string
}

export interface DryRun {
  findings?: string[]
  sources: DryRunValue[]
  sinks: DryRunValue[]
  error?: string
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
 * over mqtt or tcp (no TLS), with schemes it connects with. It answers with
 * a message for terms it does not support.
 */
export function browsable (item: AidInterface): boolean {
  const base = item.base ?? ''
  const schemes = browseSchemes[item.binding ?? ''] ?? []
  return (item.binding === 'opcua' ? /^opc\.tcp:\/\//i.test(base) : item.binding === 'mqtt' && /^(?:mqtt|tcp):\/\//i.test(base))
    // Scheme names as DataLink matches them: exactly.
    && item.security.filter(Boolean).every(name => schemes.includes(item.securitySchemes.find(scheme => scheme.name === name)?.scheme ?? ''))
}

/** Whether the interface uses security, so that it is browsed by reference. */
export function secured (item: AidInterface): boolean {
  return item.security.filter(Boolean).some(name => item.securitySchemes.find(scheme => scheme.name === name)?.scheme !== 'nosec')
}

/**
 * Whether DataLink can read the property at `path` once: it reads HTTP,
 * MQTT, Modbus and OPC UA, OPC UA with the security it browses with, and
 * only properties of the interface itself, not nested ones. It answers 422
 * for the others.
 */
export function readable (item: AidInterface, path: string): boolean {
  if (item.binding === 'opcua') {
    return browsable(item) && item.properties.some(property => property.path === path)
  }
  return item.binding !== undefined && ['http', 'mqtt', 'modbus'].includes(item.binding)
}

/** The text of an error answer, cut where a proxy sends a whole page. */
function errorText (body: unknown): string | undefined {
  const error = typeof body === 'string' ? body.trim() : (body as { error?: unknown } | null)?.error
  if (typeof error !== 'string' || !error) {
    return undefined
  }
  return error.length > 500 ? `${error.slice(0, 500)}…` : error
}

async function call<T> (client: StudioClient, operation: DataLinkOperation, body: JsonObject): Promise<DataLinkResult<T>> {
  let answer
  try {
    answer = await client.connections.call({ connection, operation, body })
  } catch (error) {
    // Studio's own limit of four calls in flight per session (ADR 0047).
    if (error instanceof StudioError && error.code === 'connection_busy') {
      return { ok: false, problem: { kind: 'busy' } }
    }
    return { ok: false, problem: { kind: 'message', text: error instanceof Error ? error.message : String(error) } }
  }
  if (answer.status >= 200 && answer.status < 300) {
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

/** Runs a MappingConfiguration (AAS JSON, the script base64 as in the draft) once, without writing. */
export async function dryRun (client: StudioClient, mapping: JsonObject): Promise<DataLinkResult<DryRun>> {
  return call(client, 'dryRun', { mapping })
}

/** What the user sees for a problem; a 403 of a browse or read can also mean the allowlist. */
export function problemText (t: Translate, operation: DataLinkOperation, problem: DataLinkProblem): string {
  switch (problem.kind) {
    case 'busy': {
      return t('datalink.busy')
    }
    case 'forbidden': {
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
