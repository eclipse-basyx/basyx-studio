import type { AggregateFunction, BlockGraph as ChainGraph, Step } from './lua-blocks'
import { codeHash, isBlockGraph as isChainGraph, units } from './lua-blocks'

// A transformation as a dataflow graph (`basyx-studio-blocks/2`): block
// nodes, each with one output and a list of inputs, and the targets. An input
// or a target reads a source (by SourceId) or a node. The graph travels in a
// leading long comment of the Lua, as version 1's chains do, with a hash of
// the code below it. Version 1 is still read and becomes a chain of nodes.

export type Ref = { source: string } | { node: string }

export type CompareOperator = '>' | '>=' | '<' | '<=' | '==' | '~='
export type ArithmeticOperator = '+' | '-' | '*' | '/'
export type RegisterType = 'int16' | 'uint16' | 'int32' | 'uint32' | 'float32'
export type Constant = number | boolean | string

export type Block
  = | { op: 'constant', value: Constant }
    | { op: 'aggregate', fn: AggregateFunction }
    | { op: 'linear', factor: number, offset: number }
    | { op: 'arithmetic', operator: ArithmeticOperator, value: number }
    | { op: 'unit', from: string, to: string }
    | { op: 'round', digits: number }
    | { op: 'clamp', min?: number, max?: number }
    | { op: 'abs' }
    | { op: 'compare', operator: CompareOperator, value: number }
    | { op: 'not' }
    | { op: 'map', entries: Array<{ from: string, to: string }>, fallback?: string }
    | { op: 'convert', to: 'number' | 'string' | 'boolean' }
    | { op: 'jsonParse' }
    | { op: 'jsonGet', path: string }
    | { op: 'jsonObject', keys: string[] }
    | { op: 'jsonWrite' }
    | { op: 'format', template: string }
    | { op: 'substring', start: number, length?: number }
    | { op: 'split', separator: string, part: number }
    | { op: 'trim' }
    | { op: 'case', to: 'upper' | 'lower' }
    | { op: 'textTest', test: 'contains' | 'startsWith' | 'endsWith', text: string }
    | { op: 'replace', find: string, with: string }
    | { op: 'length' }
    | { op: 'registers', type: RegisterType, order: 'high' | 'low' }
    | { op: 'bit', bit: number }
    | { op: 'hex' }
    | { op: 'ifElse' }
    | { op: 'default', value: Constant }

export type BlockOp = Block['op']

export interface FlowNode {
  id: string
  block: Block
  /** By input position; `null` is not wired. */
  inputs: Array<Ref | null>
  /** Where the node was put in the graph; arranged by depth without. */
  x?: number
  y?: number
}

export interface FlowOutput {
  sinkId: string
  from: Ref | null
}

export interface FlowGraph {
  version: 2
  nodes: FlowNode[]
  outputs: FlowOutput[]
}

export type BlockFamily = 'value' | 'math' | 'logic' | 'text' | 'json' | 'bytes'

interface BlockKind {
  family: BlockFamily
  icon: string
  /** Names of the inputs (keys of `blocks.input.*`); `variadic` takes any number from `min`. */
  inputs: { names: string[] } | { variadic: true, min: number }
  /** Inputs that may stay without a value; the others must have one before the block computes. */
  optional?: number[]
  /** Inputs that, not wired, take the block's own value. */
  fallback?: number[]
  create: () => Block
}

