// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Block, FlowGraph, Ref } from './flow'
import { conversion, units } from './lua-blocks'

// Version 1 of the blocks (`basyx-studio-blocks/1`), as Studio 0.3.0 wrote
// them: per target, a value to start from (a source, an aggregate of
// sources or a constant) and a chain of steps. `readFlow` reads such a
// script as a graph of nodes (`fromChains`) while its code is still what
// 0.3.0 generated from the chains (`chainsToLua`). The generator below is a
// copy of 0.3.0's and must not change, or scripts saved by 0.3.0 would read
// as Lua changed by hand. The next save writes version 2.

// The functions of 0.3.0; later ones are version 2 only.
type AggregateFunction = 'sum' | 'mean' | 'min' | 'max' | 'all' | 'any' | 'countTrue'

export type Operand = { kind: 'source', id: string } | { kind: 'number', value: number }

export type Start
  = | { kind: 'source', id: string }
    | { kind: 'aggregate', fn: AggregateFunction, ids: string[] }
    | { kind: 'constant', value: number | boolean | string }

export type Step
  = | { op: 'linear', factor: number, offset: number }
    | { op: 'arithmetic', operator: '+' | '-' | '*' | '/', operand: Operand }
    | { op: 'unit', from: string, to: string }
    | { op: 'round', digits: number }
    | { op: 'clamp', min?: number, max?: number }
    | { op: 'abs' }
    | { op: 'compare', operator: '>' | '>=' | '<' | '<=' | '==' | '~=', operand: Operand }
    | { op: 'not' }
    | { op: 'map', entries: Array<{ from: string, to: string }>, fallback?: string }
    | { op: 'convert', to: 'number' | 'string' | 'boolean' }

export interface OutputBlock {
  sinkId: string
  start: Start
  steps: Step[]
}

export interface BlockGraph {
  version: 1
  outputs: OutputBlock[]
}

// The generator of 0.3.0

/** A number as a Lua literal: finite, with up to 15 significant digits. */
function luaNumber (value: number): string {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${value} is not a finite number`)
  }
  const text = String(Number(value.toPrecision(15)))
  return text.startsWith('-') ? `(${text})` : text
}

/** A string as a Lua literal: quotes and controls escaped the way every Lua version reads them. */
function luaString (value: string): string {
  let result = '"'
  for (const character of value) {
    const code = character.codePointAt(0)!
    if (character === '\\' || character === '"') {
      result += `\\${character}`
    } else if (character === '\n') {
      result += String.raw`\n`
    } else if (code < 32 || code === 127) {
      result += `\\${String(code).padStart(3, '0')}`
    } else {
      result += character
    }
  }
  return `${result}"`
}

function literal (value: number | boolean | string): string {
  if (typeof value === 'number') {
    return luaNumber(value)
  }
  return typeof value === 'boolean' ? String(value) : luaString(value)
}

function sourceExpression (id: string): string {
  return `sources[${luaString(id)}]`
}

function operandExpression (operand: Operand): string {
  return operand.kind === 'source' ? sourceExpression(operand.id) : luaNumber(operand.value)
}

/** The source IDs an output reads, for the check that they are all there. */
function sourcesOf (output: OutputBlock): string[] {
  const ids = new Set<string>()
  if (output.start.kind === 'source') {
    ids.add(output.start.id)
  } else if (output.start.kind === 'aggregate') {
    for (const id of output.start.ids) {
      ids.add(id)
    }
  }
  for (const step of output.steps) {
    if ((step.op === 'arithmetic' || step.op === 'compare') && step.operand.kind === 'source') {
      ids.add(step.operand.id)
    }
  }
  return [...ids]
}

const arithmeticOperators: Record<string, string> = { '+': '+', '-': '-', '*': '*', '/': '/' }
const compareOperators: Record<string, string> = { '>': '>', '>=': '>=', '<': '<', '<=': '<=', '==': '==', '~=': '~=' }

/** An operator of a fixed set; anything else is no block of this editor. */
function operator (table: Record<string, string>, value: string): string {
  const found = Object.hasOwn(table, value) ? table[value] : undefined
  if (found === undefined) {
    throw new TypeError(`${JSON.stringify(value)} is no operator of the blocks`)
  }
  return found
}

/** Text for a one-line comment: no line break can end it early. */
function commentText (text: string): string {
  return text.replaceAll(/\s+/g, ' ')
}

const numeric = (expression: string) => `num(${expression})`

