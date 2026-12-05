// What the blocks share: units, Lua literals and the hash of the code. And
// version 1 of the blocks (`basyx-studio-blocks/1`): per target, a value to
// start from (a source, an aggregate of sources or a constant) and a chain of
// steps. Version 2 (`flow.ts`) reads such headers as a chain of nodes.

export type Operand = { kind: 'source', id: string } | { kind: 'number', value: number }

export type Start
  = | { kind: 'source', id: string }
    | { kind: 'aggregate', fn: AggregateFunction, ids: string[] }
    | { kind: 'constant', value: number | boolean | string }

export type AggregateFunction = 'sum' | 'mean' | 'min' | 'max' | 'all' | 'any' | 'countTrue'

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

export type StepOp = Step['op']

export interface OutputBlock {
  sinkId: string
  start: Start
  steps: Step[]
}

export interface BlockGraph {
  version: 1
  outputs: OutputBlock[]
}

// Units: a factor (and for temperatures an offset) to a base unit per quantity.

interface Unit {
  quantity: string
  /** value in this unit × factor + offset = value in the base unit. */
  factor: number
  offset?: number
}

export const units: Record<string, Unit> = {
  'Cel': { quantity: 'temperature', factor: 1 },
  'K': { quantity: 'temperature', factor: 1, offset: -273.15 },
  'FAH': { quantity: 'temperature', factor: 5 / 9, offset: -32 * 5 / 9 },
  'Pa': { quantity: 'pressure', factor: 1 },
  'kPa': { quantity: 'pressure', factor: 1000 },
  'bar': { quantity: 'pressure', factor: 100_000 },
  'mbar': { quantity: 'pressure', factor: 100 },
  'psi': { quantity: 'pressure', factor: 6894.757293168 },
  'W': { quantity: 'power', factor: 1 },
  'kW': { quantity: 'power', factor: 1000 },
  'MW': { quantity: 'power', factor: 1_000_000 },
  'Wh': { quantity: 'energy', factor: 3600 },
  'kWh': { quantity: 'energy', factor: 3_600_000 },
  'MWh': { quantity: 'energy', factor: 3_600_000_000 },
  'J': { quantity: 'energy', factor: 1 },
  'kJ': { quantity: 'energy', factor: 1000 },
  'mV': { quantity: 'voltage', factor: 0.001 },
  'V': { quantity: 'voltage', factor: 1 },
  'kV': { quantity: 'voltage', factor: 1000 },
  'mA': { quantity: 'current', factor: 0.001 },
  'A': { quantity: 'current', factor: 1 },
  'Hz': { quantity: 'frequency', factor: 1 },
  'kHz': { quantity: 'frequency', factor: 1000 },
  'rpm': { quantity: 'frequency', factor: 1 / 60 },
  'mm': { quantity: 'length', factor: 0.001 },
  'cm': { quantity: 'length', factor: 0.01 },
  'm': { quantity: 'length', factor: 1 },
  'km': { quantity: 'length', factor: 1000 },
  'in': { quantity: 'length', factor: 0.0254 },
  'ft': { quantity: 'length', factor: 0.3048 },
  'ms': { quantity: 'time', factor: 0.001 },
  's': { quantity: 'time', factor: 1 },
  'min': { quantity: 'time', factor: 60 },
  'h': { quantity: 'time', factor: 3600 },
  'g': { quantity: 'mass', factor: 0.001 },
  'kg': { quantity: 'mass', factor: 1 },
  't': { quantity: 'mass', factor: 1000 },
  'l/min': { quantity: 'flow', factor: 1 / 60_000 },
  'm3/h': { quantity: 'flow', factor: 1 / 3600 },
  '%': { quantity: 'ratio', factor: 0.01 },
  '1': { quantity: 'ratio', factor: 1 },
}

/** The units one can convert a unit to: the same quantity. */
export function unitsLike (unit: string): string[] {
  const quantity = Object.hasOwn(units, unit) ? units[unit]!.quantity : undefined
  return quantity ? Object.keys(units).filter(name => units[name]!.quantity === quantity && name !== unit) : []
}

/** `to = from × factor + offset`, or `undefined` for units of different quantities. */
export function conversion (from: string, to: string): { factor: number, offset: number } | undefined {
  const a = Object.hasOwn(units, from) ? units[from] : undefined
  const b = Object.hasOwn(units, to) ? units[to] : undefined
  if (!a || !b || a.quantity !== b.quantity) {
    return undefined
  }
  // base = x·a.f + a.o; to = (base − b.o) / b.f
  return { factor: a.factor / b.factor, offset: ((a.offset ?? 0) - (b.offset ?? 0)) / b.factor }
}

// Lua literals and expressions

/** A number as a Lua literal: finite, with up to 15 significant digits. */
export function luaNumber (value: number): string {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${value} is not a finite number`)
  }
  const text = String(Number(value.toPrecision(15)))
  return text.startsWith('-') ? `(${text})` : text
}

/** A string as a Lua literal: quotes and controls escaped the way every Lua version reads them. */
export function luaString (value: string): string {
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

/** Text for a one-line comment: no line break can end it early. */
export function commentText (text: string): string {
  return text.replaceAll(/\s+/g, ' ')
}

/** FNV-1a (32 bit) of a text, as eight hex digits: enough to notice an edit. */
export function codeHash (text: string): string {
  let hash = 0x81_1C_9D_C5
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte
    hash = Math.imul(hash, 0x01_00_01_93) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

const arithmeticOperators: Record<string, string> = { '+': '+', '-': '-', '*': '*', '/': '/' }
const compareOperators: Record<string, string> = { '>': '>', '>=': '>=', '<': '<', '<=': '<=', '==': '==', '~=': '~=' }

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