export const blockKinds: Record<BlockOp, BlockKind> = {
  constant: { family: 'value', icon: 'mdi-numeric', inputs: { names: [] }, create: () => ({ op: 'constant', value: 0 }) },
  aggregate: { family: 'math', icon: 'mdi-sigma', inputs: { variadic: true, min: 1 }, create: () => ({ op: 'aggregate', fn: 'mean' }) },
  linear: { family: 'math', icon: 'mdi-chart-line-variant', inputs: { names: ['value'] }, create: () => ({ op: 'linear', factor: 1, offset: 0 }) },
  arithmetic: { family: 'math', icon: 'mdi-calculator-variant-outline', inputs: { names: ['value', 'operand'] }, fallback: [1], create: () => ({ op: 'arithmetic', operator: '*', value: 1 }) },
  unit: { family: 'math', icon: 'mdi-swap-horizontal', inputs: { names: ['value'] }, create: () => ({ op: 'unit', from: 'W', to: 'kW' }) },
  round: { family: 'math', icon: 'mdi-decimal', inputs: { names: ['value'] }, create: () => ({ op: 'round', digits: 2 }) },
  clamp: { family: 'math', icon: 'mdi-arrow-collapse-vertical', inputs: { names: ['value'] }, create: () => ({ op: 'clamp', min: 0, max: 100 }) },
  abs: { family: 'math', icon: 'mdi-plus-minus-variant', inputs: { names: ['value'] }, create: () => ({ op: 'abs' }) },
  compare: { family: 'logic', icon: 'mdi-scale-balance', inputs: { names: ['value', 'operand'] }, fallback: [1], create: () => ({ op: 'compare', operator: '>', value: 0 }) },
  not: { family: 'logic', icon: 'mdi-exclamation', inputs: { names: ['value'] }, create: () => ({ op: 'not' }) },
  ifElse: { family: 'logic', icon: 'mdi-call-split', inputs: { names: ['condition', 'then', 'else'] }, optional: [1, 2], create: () => ({ op: 'ifElse' }) },
  default: { family: 'logic', icon: 'mdi-backup-restore', inputs: { names: ['value', 'fallback'] }, optional: [0, 1], fallback: [1], create: () => ({ op: 'default', value: 0 }) },
  map: { family: 'value', icon: 'mdi-format-list-numbered', inputs: { names: ['value'] }, create: () => ({ op: 'map', entries: [], fallback: undefined }) },
  convert: { family: 'value', icon: 'mdi-format-text-variant', inputs: { names: ['value'] }, create: () => ({ op: 'convert', to: 'number' }) },
  jsonParse: { family: 'json', icon: 'mdi-code-json', inputs: { names: ['text'] }, create: () => ({ op: 'jsonParse' }) },
  jsonGet: { family: 'json', icon: 'mdi-file-tree-outline', inputs: { names: ['value'] }, create: () => ({ op: 'jsonGet', path: '' }) },
  jsonObject: { family: 'json', icon: 'mdi-code-braces', inputs: { variadic: true, min: 1 }, optional: [], create: () => ({ op: 'jsonObject', keys: ['value'] }) },
  jsonWrite: { family: 'json', icon: 'mdi-code-string', inputs: { names: ['value'] }, create: () => ({ op: 'jsonWrite' }) },
  format: { family: 'text', icon: 'mdi-form-textbox', inputs: { variadic: true, min: 1 }, create: () => ({ op: 'format', template: '{1}' }) },
  substring: { family: 'text', icon: 'mdi-format-text-wrapping-clip', inputs: { names: ['text'] }, create: () => ({ op: 'substring', start: 1, length: undefined }) },
  split: { family: 'text', icon: 'mdi-call-split', inputs: { names: ['text'] }, create: () => ({ op: 'split', separator: ',', part: 1 }) },
  trim: { family: 'text', icon: 'mdi-format-horizontal-align-center', inputs: { names: ['text'] }, create: () => ({ op: 'trim' }) },
  case: { family: 'text', icon: 'mdi-format-letter-case', inputs: { names: ['text'] }, create: () => ({ op: 'case', to: 'upper' }) },
  textTest: { family: 'text', icon: 'mdi-text-search', inputs: { names: ['text', 'search'] }, fallback: [1], create: () => ({ op: 'textTest', test: 'contains', text: '' }) },
  replace: { family: 'text', icon: 'mdi-find-replace', inputs: { names: ['text'] }, create: () => ({ op: 'replace', find: '', with: '' }) },
  length: { family: 'text', icon: 'mdi-ruler', inputs: { names: ['text'] }, create: () => ({ op: 'length' }) },
  registers: { family: 'bytes', icon: 'mdi-memory', inputs: { names: ['first', 'second'] }, optional: [1], create: () => ({ op: 'registers', type: 'float32', order: 'high' }) },
  bit: { family: 'bytes', icon: 'mdi-toggle-switch-outline', inputs: { names: ['value'] }, create: () => ({ op: 'bit', bit: 0 }) },
  hex: { family: 'bytes', icon: 'mdi-pound', inputs: { names: ['text'] }, create: () => ({ op: 'hex' }) },
}

export const blockFamilies: BlockFamily[] = ['value', 'math', 'logic', 'text', 'json', 'bytes']