function startExpression (start: Start): string {
  if (start.kind === 'source') {
    return sourceExpression(start.id)
  }
  if (start.kind === 'constant') {
    return literal(start.value)
  }
  const values = start.ids.map(id => sourceExpression(id))
  if (values.length === 0) {
    return 'nil'
  }
  switch (start.fn) {
    case 'sum': {
      return values.map(value => numeric(value)).join(' + ')
    }
    case 'mean': {
      return `(${values.map(value => numeric(value)).join(' + ')}) / ${values.length}`
    }
    case 'min': {
      return `math.min(${values.map(value => numeric(value)).join(', ')})`
    }
    case 'max': {
      return `math.max(${values.map(value => numeric(value)).join(', ')})`
    }
    case 'all': {
      return values.map(value => `${value} == true`).join(' and ')
    }
    case 'any': {
      return values.map(value => `${value} == true`).join(' or ')
    }
    case 'countTrue': {
      return values.map(value => `(${value} == true and 1 or 0)`).join(' + ')
    }
  }
}

/** `value * factor + offset`, without the parts that change nothing. */
function scaled (factor: number, offset: number): string {
  const product = factor === 1 ? 'num(value)' : `num(value) * ${luaNumber(factor)}`
  return offset === 0 ? product : `${product} + ${luaNumber(offset)}`
}

/** The Lua statements of a step, which change `value` in place. */
function stepStatements (step: Step): string[] {
  switch (step.op) {
    case 'linear': {
      return [`value = ${scaled(step.factor, step.offset)}`]
    }
    case 'arithmetic': {
      return [`value = num(value) ${operator(arithmeticOperators, step.operator)} ${numeric(operandExpression(step.operand))}`]
    }
    case 'unit': {
      const factors = conversion(step.from, step.to)
      return factors
        ? [`value = ${scaled(factors.factor, factors.offset)} -- ${commentText(step.from)} to ${commentText(step.to)}`]
        : [`-- ${commentText(step.from)} cannot be converted to ${commentText(step.to)}`]
    }
    case 'round': {
      const scale = luaNumber(10 ** Math.max(0, Math.min(10, Math.trunc(step.digits))))
      return [`value = math.floor(num(value) * ${scale} + 0.5) / ${scale}`]
    }
    case 'clamp': {
      return [
        ...(step.min === undefined ? [] : [`if num(value) < ${luaNumber(step.min)} then value = ${luaNumber(step.min)} end`]),
        ...(step.max === undefined ? [] : [`if num(value) > ${luaNumber(step.max)} then value = ${luaNumber(step.max)} end`]),
      ]
    }
    case 'abs': {
      return ['value = math.abs(num(value))']
    }
    case 'compare': {
      const op = operator(compareOperators, step.operator)
      // Equality compares as it is; an order compares numbers.
      return op === '==' || op === '~='
        ? [`value = value ${op} ${operandExpression(step.operand)}`]
        : [`value = num(value) ${op} ${numeric(operandExpression(step.operand))}`]
    }
    case 'not': {
      return ['value = not value']
    }
    case 'map': {
      // Keys compare as text, so 1, 1.0 and "1" all match "1".
      if (step.entries.length === 0) {
        return step.fallback === undefined ? [] : [`value = ${luaString(step.fallback)}`]
      }
      const lines = ['local key = text(value)']
      for (const [index, entry] of step.entries.entries()) {
        lines.push(`${index === 0 ? 'if' : 'elseif'} key == ${luaString(entry.from)} then value = ${luaString(entry.to)}`)
      }
      if (step.fallback !== undefined) {
        lines.push(`else value = ${luaString(step.fallback)}`)
      }
      lines.push('end')
      return lines
    }
    case 'convert': {
      if (step.to === 'number') {
        return ['value = tonumber(value)']
      }
      if (step.to === 'string') {
        return ['value = text(value)']
      }
      return ['value = value == true or value == "true" or (type(value) == "number" and value ~= 0)']
    }
  }
}

/**
 * Helpers the blocks use, the same in Lua 5.1 to 5.4: `num` turns numeric
 * text into a number and fails on anything else, as Lua's arithmetic does;
 * `text` writes whole numbers without the `.0` that Lua 5.3 and later add.
 */
const helpers = [
  'local function num(value)',
  '  local number = tonumber(value)',
  '  if number == nil then error("not a number: " .. tostring(value), 2) end',
  '  return number',
  'end',
  'local function text(value)',
  '  if type(value) == "number" and value == math.floor(value) and value > -1e15 and value < 1e15 then',
  '    return string.format("%d", value)',
  '  end',
  '  return tostring(value)',
  'end',
]

