// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { MappingConfiguration } from '../model/aimc'
import type { Block, BlockOp, Constant, FlowGraph, FlowNode, Ref } from '../model/flow'
import type { Translate } from '@basyx/studio-app-kit/i18n'
import { reactive } from 'vue'
import { addNode, blockKinds, inputCount, insertNode, passThrough, removeNode, wireInput, wireOutput, wouldCycle } from '../model/flow'

// How blocks read in the graph, the table and the details drawer: titles,
// a line with their settings, the names of their inputs, and what an input
// or a target can read.

export const operatorText: Record<string, string> = { '+': '+', '-': '−', '*': '×', '/': '÷', '>': '>', '>=': '≥', '<': '<', '<=': '≤', '==': '=', '~=': '≠' }

export const blockTitle = (t: Translate, op: BlockOp) => t(`blocks.op.${op}`)

/** A fixed value as typed: a number, true or false, otherwise text. */
export function parseConstant (text: string): Constant {
  const trimmed = text.trim()
  if (trimmed === 'true' || trimmed === 'false') {
    return trimmed === 'true'
  }
  return trimmed !== '' && Number.isFinite(Number(trimmed)) ? Number(trimmed) : text
}

export const constantText = (value: Constant) => (typeof value === 'string' ? JSON.stringify(value) : String(value))

/** A node's settings in one line, as the graph shows them under its title. */
export function blockSummary (t: Translate, node: Pick<FlowNode, 'block' | 'inputs'>): string {
  const { block } = node
  const wired = (index: number) => !!node.inputs[index]
  switch (block.op) {
    case 'constant': { return constantText(block.value) }
    case 'default': { return wired(1) ? t('blocks.input.fallback') : constantText(block.value) }
    case 'aggregate': { return t(`blocks.aggregate.${block.fn}`) }
    case 'linear': { return `× ${block.factor} + ${block.offset}` }
    case 'arithmetic':
    case 'compare': { return `${operatorText[block.operator]} ${wired(1) ? t('blocks.input.operand') : block.value}` }
    case 'unit': { return `${block.from} → ${block.to}` }
    case 'round': { return t('blocks.digitsCount', { digits: block.digits }) }
    case 'clamp': { return `${block.min ?? '−∞'} … ${block.max ?? '∞'}` }
    case 'map': { return block.entries.map(entry => `${entry.from} → ${entry.to}`).join(', ') || t('blocks.noEntries') }
    case 'convert': { return t(`blocks.type.${block.to}`) }
    default: { return textSummary(t, node) }
  }
}

/** The line of JSON, text, register and function blocks. */
function textSummary (t: Translate, node: Pick<FlowNode, 'block' | 'inputs'>): string {
  const { block } = node
  const wired = (index: number) => !!node.inputs[index]
  switch (block.op) {
    case 'jsonGet': { return block.path || '—' }
    case 'jsonObject': { return `{ ${block.keys.join(', ')} }` }
    case 'format': { return block.template }
    case 'substring': { return block.length === undefined ? `${block.start} …` : `${block.start} … ${block.start + block.length - 1}` }
    case 'split': { return `${JSON.stringify(block.separator)} · ${block.part}` }
    case 'case': { return t(`blocks.case.${block.to}`) }
    case 'textTest': { return `${t(`blocks.textTest.${block.test}`)} ${wired(1) ? t('blocks.input.search') : JSON.stringify(block.text)}` }
    case 'replace': { return `${JSON.stringify(block.find)} → ${JSON.stringify(block.with)}` }
    case 'registers': { return `${block.type} · ${t(`blocks.order.${block.order}`)}` }
    case 'bit': { return t('blocks.bitNumber', { bit: block.bit }) }
    case 'lua': { return block.code.split('\n').map(line => line.trim()).find(Boolean) ?? t('blocks.about.lua') }
    default: { return t(`blocks.about.${block.op}`) }
  }
}

/** The names of a node's inputs, as many as it has. */
export function inputLabels (t: Translate, node: Pick<FlowNode, 'block' | 'inputs'>): string[] {
  const kind = blockKinds[node.block.op]
  const count = inputCount(node)
  if (node.block.op === 'jsonObject') {
    return node.block.keys
  }
  if ('names' in kind.inputs) {
    return kind.inputs.names.map(name => t(`blocks.input.${name}`))
  }
  // Text templates name their inputs {1}, {2}, Lua code in1, in2; sources combined are numbered.
  const prefix = node.block.op === 'lua' ? 'in' : ''
  return Array.from({ length: count }, (_, index) => (node.block.op === 'format' ? `{${index + 1}}` : `${prefix}${index + 1}`))
}