/** How many inputs a block has: fixed by its kind, by its keys (JSON object), or as wired (variadic). */
export function inputCount (node: Pick<FlowNode, 'block' | 'inputs'>): number {
  const kind = blockKinds[node.block.op]
  if (node.block.op === 'jsonObject') {
    return node.block.keys.length
  }
  return 'names' in kind.inputs ? kind.inputs.names.length : Math.max(kind.inputs.min, node.inputs.length)
}

/** Whether a block's input may be without a value: optional, or not wired where the block has a value of its own. */
export function inputOptional (block: Block, index: number, wired: boolean): boolean {
  const kind = blockKinds[block.op]
  if (block.op === 'jsonObject') {
    return true
  }
  return (kind.optional ?? []).includes(index) || (!wired && (kind.fallback ?? []).includes(index))
}

// The graph's structure

export function sameRef (a: Ref | null | undefined, b: Ref | null | undefined) {
  return !!a && !!b && ('source' in a ? 'source' in b && a.source === b.source : 'node' in b && a.node === b.node)
}

/** The nodes in an order where each comes after the nodes it reads; `undefined` for a cycle. */
export function orderNodes (graph: Pick<FlowGraph, 'nodes'>): FlowNode[] | undefined {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const state = new Map<string, 'visiting' | 'done'>()
  const ordered: FlowNode[] = []
  const visit = (node: FlowNode): boolean => {
    const seen = state.get(node.id)
    if (seen === 'done') {
      return true
    }
    if (seen === 'visiting') {
      return false
    }
    state.set(node.id, 'visiting')
    for (const input of node.inputs) {
      const before = input && 'node' in input ? byId.get(input.node) : undefined
      if (before && !visit(before)) {
        return false
      }
    }
    state.set(node.id, 'done')
    ordered.push(node)
    return true
  }
  return graph.nodes.every(node => visit(node)) ? ordered : undefined
}

/** Whether wiring `from` into node `to` would close a cycle. */
export function wouldCycle (graph: FlowGraph, from: Ref, to: string): boolean {
  if (!('node' in from)) {
    return false
  }
  if (from.node === to) {
    return true
  }
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const stack = [from.node]
  const seen = new Set<string>()
  while (stack.length > 0) {
    const id = stack.pop()!
    if (id === to) {
      return true
    }
    if (seen.has(id)) {
      continue
    }
    seen.add(id)
    for (const input of byId.get(id)?.inputs ?? []) {
      if (input && 'node' in input) {
        stack.push(input.node)
      }
    }
  }
  return false
}

/** The SourceIds the graph reads. */
export function sourcesRead (graph: FlowGraph): string[] {
  const ids = new Set<string>()
  const add = (ref: Ref | null) => ref && 'source' in ref && ids.add(ref.source)
  for (const input of graph.nodes.flatMap(node => node.inputs)) {
    add(input)
  }
  for (const output of graph.outputs) {
    add(output.from)
  }
  return [...ids]
}

/** An ID for a new node: `n` and the next free number. */
export function newNodeId (graph: FlowGraph): string {
  const taken = new Set(graph.nodes.map(node => node.id))
  let number = graph.nodes.length + 1
  while (taken.has(`n${number}`)) {
    number++
  }
  return `n${number}`
}

// Editing, each returning a new graph

/** Adds a node; returns the graph and the node's ID. */
export function addNode (graph: FlowGraph, block: Block, position?: { x: number, y: number }): { graph: FlowGraph, id: string } {
  const id = newNodeId(graph)
  const node: FlowNode = { id, block, inputs: Array.from({ length: inputCount({ block, inputs: [] }) }, () => null), ...position }
  return { graph: { ...graph, nodes: [...graph.nodes, node] }, id }
}

/**
 * Puts a new node on a wire: what fed the wire feeds the node's first input,
 * and the node feeds what the wire fed (a node's input or a target).
 */
export function insertNode (graph: FlowGraph, block: Block, from: Ref, to: { node: string, input: number } | { sinkId: string }): { graph: FlowGraph, id: string } {
  const added = addNode(graph, block)
  const nodes = added.graph.nodes.map(node => {
    if (node.id === added.id) {
      return { ...node, inputs: node.inputs.map((input, index) => (index === 0 ? from : input)) }
    }
    return 'node' in to && node.id === to.node ? { ...node, inputs: node.inputs.map((input, index) => (index === to.input ? { node: added.id } : input)) } : node
  })
  const outputs = 'sinkId' in to
    ? added.graph.outputs.map(output => (output.sinkId === to.sinkId ? { ...output, from: { node: added.id } } : output))
    : added.graph.outputs
  return { graph: { ...added.graph, nodes, outputs }, id: added.id }
}

