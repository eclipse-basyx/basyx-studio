import type { BlockGraph, Operand, Start, Step } from './lua-blocks'
import { conversion, sourcesOf } from './lua-blocks'

// The blocks of a transformation as JavaScript, for tools that run no Lua,
// such as a Node-RED function node. It computes what the Lua of the same
// blocks computes (the tests run both): a target is written only while the
// sources it reads have values, `not` is Lua's (only false and nil are
// false), converting to a number gives nil for what Lua's `tonumber` refuses.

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
      return values.join(' + ')
    }
    case 'mean': {
      return `(${values.join(' + ')}) / ${values.length}`
    }
    case 'min': {
      return `Math.min(${values.join(', ')})`
    }
    case 'max': {
      return `Math.max(${values.join(', ')})`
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
  const product = factor === 1 ? 'value' : `value * ${literal(factor)}`
  return offset === 0 ? product : `${product} + ${literal(offset)}`
}

const operators: Record<string, string> = { '==': '===', '~=': '!==' }

function stepStatements (step: Step): string[] {
  switch (step.op) {
    case 'linear': {
      return [`value = ${scaled(step.factor, step.offset)};`]
    }
    case 'arithmetic': {
      return [`value = value ${step.operator} ${operandExpression(step.operand)};`]
    }
    case 'unit': {
      const factors = conversion(step.from, step.to)
      return factors ? [`value = ${scaled(factors.factor, factors.offset)}; // ${step.from} to ${step.to}`] : [`// ${step.from} cannot be converted to ${step.to}`]
    }
    case 'round': {
      const scale = literal(10 ** Math.max(0, Math.min(10, Math.trunc(step.digits))))
      return [`value = Math.floor(value * ${scale} + 0.5) / ${scale};`]
    }
    case 'clamp': {
      return [
        ...(step.min === undefined ? [] : [`if (value < ${literal(step.min)}) value = ${literal(step.min)};`]),
        ...(step.max === undefined ? [] : [`if (value > ${literal(step.max)}) value = ${literal(step.max)};`]),
      ]
    }
    case 'abs': {
      return ['value = Math.abs(value);']
    }
    case 'compare': {
      return [`value = value ${operators[step.operator] ?? step.operator} ${operandExpression(step.operand)};`]
    }
    case 'not': {
      return ['value = value === false || value == null;']
    }
    case 'map': {
      if (step.entries.length === 0) {
        return []
      }
      const lines = ['const key = String(value);']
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
        return ['value = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value)) ? Number(value) : null;']
      }
      if (step.to === 'string') {
        return ['value = String(value);']
      }
      return ['value = value === true || value === "true" || (typeof value === "number" && value !== 0);']
    }
  }
}

/**
 * The statements of a function of `sources` (values by SourceId) that
 * returns the values by SinkId, as the Lua of the blocks does.
 */
export function compileBlocksToJs (graph: BlockGraph): string {
  const lines = ['const result = {};']
  for (const output of graph.outputs) {
    const ids = sourcesOf(output)
    const guard = ids.length > 0 ? ids.map(id => `${sourceExpression(id)} != null`).join(' && ') : 'true'
    lines.push(`// ${output.sinkId.replaceAll(/\s+/g, ' ')}`, `if (${guard}) {`, `  let value = ${startExpression(output.start)};`)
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
