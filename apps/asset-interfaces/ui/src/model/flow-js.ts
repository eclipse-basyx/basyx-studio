// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Block, FlowGraph, FlowNode, Ref } from './flow'
import { inputCount, inputOptional, orderNodes } from './flow'
import { parsePath } from './flow-lua'
import { commentText, conversion } from './lua-blocks'

// A flow as JavaScript, for tools that run no Lua, such as a Node-RED
// function node. It computes what the Lua of the same flow computes (the
// tests run both on every block): a node computes only while its inputs have
// values; numbers come from numbers or numeric text and anything else fails,
// as in the Lua; numbers become text as Lua writes them; truth is Lua's
// (only false and nil are false); JSON objects and arrays become their JSON
// as text; part of text and length count characters; upper and lower case
// change ASCII letters only.

function literal (value: number | boolean | string): string {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`${value} is no number JavaScript and Lua share`)
  }
  return JSON.stringify(value)
}

const arithmetic: Record<string, string> = { '+': '+', '-': '-', '*': '*', '/': '/' }
const comparisons: Record<string, string> = { '>': '>', '>=': '>=', '<': '<', '<=': '<=', '==': '===', '~=': '!==' }

function operator (table: Record<string, string>, value: string): string {
  const found = Object.hasOwn(table, value) ? table[value] : undefined
  if (found === undefined) {
    throw new TypeError(`${JSON.stringify(value)} is no operator of the blocks`)
  }
  return found
}

/**
 * Lua's rules in JavaScript: `tonumber` (decimal and hex text, nothing else),
 * `num` (fails where Lua's arithmetic fails), `text` (Lua's `%.14g` for
 * numbers, whole numbers without `.0`, tables as JSON) and `mod` (Lua's `%`).
 */
const baseHelpers = String.raw`const isTable = (value) => value !== null && typeof value === "object";
const tonumber = (value) => {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) return Number(trimmed);
  const hex = /^([+-]?)0[xX]([\da-fA-F]+)$/.exec(trimmed);
  return hex ? (hex[1] === "-" ? -1 : 1) * Number.parseInt(hex[2], 16) : null;
};
const text = (value) => {
  if (isTable(value) && typeof jsonEncode === "function") return jsonEncode(value);
  if (typeof value !== "number") return value == null ? "nil" : String(value);
  if (Number.isNaN(value)) return "nan";
  if (!Number.isFinite(value)) return value > 0 ? "inf" : "-inf";
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  if (exponent < -4 || exponent >= 14) {
    const [mantissa, power] = value.toExponential(13).split("e");
    return mantissa.replace(/\.?0+$/, "") + "e" + (power.startsWith("-") ? "-" : "+") + power.replace(/^[+-]/, "").padStart(2, "0");
  }
  return String(Number(value.toPrecision(14)));
};
const num = (value) => {
  const number = tonumber(value);
  if (number === null) throw new TypeError("not a number: " + text(value));
  return number;
};
const mod = (a, b) => a - Math.floor(a / b) * b;`

/** JSON as the Lua of the blocks reads and writes it: `null` is a missing value, keys sorted, numbers as `text`. */
const jsonHelpers = String.raw`const jsonDecode = (value) => {
  try {
    return JSON.parse(value, (key, item) => (item === null ? undefined : item));
  } catch {
    return undefined;
  }
};
const jsonString = (value) => {
  let out = "";
  for (const character of value) {
    const code = character.codePointAt(0);
    const short = { 8: "\\b", 9: "\\t", 10: "\\n", 12: "\\f", 13: "\\r", 34: '\\"', 92: "\\\\" }[code];
    out += short ?? (code < 32 ? "\\u" + code.toString(16).padStart(4, "0") : character);
  }
  return '"' + out + '"';
};
const jsonEncode = (value) => {
  if (value == null) return "null";
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number") return Number.isFinite(value) ? text(value) : "null";
  if (typeof value === "string") return jsonString(value);
  if (Array.isArray(value)) {
    const parts = [];
    for (let index = 0; index < value.length; index++) parts.push(jsonEncode(value[index]));
    return "[" + parts.join(",") + "]";
  }
  if (isTable(value)) {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return "{" + keys.map((key) => jsonString(key) + ":" + jsonEncode(value[key])).join(",") + "}";
  }
  return jsonString(text(value));
};
const jsonGet = (value, path) => {
  for (const segment of path) {
    if (!isTable(value) || Array.isArray(value) !== (typeof segment === "number") || !Object.hasOwn(value, segment)) return undefined;
    value = value[segment];
  }
  return value;
};`