/** Removes a node; what read it reads the node's first input instead, so a chain stays connected. */
export function removeNode (graph: FlowGraph, id: string): FlowGraph {
  const removed = graph.nodes.find(node => node.id === id)
  const through = removed?.inputs[0] ?? null
  const replace = (ref: Ref | null) => (ref && 'node' in ref && ref.node === id ? through : ref)
  return {
    ...graph,
    nodes: graph.nodes.filter(node => node.id !== id).map(node => ({ ...node, inputs: node.inputs.map(ref => replace(ref)) })),
    outputs: graph.outputs.map(output => ({ ...output, from: replace(output.from) })),
  }
}

/** Wires `from` into a node's input (`null` unwires it); refused where it would close a cycle. */
export function wireInput (graph: FlowGraph, id: string, input: number, from: Ref | null): FlowGraph {
  if (from && wouldCycle(graph, from, id)) {
    return graph
  }
  return {
    ...graph,
    nodes: graph.nodes.map(node => {
      if (node.id !== id) {
        return node
      }
      const inputs = [...node.inputs]
      while (inputs.length <= input) {
        inputs.push(null)
      }
      inputs[input] = from
      return { ...node, inputs }
    }),
  }
}

/** Wires `from` into a target (`null` unwires it). */
export function wireOutput (graph: FlowGraph, sinkId: string, from: Ref | null): FlowGraph {
  const outputs = graph.outputs.some(output => output.sinkId === sinkId)
    ? graph.outputs.map(output => (output.sinkId === sinkId ? { ...output, from } : output))
    : [...graph.outputs, { sinkId, from }]
  return { ...graph, outputs }
}

/** Changes a node's block, keeping its wired inputs where the new block has them. */
export function setBlock (graph: FlowGraph, id: string, block: Block): FlowGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(node => {
      if (node.id !== id) {
        return node
      }
      const count = inputCount({ block, inputs: node.inputs })
      return { ...node, block, inputs: Array.from({ length: count }, (_, index) => node.inputs[index] ?? null) }
    }),
  }
}

/** Adds or removes the last input of a node with any number of inputs. */
export function resizeInputs (graph: FlowGraph, id: string, count: number): FlowGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(node => (node.id === id ? { ...node, inputs: Array.from({ length: Math.max(1, count) }, (_, index) => node.inputs[index] ?? null) } : node)),
  }
}

export function moveNode (graph: FlowGraph, id: string, x: number, y: number): FlowGraph {
  return { ...graph, nodes: graph.nodes.map(node => (node.id === id ? { ...node, x: Math.round(x), y: Math.round(y) } : node)) }
}

/** The graph without node positions, so it is arranged by depth again. */
export function unplaced (graph: FlowGraph): FlowGraph {
  return { ...graph, nodes: graph.nodes.map(({ x: _x, y: _y, ...node }) => node) }
}

/** How many nodes stand between a node and the sources: its column when arranged. */
export function depths (graph: FlowGraph): Map<string, number> {
  const result = new Map<string, number>()
  for (const node of orderNodes(graph) ?? graph.nodes) {
    const before = node.inputs.map(input => (input && 'node' in input ? (result.get(input.node) ?? 0) : 0))
    result.set(node.id, Math.max(0, ...before) + 1)
  }
  return result
}

/** The graph with SourceIds or SinkIds renamed. */
export function renameInFlow (graph: FlowGraph, kind: 'source' | 'sink', from: string, to: string): FlowGraph {
  if (kind === 'sink') {
    return { ...graph, outputs: graph.outputs.map(output => (output.sinkId === from ? { ...output, sinkId: to } : output)) }
  }
  const rename = (ref: Ref | null): Ref | null => (ref && 'source' in ref && ref.source === from ? { source: to } : ref)
  return {
    ...graph,
    nodes: graph.nodes.map(node => ({ ...node, inputs: node.inputs.map(ref => rename(ref)) })),
    outputs: graph.outputs.map(output => ({ ...output, from: rename(output.from) })),
  }
}

