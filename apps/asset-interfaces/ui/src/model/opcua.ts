// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// OPC UA node IDs in the `href` of the WoT OPC UA binding (`?id=ns=2;s=Temperature`):
// a namespace (an index, or a URI with `nsu=`), the identifier's type
// (numeric, string, GUID, opaque) and the identifier, as OPC UA 10000-6
// writes them. The form edits the parts; other hrefs stay text.

export type NodeIdType = 'i' | 's' | 'g' | 'b'

export interface NodeId {
  /** A namespace index (`2`) or URI (`http://…`); empty for namespace 0. */
  namespace: string
  type: NodeIdType
  identifier: string
}

/** The node ID as OPC UA writes it. */
export function formatNodeId (node: NodeId): string {
  const namespace = node.namespace.trim()
  let prefix = ''
  if (namespace && namespace !== '0') {
    prefix = /^\d+$/.test(namespace) ? `ns=${namespace};` : `nsu=${namespace};`
  }
  return `${prefix}${node.type}=${node.identifier}`
}

/**
 * A node ID's parts; `undefined` for text that is none. A string or opaque
 * identifier is kept as written, spaces at its end too: they are part of it.
 */
export function parseNodeId (text: string): NodeId | undefined {
  const match = /^(?:nsu?=([^;]*);)?([isgb])=(.+)$/s.exec(text.trimStart())
  if (!match) {
    return undefined
  }
  const type = match[2] as NodeIdType
  const identifier = type === 'i' || type === 'g' ? match[3]!.trim() : match[3]!
  const node: NodeId = { namespace: (match[1] ?? '').trim(), type, identifier }
  return nodeIdProblem(node) === undefined ? node : undefined
}

/** What is wrong with a node ID's identifier for its type, as a text key; `undefined` if nothing. */
export function nodeIdProblem (node: NodeId): 'numeric' | 'guid' | 'empty' | undefined {
  const identifier = node.identifier
  if (identifier === '') {
    return 'empty'
  }
  if (node.type === 'i' && !/^\d+$/.test(identifier)) {
    return 'numeric'
  }
  if (node.type === 'g' && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(identifier)) {
    return 'guid'
  }
  return undefined
}

/** The node ID in an href (`?id=…`, `/?id=…`, URL-encoded or not); `undefined` without one. */
export function nodeIdOfHref (href: string | undefined): NodeId | undefined {
  const value = /[?&]id=([^&]*)/.exec(href ?? '')?.[1]
  if (value === undefined) {
    return undefined
  }
  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    // Not encoded: as it is.
  }
  return parseNodeId(decoded)
}

/** A node ID as a query value: `%`, `&` and `#` encoded, so it reads back as written; the rest stays readable. */
function queryValue (text: string): string {
  return text.replaceAll('%', '%25').replaceAll('&', '%26').replaceAll('#', '%23')
}

/** The href for a node ID, keeping what surrounds `id=…` in the old href (`/?id=` or `?id=`, other parameters). */
export function hrefOfNodeId (node: NodeId, text = ''): string {
  const at = text.search(/[?&]id=/)
  if (at === -1) {
    return `?id=${queryValue(formatNodeId(node))}`
  }
  const end = text.indexOf('&', at + 4)
  return `${text.slice(0, at + 1)}id=${queryValue(formatNodeId(node))}${end === -1 ? '' : text.slice(end)}`
}