const splitHelper = `const splitPart = (s, separator, part) => {
  if (separator === "") return part === 1 ? s : undefined;
  return s.split(separator)[part - 1];
};`

const registerHelper = `const registers = (kind, highFirst, a, b) => {
  if (Array.isArray(a)) { b = a[1]; a = a[0]; } else if (isTable(a)) return undefined;
  if (a == null) return undefined;
  const first = mod(num(a), 65536);
  if (kind === "uint16") return first;
  if (kind === "int16") return first >= 32768 ? first - 65536 : first;
  if (b == null) return undefined;
  const second = mod(num(b), 65536);
  const [high, low] = highFirst ? [first, second] : [second, first];
  let word = high * 65536 + low;
  if (kind === "uint32") return word;
  if (kind === "int32") return word >= 2147483648 ? word - 4294967296 : word;
  let sign = 1;
  if (word >= 2147483648) { sign = -1; word -= 2147483648; }
  const exponent = Math.floor(word / 8388608);
  const mantissa = mod(word, 8388608);
  if (exponent === 255) return mantissa === 0 ? sign * Infinity : undefined;
  if (exponent === 0) return sign * mantissa * 2 ** -149;
  return sign * (1 + mantissa / 8388608) * 2 ** (exponent - 127);
};`

const hexHelper = String.raw`const hex = (value) => {
  const digits = text(value).replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, "").replace(/^0[xX]/, "");
  if (digits.length > 13 || !/^[\da-fA-F]+$/.test(digits)) return undefined;
  return Number.parseInt(digits, 16);
};`

function scaled (factor: number, offset: number): string {
  const product = factor === 1 ? 'num(value)' : `num(value) * ${literal(factor)}`
  return offset === 0 ? product : `${product} + ${literal(offset)}`
}

const aggregates = {
  sum: (values: string[]) => values.map(value => `num(${value})`).join(' + '),
  mean: (values: string[]) => `(${values.map(value => `num(${value})`).join(' + ')}) / ${values.length}`,
  min: (values: string[]) => `Math.min(${values.map(value => `num(${value})`).join(', ')})`,
  max: (values: string[]) => `Math.max(${values.map(value => `num(${value})`).join(', ')})`,
  all: (values: string[]) => values.map(value => `${value} === true`).join(' && '),
  any: (values: string[]) => values.map(value => `${value} === true`).join(' || '),
  countTrue: (values: string[]) => values.map(value => `(${value} === true ? 1 : 0)`).join(' + '),
}

function helpersOf (block: Block): string[] {
  switch (block.op) {
    case 'jsonParse':
    case 'jsonGet':
    case 'jsonObject':
    case 'jsonWrite': { return ['json'] }
    case 'split': { return ['split'] }
    case 'registers': { return ['registers'] }
    case 'hex': { return ['hex'] }
    default: { return [] }
  }
}

const whitespace = String.raw`[ \t\n\v\f\r]`