/** A graph without blocks that passes each source to the target with the same ID: a start when a mapping gets a transformation. */
export function passThrough (pairs: Array<{ sourceId: string, sinkId: string }>, sinkIds: string[]): FlowGraph {
  return {
    version: 2,
    nodes: [],
    outputs: sinkIds.map(sinkId => {
      const source = pairs.find(pair => pair.sinkId === sinkId)?.sourceId
      return { sinkId, from: source ? { source } : null }
    }),
  }
}

// Version 1: a chain per target, read as nodes

function stepBlock (step: Step): { block: Block, operand?: Ref } {
  switch (step.op) {
    case 'arithmetic':
    case 'compare': {
      const block = step.op === 'arithmetic'
        ? { op: 'arithmetic' as const, operator: step.operator, value: step.operand.kind === 'number' ? step.operand.value : 0 }
        : { op: 'compare' as const, operator: step.operator, value: step.operand.kind === 'number' ? step.operand.value : 0 }
      return step.operand.kind === 'source' ? { block, operand: { source: step.operand.id } } : { block }
    }
    default: {
      return { block: step }
    }
  }
}

/** A version 1 graph (a start and steps per target) as nodes, each chain on a row of its own. */
export function fromChains (chains: ChainGraph): FlowGraph {
  const graph: FlowGraph = { version: 2, nodes: [], outputs: [] }
  for (const output of chains.outputs) {
    let from: Ref | null
    const start = output.start
    if (start.kind === 'source') {
      from = { source: start.id }
    } else {
      const id = newNodeId(graph)
      graph.nodes.push(start.kind === 'constant'
        ? { id, block: { op: 'constant', value: start.value }, inputs: [] }
        : { id, block: { op: 'aggregate', fn: start.fn }, inputs: start.ids.map(source => ({ source })) })
      from = { node: id }
    }
    for (const step of output.steps) {
      const { block, operand } = stepBlock(step)
      const id = newNodeId(graph)
      const inputs: Array<Ref | null> = [from]
      if (block.op === 'arithmetic' || block.op === 'compare') {
        inputs.push(operand ?? null)
      }
      graph.nodes.push({ id, block, inputs })
      from = { node: id }
    }
    graph.outputs.push({ sinkId: output.sinkId, from })
  }
  return graph
}

// The header

const markers = { 1: 'basyx-studio-blocks/1', 2: 'basyx-studio-blocks/2' } as const

/** The script: the graph and the code's hash in a leading long comment, then the code. */
export function withHeader (graph: FlowGraph, code: string): string {
  const json = JSON.stringify(graph)
  // A long bracket level the JSON does not contain closes the comment safely.
  let level = '='
  while (json.includes(`]${level}]`)) {
    level += '='
  }
  return `--[${level}[ ${markers[2]} hash=${codeHash(code)}\n${json}\n]${level}]\n${code}`
}

/**
 * The graph of a script with a header of version 1 or 2; `edited` when the
 * code below it no longer matches its hash. `undefined` for a script without
 * one, or with one that is not exactly this editor's.
 */
export function readFlow (script: string): { graph: FlowGraph, edited: boolean } | undefined {
  // A script whose line ends were changed to CRLF keeps its blocks.
  const normalized = script.replaceAll('\r\n', '\n')
  const match = /^--\[(=+)\[ basyx-studio-blocks\/([12]) hash=([\da-f]{8})\n([\s\S]*?)\n\]\1\]\n/.exec(normalized)
  if (!match) {
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(match[4]!)
  } catch {
    return undefined
  }
  // The comment comes with the content, from anyone: a graph that is not
  // exactly this editor's counts as Lua, so its text never reaches code.
  let graph: FlowGraph | undefined
  if (match[2] === '1') {
    graph = isChainGraph(parsed) ? fromChains(parsed) : undefined
  } else if (isFlowGraph(parsed)) {
    graph = parsed
  }
  if (!graph) {
    return undefined
  }
  return { graph, edited: codeHash(normalized.slice(match[0].length)) !== match[3] }
}