export const refKey = (ref: Ref | null | undefined) => (ref ? ('source' in ref ? `source:${ref.source}` : `node:${ref.node}`) : null)

export function parseRefKey (key: string | null | undefined): Ref | null {
  if (!key) {
    return null
  }
  return key.startsWith('source:') ? { source: key.slice('source:'.length) } : { node: key.slice('node:'.length) }
}

/** What an input of node `to` (or a target, without `to`) can read: the sources, and the nodes that do not close a cycle. */
export function refItems (t: Translate, graph: FlowGraph, sourceIds: string[], to?: string): Array<{ title: string, subtitle?: string, value: string }> {
  return [
    ...sourceIds.map(id => ({ title: id, subtitle: t('aimc.source'), value: `source:${id}` })),
    ...graph.nodes
      .filter(node => to === undefined || !wouldCycle(graph, { node: node.id }, to))
      .map(node => ({ title: `${blockTitle(t, node.block.op)} · ${node.id}`, subtitle: blockSummary(t, node), value: `node:${node.id}` })),
  ]
}

/** The block last copied in a graph, while the editor is open: pasted into this mapping or another. */
export const blockClipboard = reactive<{ block?: Block, position?: { x: number, y: number } }>({})

/** Blocks that pass each source to the target with its ID: where a transformation starts. */
export function pairsAsFlow (configuration: Pick<MappingConfiguration, 'sources' | 'sinks'>): FlowGraph {
  return passThrough(configuration.sources.map(source => ({ sourceId: source.sourceId, sinkId: source.sourceId })), configuration.sinks.map(sink => sink.sinkId).filter(Boolean))
}

// Selection IDs of the graph: `node:<id>` for a block, `wire:node:<id>:<input>`
// or `wire:sink:<SinkId>` for a wire into a block's input or a target, and
// `pair:<source>:<target>` (positions) for a pair's line.

/** The block of a selection ID (`node:<id>`). */
export const nodeIdOf = (id: string | null | undefined) => /^node:(.+)$/.exec(id ?? '')?.[1]

export type WireEnd = { node: string, input: number } | { sinkId: string }

/** What a wire ID leads to: a block's input or a target. */
export function wireTarget (id: string): WireEnd | undefined {
  const toNode = /^wire:node:(.+):(\d+)$/.exec(id)
  if (toNode) {
    return { node: toNode[1]!, input: Number(toNode[2]) }
  }
  const toSink = /^wire:sink:(.+)$/.exec(id)
  return toSink ? { sinkId: toSink[1]! } : undefined
}

type Ends = Pick<MappingConfiguration, 'sources' | 'sinks'>

/** What a wire starting at a graph node (`source:<position>` or `node:<id>`) reads: a source with an ID, or a block. */
export function refOf (configuration: Ends, id: string): Ref | undefined {
  const source = /^source:(\d+)$/.exec(id)
  if (source) {
    const sourceId = configuration.sources[Number(source[1])]?.sourceId
    return sourceId ? { source: sourceId } : undefined
  }
  const node = nodeIdOf(id)
  return node ? { node } : undefined
}

/** The target ID of a graph node `sink:<position>`. */
export const sinkIdOf = (configuration: Ends, id: string) => configuration.sinks[Number(/^sink:(\d+)$/.exec(id)?.[1] ?? Number.NaN)]?.sinkId

/**
 * Where a block added at a wire let go on the empty graph is wired: from
 * an output (a source or block) to its first input, or from its output to
 * the input or target the wire was dragged from.
 */
export function dropEnd (configuration: Ends, from: { nodeId: string, handleId?: string | null, type: 'source' | 'target' }): { from: Ref } | { to: WireEnd } | undefined {
  if (from.type === 'source') {
    const start = refOf(configuration, from.nodeId)
    return start && { from: start }
  }
  const sinkId = sinkIdOf(configuration, from.nodeId)
  if (sinkId) {
    return { to: { sinkId } }
  }
  const node = nodeIdOf(from.nodeId)
  const input = /^in:(\d+)$/.exec(from.handleId ?? '')?.[1]
  return node && input !== undefined ? { to: { node, input: Number(input) } } : undefined
}