/** The statements of a block, which change `value` (its first input, or undefined). */
function statements (block: Block, inputs: Array<string | undefined>): string[] {
  const second = inputs[1]
  switch (block.op) {
    case 'constant': { return [`value = ${literal(block.value)};`] }
    case 'aggregate': {
      const wired = inputs.filter((input): input is string => input !== undefined)
      if (wired.length === 0) {
        return ['value = undefined;']
      }
      return block.fn === 'maxDeviation'
        // Left to right, keeping the larger as Lua's math.max does, so an infinite input gives infinity and not NaN.
        ? [`const mean = ${aggregates.mean(wired)};`, `value = [${wired.map(value => `Math.abs(num(${value}) - mean)`).join(', ')}].reduce((max, deviation) => (max < deviation ? deviation : max));`]
        : [`value = ${aggregates[block.fn](wired)};`]
    }
    case 'linear': { return [`value = ${scaled(block.factor, block.offset)};`] }
    case 'arithmetic': { return [`value = num(value) ${operator(arithmetic, block.operator)} num(${second ?? literal(block.value)});`] }
    case 'unit': {
      const factors = conversion(block.from, block.to)
      return factors
        ? [`value = ${scaled(factors.factor, factors.offset)}; // ${commentText(block.from)} to ${commentText(block.to)}`]
        : [`value = undefined; // ${commentText(block.from)} cannot be converted to ${commentText(block.to)}`]
    }
    case 'round': {
      const scale = `1e${Math.max(0, Math.min(10, Math.trunc(block.digits)))}`
      return [`value = Math.floor(num(value) * ${scale} + 0.5) / ${scale};`]
    }
    case 'clamp': {
      return [
        ...(block.min === undefined ? [] : [`if (num(value) < ${literal(block.min)}) value = ${literal(block.min)};`]),
        ...(block.max === undefined ? [] : [`if (num(value) > ${literal(block.max)}) value = ${literal(block.max)};`]),
      ]
    }
    case 'abs': { return ['value = Math.abs(num(value));'] }
    case 'compare': {
      const op = operator(comparisons, block.operator)
      const operand = second ?? literal(block.value)
      return op === '===' || op === '!==' ? [`value = value ${op} ${operand};`] : [`value = num(value) ${op} num(${operand});`]
    }
    case 'not': { return ['value = value === false || value == null;'] }
    case 'map': {
      if (block.entries.length === 0) {
        return block.fallback === undefined ? [] : [`value = ${literal(block.fallback)};`]
      }
      const lines = ['const key = text(value);']
      for (const [index, entry] of block.entries.entries()) {
        lines.push(`${index === 0 ? 'if' : '} else if'} (key === ${literal(entry.from)}) {`, `  value = ${literal(entry.to)};`)
      }
      if (block.fallback !== undefined) {
        lines.push('} else {', `  value = ${literal(block.fallback)};`)
      }
      lines.push('}')
      return lines
    }
    case 'convert': {
      if (block.to === 'number') {
        return ['value = tonumber(value) ?? undefined;']
      }
      return block.to === 'string' ? ['value = text(value);'] : ['value = value === true || value === "true" || (typeof value === "number" && value !== 0);']
    }
    default: { return textStatements(block, inputs) }
  }
}

/** The statements of JSON, text, register, logic and function blocks. */
function textStatements (block: Block, inputs: Array<string | undefined>): string[] {
  const second = inputs[1]
  switch (block.op) {
    case 'jsonParse': { return ['if (!isTable(value)) value = jsonDecode(text(value));'] }
    case 'jsonGet': {
      const path = parsePath(block.path)
      if (!path) {
        return ['value = undefined; // the path cannot be read']
      }
      return path.length === 0 ? [] : [`value = jsonGet(value, ${JSON.stringify(path)});`]
    }
    case 'jsonObject': {
      // Without a prototype, a key such as __proto__ is a key, as in Lua.
      const lines = ['value = Object.create(null);']
      for (const [index, key] of block.keys.entries()) {
        if (inputs[index] !== undefined) {
          lines.push(`if (${inputs[index]} != null) value[${literal(key)}] = ${inputs[index]};`)
        }
      }
      return lines
    }
    case 'jsonWrite': { return ['value = jsonEncode(value);'] }
    case 'format': {
      const branches = inputs.flatMap((input, index) => (input === undefined ? [] : [`if (k === ${index + 1}) return text(${input});`]))
      return [String.raw`value = ${literal(block.template)}.replace(/\{(\d+)\}/g, (match, digits) => { const k = Number(digits); ${branches.join(' ')} return match; });`]
    }
    case 'substring': {
      const end = block.length === undefined ? '' : `, ${block.start - 1 + block.length}`
      return [`value = Array.from(text(value)).slice(${block.start - 1}${end}).join("");`]
    }
    case 'split': { return [`value = splitPart(text(value), ${literal(block.separator)}, ${block.part});`] }
    case 'trim': { return [`value = text(value).replace(/^${whitespace}+|${whitespace}+$/g, "");`] }
    case 'case': {
      return block.to === 'upper'
        ? ['value = text(value).replace(/[a-z]+/g, (part) => part.toUpperCase());']
        : ['value = text(value).replace(/[A-Z]+/g, (part) => part.toLowerCase());']
    }
    case 'textTest': {
      const needle = second === undefined ? literal(block.text) : `text(${second})`
      const method = { contains: 'includes', startsWith: 'startsWith', endsWith: 'endsWith' }[block.test]
      return [`value = text(value).${method}(${needle});`]
    }
    case 'replace': {
      return block.find === '' ? ['value = text(value);'] : [`value = text(value).split(${literal(block.find)}).join(${literal(block.with)});`]
    }
    case 'length': { return ['value = Array.from(text(value)).length;'] }
    case 'registers': { return [`value = registers(${literal(block.type)}, ${block.order === 'high'}, value, ${second ?? 'undefined'});`] }
    case 'bit': { return [`value = mod(Math.floor(num(value) / 2 ** ${block.bit}), 2) === 1;`] }
    case 'hex': { return ['value = hex(value);'] }
    case 'ifElse': { return [`value = value !== false ? ${second ?? 'undefined'} : ${inputs[2] ?? 'undefined'};`] }
    case 'default': { return [`if (value == null) value = ${second ?? literal(block.value)};`] }
    case 'lua': { throw new TypeError('A Lua block does not run in JavaScript') }
    default: { return [] }
  }
}

