import type { BlockOp, Constant, FlowGraph, FlowNode, Ref } from '../model/flow'
import type { Translate } from '@basyx/studio-app-kit/i18n'
import { blockKinds, inputCount, inputOptional, wouldCycle } from '../model/flow'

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
  // Text templates name their inputs {1}, {2}; sources combined are numbered.
  return Array.from({ length: count }, (_, index) => (node.block.op === 'format' ? `{${index + 1}}` : String(index + 1)))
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

/** The inputs a node needs a value at and has none, as validation finds them. */
export function missingInputs (node: Pick<FlowNode, 'block' | 'inputs'>): number[] {
  return Array.from({ length: inputCount(node) }, (_, index) => index).filter(index => !node.inputs[index] && !inputOptional(node.block, index, false))
}