export type KeyAction = 'deselect' | 'copy' | 'paste' | 'open' | 'remove' | 'cut' | 'duplicate' | 'nudge'

/**
 * What a key does in the graph. `focus` is where it was pressed: in the
 * graph (or nowhere), in a text field, on a button, or elsewhere in the app.
 * Read-only, only Escape, copy and opening the selection's details work.
 */
export function keyAction (key: string, state: { command: boolean, canEdit: boolean, selected: boolean, focus: 'graph' | 'field' | 'button' | 'outside' }): KeyAction | undefined {
  const name = key.length === 1 ? key.toLowerCase() : key
  const open = name === 'Enter' || name === ' '
  if (state.focus === 'outside' || state.focus === 'field' || (state.focus === 'button' && open)) {
    return undefined
  }
  if (name === 'Escape') {
    return 'deselect'
  }
  if (state.command && name === 'c') {
    return state.selected ? 'copy' : undefined
  }
  if (state.command && name === 'v') {
    return state.canEdit ? 'paste' : undefined
  }
  if (!state.selected || (!state.canEdit && !open)) {
    return undefined
  }
  if (open) {
    return 'open'
  }
  if (name === 'Delete' || name === 'Backspace') {
    return 'remove'
  }
  if (state.command && (name === 'x' || name === 'd')) {
    return name === 'x' ? 'cut' : 'duplicate'
  }
  return name.startsWith('Arrow') ? 'nudge' : undefined
}

/** What feeds a wire and what it feeds. */
export function wireEnds (graph: FlowGraph, id: string): { from: Ref, to: WireEnd } | undefined {
  const to = wireTarget(id)
  const from = to && ('node' in to ? graph.nodes.find(node => node.id === to.node)?.inputs[to.input] : graph.outputs.find(output => output.sinkId === to.sinkId)?.from)
  return to && from ? { from, to } : undefined
}

/** The graph without a block (`node:`) or a wire (`wire:`); `undefined` for other IDs. */
export function removeById (graph: FlowGraph, id: string): FlowGraph | undefined {
  const node = nodeIdOf(id)
  if (node) {
    return removeNode(graph, node)
  }
  const to = wireTarget(id)
  if (!to) {
    return undefined
  }
  return 'node' in to ? wireInput(graph, to.node, to.input, null) : wireOutput(graph, to.sinkId, null)
}

/**
 * A block added where a wire was let go: dragged from an output (`from`),
 * the block reads it; dragged from an input or a target (`to`), the block
 * feeds it; without either, it stands unwired.
 */
export function addAtWireEnd (graph: FlowGraph, block: Block, position: { x: number, y: number }, end?: { from: Ref } | { to: WireEnd }): { graph: FlowGraph, id: string } {
  const added = addNode(graph, block, position)
  if (!end) {
    return added
  }
  if ('from' in end) {
    const node = added.graph.nodes.at(-1)!
    return { graph: node.inputs.length > 0 ? wireInput(added.graph, added.id, 0, end.from) : added.graph, id: added.id }
  }
  const { to } = end
  const wired = 'sinkId' in to ? wireOutput(added.graph, to.sinkId, { node: added.id }) : wireInput(added.graph, to.node, to.input, { node: added.id })
  return { graph: wired, id: added.id }
}

/** A block put on a pair's line (`pair:<source>:<target>`), which starts the transformation. */
export function insertOnPair (configuration: Pick<MappingConfiguration, 'sources' | 'sinks'>, id: string, block: Block): { graph: FlowGraph, id: string } | undefined {
  const pair = /^pair:(\d+):(\d+)$/.exec(id)
  const sourceId = pair ? configuration.sources[Number(pair[1])]?.sourceId : undefined
  const sinkId = pair ? configuration.sinks[Number(pair[2])]?.sinkId : undefined
  return sourceId && sinkId ? insertNode(pairsAsFlow(configuration), block, { source: sourceId }, { sinkId }) : undefined
}

/** A block put on a wire of the graph. */
export function insertOnWire (graph: FlowGraph, id: string, block: Block): { graph: FlowGraph, id: string } | undefined {
  const ends = wireEnds(graph, id)
  return ends ? insertNode(graph, block, ends.from, ends.to) : undefined
}