function refExpression (ref: Ref, index: Map<string, number>): string {
  return 'source' in ref ? `sources[${JSON.stringify(ref.source)}]` : `v[${index.get(ref.node)}]`
}

function nodeLines (node: FlowNode, index: Map<string, number>, trace: boolean): string[] {
  const count = inputCount(node)
  const names: Array<string | undefined> = []
  const reads: string[] = []
  const guards: string[] = []
  for (let position = 0; position < count; position++) {
    const ref = node.inputs[position] ?? null
    if (!ref) {
      if (!inputOptional(node.block, position, false)) {
        return [`// ${node.id}: ${node.block.op}, an input is not wired`]
      }
      names.push(undefined)
      continue
    }
    const name = `in${position + 1}`
    names.push(name)
    reads.push(`const ${name} = ${refExpression(ref, index)};`)
    if (!inputOptional(node.block, position, true)) {
      guards.push(`${name} != null`)
    }
  }
  const body = [`let value = ${names[0] ?? 'undefined'};`, ...statements(node.block, names), `v[${index.get(node.id)}] = value;`]
  if (trace) {
    body.push(`trace[${JSON.stringify(node.id)}] = isTable(value) ? jsonEncode(value) : value;`)
  }
  const lines = [`// ${node.id}: ${node.block.op}`, '{', ...reads.map(line => `  ${line}`)]
  if (guards.length > 0) {
    lines.push(`  if (${guards.join(' && ')}) {`, ...body.map(line => `    ${line}`), '  }')
  } else {
    lines.push(...body.map(line => `  ${line}`))
  }
  lines.push('}')
  return lines
}

/**
 * The statements of a function of `sources` (values by SourceId) that
 * returns the values by SinkId, as the Lua of the flow does. With `trace`,
 * it returns `{ result, trace }` with each node's value.
 */
export function flowToJs (graph: FlowGraph, options: { trace?: boolean } = {}): string {
  const ordered = orderNodes(graph)
  if (!ordered) {
    throw new TypeError('The blocks form a cycle')
  }
  const index = new Map(ordered.map((node, position) => [node.id, position + 1]))
  const needs = new Set(ordered.flatMap(node => helpersOf(node.block)))
  if (options.trace) {
    needs.add('json')
  }
  const lines = baseHelpers.split('\n')
  if (needs.has('json')) {
    lines.push(...jsonHelpers.split('\n'))
  }
  for (const [name, helper] of [['split', splitHelper], ['registers', registerHelper], ['hex', hexHelper]] as const) {
    if (needs.has(name)) {
      lines.push(...helper.split('\n'))
    }
  }
  lines.push('const v = [];', 'const result = Object.create(null);')
  if (options.trace) {
    lines.push('const trace = Object.create(null);')
  }
  for (const node of ordered) {
    lines.push(...nodeLines(node, index, !!options.trace))
  }
  for (const output of graph.outputs) {
    if (!output.from) {
      continue
    }
    lines.push(`// ${commentText(output.sinkId)}`, '{', `  let value = ${refExpression(output.from, index)};`)
    if (needs.has('json')) {
      lines.push('  if (isTable(value)) value = jsonEncode(value);')
    }
    lines.push(`  if (value != null) result[${JSON.stringify(output.sinkId)}] = value;`, '}')
  }
  lines.push(options.trace ? 'return { result, trace };' : 'return result;')
  return lines.join('\n')
}
