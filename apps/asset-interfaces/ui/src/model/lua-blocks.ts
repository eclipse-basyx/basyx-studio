// No-code transformations: per target, a value to start from (a source, an
// aggregate of sources or a constant) and a chain of steps, compiled to the
// Lua that AIMC 2.0 stores (`aimc_main(sources)`, IDTA 02027 1.4). The Lua
// uses a subset that Lua 5.1 to 5.4 run alike (no `//`, no bitwise
// operators, no integer-only behaviour), so any Data Mapping Processor can
// run it. The blocks travel with the script in a leading long comment,
// with a hash of the code below it: other tools see plain Lua, and a code
// that no longer matches its hash was edited by hand.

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
export function sourcesOf (output: OutputBlock): string[] {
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
export function commentText (text: string): string {
  return text.replaceAll(/\s+/g, ' ')
}

/** Coerced to a number the same way in Lua and in the JavaScript of the blocks (`num`). */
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
function generateCode (graph: BlockGraph): string {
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

/** FNV-1a (32 bit) of a text, as eight hex digits: enough to notice an edit. */
export function codeHash (text: string): string {
  let hash = 0x81_1C_9D_C5
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte
    hash = Math.imul(hash, 0x01_00_01_93) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

const marker = 'basyx-studio-blocks/1'

/** The Lua of the blocks, with the blocks and the code's hash in a leading long comment. */
export function compileBlocks (graph: BlockGraph): string {
  const code = generateCode(graph)
  const json = JSON.stringify(graph)
  // A long bracket level the JSON does not contain closes the comment safely.
  let level = '='
  while (json.includes(`]${level}]`)) {
    level += '='
  }
  return `--[${level}[ ${marker} hash=${codeHash(code)}\n${json}\n]${level}]\n${code}`
}

/**
 * The blocks of a script that `compileBlocks` wrote; `edited` when the code
 * below them no longer matches their hash. `undefined` for a script without
 * blocks.
 */
export function readBlocks (script: string): { graph: BlockGraph, edited: boolean } | undefined {
  // A script whose line ends were changed to CRLF keeps its blocks.
  const normalized = script.replaceAll('\r\n', '\n')
  const match = /^--\[(=+)\[ basyx-studio-blocks\/1 hash=([\da-f]{8})\n([\s\S]*?)\n\]\1\]\n/.exec(normalized)
  if (!match) {
    return undefined
  }
  let graph: unknown
  try {
    graph = JSON.parse(match[3]!)
  } catch {
    return undefined
  }
  // The comment comes with the content, from anyone: blocks that are not
  // exactly this editor's count as Lua, so their text never reaches code.
  if (!isBlockGraph(graph)) {
    return undefined
  }
  return { graph, edited: codeHash(normalized.slice(match[0].length)) !== match[2] }
}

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
export function renameInBlocks (graph: BlockGraph, kind: 'source' | 'sink', from: string, to: string): BlockGraph {
  const id = (value: string) => (value === from ? to : value)
  const operand = (value: Operand): Operand => (value.kind === 'source' ? { kind: 'source', id: id(value.id) } : value)
  return {
    version: 1,
    outputs: graph.outputs.map(output => kind === 'sink'
      ? { ...output, sinkId: id(output.sinkId) }
      : {
          ...output,
          start: output.start.kind === 'source'
            ? { kind: 'source', id: id(output.start.id) }
            : (output.start.kind === 'aggregate' ? { ...output.start, ids: output.start.ids.map(value => id(value)) } : output.start),
          steps: output.steps.map(step => (step.op === 'arithmetic' || step.op === 'compare' ? { ...step, operand: operand(step.operand) } : step)),
        }),
  }
}

/** Blocks that pass each source to the target with the same ID: a start when a mapping gets a transformation. */
export function passThrough (pairs: Array<{ sourceId: string, sinkId: string }>, sinkIds: string[]): BlockGraph {
  return {
    version: 1,
    outputs: sinkIds.map(sinkId => {
      const source = pairs.find(pair => pair.sinkId === sinkId)?.sourceId
      return { sinkId, start: source ? { kind: 'source', id: source } : { kind: 'constant', value: 0 }, steps: [] }
    }),
  }
}