// Checking a graph read from content, field by field

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const isOptionalNumber = (value: unknown) => value === undefined || isFiniteNumber(value)
const isConstant = (value: unknown) => isFiniteNumber(value) || isString(value) || typeof value === 'boolean'
const isUnit = (value: unknown) => isString(value) && Object.hasOwn(units, value)
const isWhole = (value: unknown, min: number, max: number) => isFiniteNumber(value) && Number.isInteger(value) && value >= min && value <= max
const oneOf = (value: unknown, options: readonly string[]) => isString(value) && options.includes(value)

function isBlock (value: unknown): value is Block {
  if (!isRecord(value) || !isString(value.op) || !Object.hasOwn(blockKinds, value.op)) {
    return false
  }
  switch (value.op as BlockOp) {
    case 'constant':
    case 'default': { return isConstant(value.value) }
    case 'aggregate': { return oneOf(value.fn, ['sum', 'mean', 'min', 'max', 'all', 'any', 'countTrue']) }
    case 'linear': { return isFiniteNumber(value.factor) && isFiniteNumber(value.offset) }
    case 'arithmetic': { return oneOf(value.operator, ['+', '-', '*', '/']) && isFiniteNumber(value.value) }
    case 'unit': { return isUnit(value.from) && isUnit(value.to) }
    case 'round': { return isFiniteNumber(value.digits) }
    case 'clamp': { return isOptionalNumber(value.min) && isOptionalNumber(value.max) }
    case 'compare': { return oneOf(value.operator, ['>', '>=', '<', '<=', '==', '~=']) && isFiniteNumber(value.value) }
    case 'map': {
      return Array.isArray(value.entries) && value.entries.every(entry => isRecord(entry) && isString(entry.from) && isString(entry.to))
        && (value.fallback === undefined || isString(value.fallback))
    }
    case 'convert': { return oneOf(value.to, ['number', 'string', 'boolean']) }
    default: { return isTextBlock(value) }
  }
}

/** The settings of JSON, text and register blocks. */
function isTextBlock (value: Record<string, unknown>): boolean {
  switch (value.op as BlockOp) {
    case 'jsonGet': { return isString(value.path) }
    case 'jsonObject': { return Array.isArray(value.keys) && value.keys.length > 0 && value.keys.every(key => isString(key)) }
    case 'format': { return isString(value.template) }
    case 'substring': { return isWhole(value.start, 1, 1e9) && (value.length === undefined || isWhole(value.length, 0, 1e9)) }
    case 'split': { return isString(value.separator) && isWhole(value.part, 1, 1e9) }
    case 'case': { return oneOf(value.to, ['upper', 'lower']) }
    case 'textTest': { return oneOf(value.test, ['contains', 'startsWith', 'endsWith']) && isString(value.text) }
    case 'replace': { return isString(value.find) && isString(value.with) }
    case 'registers': { return oneOf(value.type, ['int16', 'uint16', 'int32', 'uint32', 'float32']) && oneOf(value.order, ['high', 'low']) }
    case 'bit': { return isWhole(value.bit, 0, 52) }
    default: { return true }
  }
}

function isRef (value: unknown): value is Ref {
  return isRecord(value) && Object.keys(value).length === 1 && (isString(value.source) || isString(value.node))
}

/** Whether a parsed value is a graph of this editor: known blocks, refs to its own nodes, no cycle. */
export function isFlowGraph (value: unknown): value is FlowGraph {
  if (!isRecord(value) || value.version !== 2 || !Array.isArray(value.nodes) || !Array.isArray(value.outputs)) {
    return false
  }
  const ids = new Set<string>()
  for (const node of value.nodes) {
    if (!isRecord(node) || !isString(node.id) || !/^[\w-]{1,40}$/.test(node.id) || ids.has(node.id) || !isBlock(node.block)
      || !Array.isArray(node.inputs) || node.inputs.length > 100 || !node.inputs.every(input => input === null || isRef(input))
      || !isOptionalNumber(node.x) || !isOptionalNumber(node.y)) {
      return false
    }
    ids.add(node.id)
  }
  const known = (ref: Ref | null) => ref === null || 'source' in ref || ids.has(ref.node)
  const nodes = value.nodes as FlowNode[]
  if (!nodes.every(node => node.inputs.every(ref => known(ref)))) {
    return false
  }
  if (!value.outputs.every(output => isRecord(output) && isString(output.sinkId) && (output.from === null || isRef(output.from)) && known(output.from as Ref | null))) {
    return false
  }
  return orderNodes({ nodes }) !== undefined
}
