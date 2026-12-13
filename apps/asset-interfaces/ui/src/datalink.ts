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
 * Whether DataLink can browse the interface by its `base`: OPC UA over
 * opc.tcp, with only `nosec` schemes, as DataLink browses with security
 * policy None and an anonymous session.
 */
export function browsable (item: AidInterface): boolean {
  return item.binding === 'opcua'
    && /^opc\.tcp:\/\//i.test(item.base ?? '')
    && item.security.filter(Boolean).every(name => item.securitySchemes.find(scheme => scheme.name === name)?.scheme === 'nosec')
}

function errorText (body: unknown): string | undefined {
  if (typeof body === 'string' && body.trim()) {
    return body.trim()
  }
  const error = (body as { error?: unknown } | null)?.error
  return typeof error === 'string' && error ? error : undefined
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
    return { ok: true, value: answer.body as T }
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

/** Lists one level below `node`, or below the Objects folder without one. */
export async function browse (client: StudioClient, base: string, node?: BrowseNode): Promise<DataLinkResult<BrowseLevel>> {
  const body: JsonObject = node ? { base, node: node.nodeId } : { base, browsePath: '/Objects' }
  if (node?.browsePath) {
    body.browsePath = node.browsePath
  }
  return call<BrowseLevel>(client, 'browse', body)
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
    default: {
      return problem.text
    }
  }
}

/** A value as the editor shows it next to the test's values. */
export function valueText (value: unknown): string | number | boolean | null {
  return value === undefined || value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? (value ?? null)
    : JSON.stringify(value)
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
