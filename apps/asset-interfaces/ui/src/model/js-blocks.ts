import type { BlockGraph, Operand, Start, Step } from './lua-blocks'
import { commentText, conversion, sourcesOf } from './lua-blocks'

// The blocks of a transformation as JavaScript, for tools that run no Lua,
// such as a Node-RED function node. It computes what the Lua of the same
// blocks computes (the tests run both): a target is written only while the
// sources it reads have values; numbers come from numbers or numeric text
// and anything else fails, as in the Lua; numbers become text as Lua writes
// them; `not` is Lua's (only false and nil are false); converting to a
// number gives nil for what Lua's `tonumber` refuses.

function literal (value: number | boolean | string): string {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`${value} is no number JavaScript and Lua share`)
  }
  return JSON.stringify(value)
}

function sourceExpression (id: string): string {
  return `sources[${JSON.stringify(id)}]`
}

function operandExpression (operand: Operand): string {
  return operand.kind === 'source' ? sourceExpression(operand.id) : literal(operand.value)
}

const arithmeticOperators: Record<string, string> = { '+': '+', '-': '-', '*': '*', '/': '/' }
const compareOperators: Record<string, string> = { '>': '>', '>=': '>=', '<': '<', '<=': '<=', '==': '===', '~=': '!==' }

/** An operator of a fixed set; anything else is no block of this editor. */
function operator (table: Record<string, string>, value: string): string {
  const found = Object.hasOwn(table, value) ? table[value] : undefined
  if (found === undefined) {
    throw new TypeError(`${JSON.stringify(value)} is no operator of the blocks`)
  }
  return found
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
    return 'null'
  }
  switch (start.fn) {
    case 'sum': {
      return values.map(value => numeric(value)).join(' + ')
    }
    case 'mean': {
      return `(${values.map(value => numeric(value)).join(' + ')}) / ${values.length}`
    }
    case 'min': {
      return `Math.min(${values.map(value => numeric(value)).join(', ')})`
    }
    case 'max': {
      return `Math.max(${values.map(value => numeric(value)).join(', ')})`
    }
    case 'all': {
      return values.map(value => `${value} === true`).join(' && ')
    }
    case 'any': {
      return values.map(value => `${value} === true`).join(' || ')
    }
    case 'countTrue': {
      return values.map(value => `(${value} === true ? 1 : 0)`).join(' + ')
    }
  }
}

function scaled (factor: number, offset: number): string {
  const product = factor === 1 ? 'num(value)' : `num(value) * ${literal(factor)}`
  return offset === 0 ? product : `${product} + ${literal(offset)}`
}

function stepStatements (step: Step): string[] {
  switch (step.op) {
    case 'linear': {
      return [`value = ${scaled(step.factor, step.offset)};`]
    }
    case 'arithmetic': {
      return [`value = num(value) ${operator(arithmeticOperators, step.operator)} ${numeric(operandExpression(step.operand))};`]
    }
    case 'unit': {
      const factors = conversion(step.from, step.to)
      return factors
        ? [`value = ${scaled(factors.factor, factors.offset)}; // ${commentText(step.from)} to ${commentText(step.to)}`]
        : [`// ${commentText(step.from)} cannot be converted to ${commentText(step.to)}`]
    }
    case 'round': {
      const scale = literal(10 ** Math.max(0, Math.min(10, Math.trunc(step.digits))))
      return [`value = Math.floor(num(value) * ${scale} + 0.5) / ${scale};`]
    }
    case 'clamp': {
      return [
        ...(step.min === undefined ? [] : [`if (num(value) < ${literal(step.min)}) value = ${literal(step.min)};`]),
        ...(step.max === undefined ? [] : [`if (num(value) > ${literal(step.max)}) value = ${literal(step.max)};`]),
      ]
    }
    case 'abs': {
      return ['value = Math.abs(num(value));']
    }
    case 'compare': {
      const op = operator(compareOperators, step.operator)
      return op === '===' || op === '!=='
        ? [`value = value ${op} ${operandExpression(step.operand)};`]
        : [`value = num(value) ${op} ${numeric(operandExpression(step.operand))};`]
    }
    case 'not': {
      return ['value = value === false || value == null;']
    }
    case 'map': {
      if (step.entries.length === 0) {
        return step.fallback === undefined ? [] : [`value = ${literal(step.fallback)};`]
      }
      const lines = ['const key = text(value);']
      for (const [index, entry] of step.entries.entries()) {
        lines.push(`${index === 0 ? 'if' : '} else if'} (key === ${literal(entry.from)}) {`, `  value = ${literal(entry.to)};`)
      }
      if (step.fallback !== undefined) {
        lines.push('} else {', `  value = ${literal(step.fallback)};`)
      }
      lines.push('}')
      return lines
    }
    case 'convert': {
      if (step.to === 'number') {
        return ['value = tonumber(value);']
      }
      if (step.to === 'string') {
        return ['value = text(value);']
      }
      return ['value = value === true || value === "true" || (typeof value === "number" && value !== 0);']
    }
  }
}

/**
 * Lua's rules for the blocks, in JavaScript: `tonumber` (decimal and hex
 * text, nothing else), `num` (fails where Lua's arithmetic fails), and
 * `text` (Lua's `%.14g` for numbers, whole numbers without `.0`).
 */
const helpers = String.raw`const tonumber = (value) => {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) return Number(trimmed);
  const hex = /^([+-]?)0[xX]([\da-fA-F]+)$/.exec(trimmed);
  return hex ? (hex[1] === "-" ? -1 : 1) * Number.parseInt(hex[2], 16) : null;
};
const text = (value) => {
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
};`

/**
 * The statements of a function of `sources` (values by SourceId) that
 * returns the values by SinkId, as the Lua of the blocks does.
 */
export function compileBlocksToJs (graph: BlockGraph): string {
  const lines = [...helpers.split('\n'), 'const result = Object.create(null);']
  for (const output of graph.outputs) {
    const ids = sourcesOf(output)
    const guard = ids.length > 0 ? ids.map(id => `${sourceExpression(id)} != null`).join(' && ') : 'true'
    lines.push(`// ${commentText(output.sinkId)}`, `if (${guard}) {`, `  let value = ${startExpression(output.start)};`)
    for (const step of output.steps) {
      // Each step in a block of its own, so names such as `key` do not clash.
      const statements = stepStatements(step)
      if (statements.some(line => line.startsWith('const '))) {
        lines.push('  {', ...statements.map(line => `    ${line}`), '  }')
      } else {
        lines.push(...statements.map(line => `  ${line}`))
      }
    }
    lines.push(`  if (value != null) result[${JSON.stringify(output.sinkId)}] = value;`, '}')
  }
  lines.push('return result;')
  return lines.join('\n')
}