/** The body of `aimc_main` for the blocks: one guarded block per output. */
export function chainsToLua (graph: BlockGraph): string {
  const lines = [
    '-- Generated from blocks by BaSyx Studio. Changing the code here leaves the blocks.',
    ...helpers,
    'function aimc_main(sources)',
    '  local result = {}',
  ]
  for (const output of graph.outputs) {
    const ids = sourcesOf(output)
    // A target is written only when every source it needs has a value.
    const guard = ids.length > 0 ? ids.map(id => `${sourceExpression(id)} ~= nil`).join(' and ') : 'true'
    lines.push(`  -- ${commentText(output.sinkId)}`, `  if ${guard} then`, `    local value = ${startExpression(output.start)}`)
    for (const step of output.steps) {
      lines.push(...stepStatements(step).map(line => `    ${line}`))
    }
    lines.push(`    result[${luaString(output.sinkId)}] = value`, '  end')
  }
  lines.push('  return result', 'end', '')
  return lines.join('\n')
}

// Reading content

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const isOptionalNumber = (value: unknown) => value === undefined || isFiniteNumber(value)
const isUnit = (value: unknown) => isString(value) && Object.hasOwn(units, value)

function isOperand (value: unknown): boolean {
  return isRecord(value) && ((value.kind === 'source' && isString(value.id)) || (value.kind === 'number' && isFiniteNumber(value.value)))
}

function isStart (value: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }
  switch (value.kind) {
    case 'source': { return isString(value.id) }
    case 'constant': { return isFiniteNumber(value.value) || isString(value.value) || typeof value.value === 'boolean' }
    case 'aggregate': {
      return ['sum', 'mean', 'min', 'max', 'all', 'any', 'countTrue'].includes(value.fn as string) && Array.isArray(value.ids) && value.ids.every(id => isString(id))
    }
    default: { return false }
  }
}

function isStep (value: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }
  switch (value.op) {
    case 'linear': { return isFiniteNumber(value.factor) && isFiniteNumber(value.offset) }
    case 'arithmetic': { return Object.hasOwn(arithmeticOperators, value.operator as string) && isOperand(value.operand) }
    case 'unit': { return isUnit(value.from) && isUnit(value.to) }
    case 'round': { return isFiniteNumber(value.digits) }
    case 'clamp': { return isOptionalNumber(value.min) && isOptionalNumber(value.max) }
    case 'abs':
    case 'not': { return true }
    case 'compare': { return Object.hasOwn(compareOperators, value.operator as string) && isOperand(value.operand) }
    case 'map': {
      return Array.isArray(value.entries) && value.entries.every(entry => isRecord(entry) && isString(entry.from) && isString(entry.to))
        && (value.fallback === undefined || isString(value.fallback))
    }
    case 'convert': { return ['number', 'string', 'boolean'].includes(value.to as string) }
    default: { return false }
  }
}

/** Whether a parsed value is a block graph of this editor, field by field. */
export function isBlockGraph (value: unknown): value is BlockGraph {
  return isRecord(value) && value.version === 1 && Array.isArray(value.outputs) && value.outputs.every(output =>
    isRecord(output) && isString(output.sinkId) && isStart(output.start) && Array.isArray(output.steps) && output.steps.every(step => isStep(step)))
}

/** The blocks with a SourceId or SinkId renamed. */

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

/** A version 1 graph as nodes, each chain on a row of its own. */
export function fromChains (chains: BlockGraph): FlowGraph {
  const graph: FlowGraph = { version: 2, nodes: [], outputs: [] }
  const add = (block: Block, inputs: Array<Ref | null>): Ref => {
    const id = `n${graph.nodes.length + 1}`
    graph.nodes.push({ id, block, inputs })
    return { node: id }
  }
  for (const output of chains.outputs) {
    const { start } = output
    let from: Ref
    if (start.kind === 'source') {
      from = { source: start.id }
    } else if (start.kind === 'constant') {
      from = add({ op: 'constant', value: start.value }, [])
    } else {
      from = add({ op: 'aggregate', fn: start.fn }, start.ids.map(source => ({ source })))
    }
    for (const step of output.steps) {
      const { block, operand } = stepBlock(step)
      from = add(block, block.op === 'arithmetic' || block.op === 'compare' ? [from, operand ?? null] : [from])
    }
    graph.outputs.push({ sinkId: output.sinkId, from })
  }
  return graph
}
