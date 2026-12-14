// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AggregateFunction, Block, FlowGraph, Ref } from '../../apps/asset-interfaces/ui/src/model/flow'
import type { LuaValue } from '../../apps/asset-interfaces/ui/src/model/lua-run'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { LuaFactory } from 'wasmoon'
import { addAtWireEnd, blockSummary, dropEnd, insertOnPair, insertOnWire, keyAction, nodeIdOf, parseConstant, refItems, removeById, wireEnds } from '../../apps/asset-interfaces/ui/src/editor/blocks'
import { addNode, blockKinds, depths, insertNode, isFlowGraph, maxInputs, maxNodes, missingInputs, moveNode, passThrough, removeInput, removeNode, renameInFlow, resizeInputs, setBlock, sourcesRead, unplaced, wireInput, wireOutput, withHeader, wouldCycle } from '../../apps/asset-interfaces/ui/src/model/flow'
import { flowToJs } from '../../apps/asset-interfaces/ui/src/model/flow-js'
import { compileFlow, flowToLua, functionCheck, nodeAtLine, parsePath, readFlow } from '../../apps/asset-interfaces/ui/src/model/flow-lua'
import { codeHash, conversion, luaNumber, luaString, unitsLike } from '../../apps/asset-interfaces/ui/src/model/lua-blocks'
import { checkLua, issueMarkers } from '../../apps/asset-interfaces/ui/src/model/lua-check'
import { runTransformation } from '../../apps/asset-interfaces/ui/src/model/lua-run'

// Transformations as a flow of blocks: each block compiled to portable Lua,
// run in real Lua 5.4 (wasmoon, as the editor's test does), and to the
// JavaScript of the Node-RED export, which must compute the same.

const factory = new LuaFactory()
type Sources = Record<string, LuaValue>

async function runLua (graph: FlowGraph, sources: Sources) {
  const result = await runTransformation(factory, compileFlow(graph), sources)
  if (!result.ok) {
    throw new Error(result.error)
  }
  return result.outputs
}

/** The code as a function of `sources`, with only the globals of a Node-RED function node besides JavaScript's own. */
function jsFunction<T> (code: string): (sources: Record<string, unknown>) => T {
  return runInNewContext(`(function (sources) {\n${code}\n})`, { Buffer, console, Date, setTimeout, clearTimeout }) as (sources: Record<string, unknown>) => T
}

function runJs (graph: FlowGraph, sources: Sources): Record<string, unknown> {
  const run = jsFunction<Record<string, unknown>>(flowToJs(graph))
  return { ...run(Object.fromEntries(Object.entries(sources).filter(([, value]) => value !== null))) }
}

/** Blocks one after another from the source `x` to the target `out`; a block's other inputs read the sources `y` and `z`. */
function chain (...blocks: Array<Block | [Block, ...Array<Ref | null>]>): FlowGraph {
  const graph: FlowGraph = { version: 2, nodes: [], outputs: [] }
  let from: Ref = { source: 'x' }
  for (const [index, entry] of blocks.entries()) {
    const [block, ...rest] = Array.isArray(entry) ? entry : [entry]
    const id = `n${index + 1}`
    const inputs: Array<Ref | null> = [from, ...rest]
    graph.nodes.push({ id, block, inputs })
    from = { node: id }
  }
  graph.outputs.push({ sinkId: 'out', from })
  return graph
}

/** Runs both and checks they agree with each other and with `expected` (`undefined`: the target is not written). */
async function expectBoth (graph: FlowGraph, sources: Sources, expected: unknown) {
  const label = JSON.stringify(graph.nodes.map(node => node.block))
  const lua = (await runLua(graph, sources)).out ?? undefined
  const js = runJs(graph, sources).out
  if (typeof expected === 'number') {
    expect(lua as number, label).toBeCloseTo(expected, 9)
    expect(js as number, label).toBeCloseTo(expected, 9)
  } else {
    expect(lua, label).toEqual(expected)
    expect(js, label).toEqual(expected)
  }
}

const y: Ref = { source: 'y' }
const z: Ref = { source: 'z' }

describe('blocks', () => {
  it('compiles the arithmetic, logic and value blocks to Lua and JavaScript that agree', async () => {
    const cases: Array<[FlowGraph, Sources, unknown]> = [
      [chain(), { x: 4 }, 4],
      [chain({ op: 'linear', factor: 0.1, offset: -5 }), { x: 100 }, 5],
      [chain([{ op: 'arithmetic', operator: '*', value: 0 }, y]), { x: 230, y: 2 }, 460],
      [chain({ op: 'arithmetic', operator: '-', value: -2 }), { x: 1 }, 3],
      [chain({ op: 'arithmetic', operator: '+', value: 1 }), { x: '1' }, 2],
      [chain({ op: 'unit', from: 'FAH', to: 'Cel' }, { op: 'round', digits: 1 }), { x: 212 }, 100],
      [chain({ op: 'unit', from: 'Cel', to: 'K' }), { x: 0 }, 273.15],
      [chain({ op: 'round', digits: 2 }), { x: 3.14159 }, 3.14],
      [chain({ op: 'clamp', min: 0, max: 10 }), { x: 12 }, 10],
      [chain({ op: 'clamp', min: 0 }), { x: -3 }, 0],
      [chain({ op: 'abs' }), { x: -3 }, 3],
      [chain({ op: 'compare', operator: '>', value: 70 }), { x: 71 }, true],
      [chain({ op: 'compare', operator: '>', value: 3 }), { x: '5' }, true],
      [chain([{ op: 'compare', operator: '~=', value: 0 }, y], { op: 'not' }), { x: 1, y: 1 }, true],
      [chain({ op: 'not' }), { x: 0 }, false],
      [chain({ op: 'map', entries: [{ from: '1', to: 'running' }, { from: '2', to: 'stopped' }], fallback: 'unknown' }), { x: 2 }, 'stopped'],
      [chain({ op: 'map', entries: [{ from: '1', to: 'running' }], fallback: 'unknown' }), { x: 9 }, 'unknown'],
      [chain({ op: 'map', entries: [], fallback: 'none' }), { x: 1 }, 'none'],
      [chain({ op: 'map', entries: [{ from: 'true', to: 'on' }] }), { x: true }, 'on'],
      [chain({ op: 'convert', to: 'number' }), { x: '42.5' }, 42.5],
      [chain({ op: 'convert', to: 'number' }), { x: '0x10' }, 16],
      [chain({ op: 'convert', to: 'number' }), { x: 'abc' }, undefined],
      [chain({ op: 'convert', to: 'boolean' }), { x: 1 }, true],
      [chain({ op: 'convert', to: 'string' }), { x: 0.1 }, '0.1'],
      // Whole numbers are text without the ".0" of Lua 5.3 and later.
      [chain({ op: 'arithmetic', operator: '/', value: 2 }, { op: 'convert', to: 'string' }), { x: 10 }, '5'],
      [chain({ op: 'round', digits: 0 }, { op: 'map', entries: [{ from: '1', to: 'on' }], fallback: 'off' }), { x: 1.2 }, 'on'],
      [chain({ op: 'constant', value: 'ok' }), {}, 'ok'],
      [chain([{ op: 'ifElse' }, y, z]), { x: true, y: 'a', z: 'b' }, 'a'],
      [chain([{ op: 'ifElse' }, y, z]), { x: false, y: 'a', z: 'b' }, 'b'],
      [chain([{ op: 'ifElse' }, y, z]), { x: 0, y: 'a', z: 'b' }, 'a'],
      [chain([{ op: 'ifElse' }, y, z]), { x: true, y: null, z: 'b' }, undefined],
      [chain({ op: 'default', value: 7 }), { x: null }, 7],
      [chain({ op: 'default', value: 7 }), { x: 3 }, 3],
      [chain([{ op: 'default', value: 7 }, y]), { x: null, y: 'from y' }, 'from y'],
    ]
    for (const [graph, sources, expected] of cases) {
      await expectBoth(graph, sources, expected)
    }
  })

  it('combines any number of inputs', async () => {
    const aggregate = (fn: AggregateFunction): FlowGraph => ({
      version: 2,
      nodes: [{ id: 'n1', block: { op: 'aggregate', fn }, inputs: [{ source: 'a' }, { source: 'b' }, { source: 'c' }] }],
      outputs: [{ sinkId: 'out', from: { node: 'n1' } }],
    })
    await expectBoth(aggregate('mean'), { a: 1, b: 2, c: 6 }, 3)
    await expectBoth(aggregate('sum'), { a: '1', b: 2, c: 3 }, 6)
    await expectBoth(aggregate('max'), { a: '10', b: 9, c: 1 }, 10)
    await expectBoth(aggregate('min'), { a: 4, b: 9, c: 1 }, 1)
    await expectBoth(aggregate('all'), { a: true, b: false, c: true }, false)
    await expectBoth(aggregate('any'), { a: true, b: false, c: false }, true)
    await expectBoth(aggregate('countTrue'), { a: true, b: false, c: true }, 2)
    // Phase voltages: the largest of 0.11, 1.22 and 1.11 V from their average.
    await expectBoth(aggregate('maxDeviation'), { a: 230.3467, b: 231.6765, c: 229.3467 }, 231.6765 - (230.3467 + 231.6765 + 229.3467) / 3)
    await expectBoth(aggregate('maxDeviation'), { a: 5, b: '5', c: 5 }, 0)
    // The farthest value below the average: without the absolute value this would be 3.
    await expectBoth(aggregate('maxDeviation'), { a: 10, b: 10, c: 1 }, 6)
    // An infinite input (a float32 register can be one) gives infinity in both, not NaN.
    await expectBoth(aggregate('maxDeviation'), { a: 1, b: Infinity, c: 1 }, Infinity)
    const one: FlowGraph = { version: 2, nodes: [{ id: 'n1', block: { op: 'aggregate', fn: 'maxDeviation' }, inputs: [{ source: 'a' }] }], outputs: [{ sinkId: 'out', from: { node: 'n1' } }] }
    await expectBoth(one, { a: 4 }, 0)
    // A missing input leaves it out.
    await expectBoth(aggregate('sum'), { a: 1, b: null, c: 3 }, undefined)
  })

  it('reads, builds and writes JSON alike in Lua and JavaScript', async () => {
    const parse: Block = { op: 'jsonParse' }
    const get = (path: string): Block => ({ op: 'jsonGet', path })
    const write: Block = { op: 'jsonWrite' }
    await expectBoth(chain(parse, get('temp.value')), { x: '{"temp":{"value":21.5},"hum":40}' }, 21.5)
    await expectBoth(chain(parse, get('a[2].b')), { x: '{"a":[1,2,{"b":"c"}]}' }, 'c')
    await expectBoth(chain(parse, get('[1]')), { x: '[10,20]' }, 20)
    await expectBoth(chain(parse, get('a.length')), { x: '{"a":[1]}' }, undefined)
    await expectBoth(chain(parse, get('a[0]')), { x: '{"a":{"0":1}}' }, undefined)
    await expectBoth(chain(parse, get('missing.deeper')), { x: '{"a":1}' }, undefined)
    await expectBoth(chain(parse, get('a')), { x: '{"a":null}' }, undefined)
    await expectBoth(chain(parse), { x: 'not json' }, undefined)
    await expectBoth(chain(parse), { x: '{"a":1} trailing' }, undefined)
    await expectBoth(chain(parse), { x: '01' }, undefined)
    await expectBoth(chain(parse), { x: '42' }, 42)
    await expectBoth(chain(parse), { x: String.raw`"é😀\n"` }, 'é😀\n')
    // Written with sorted keys, `null` kept in arrays, empty arrays and objects as they came.
    await expectBoth(chain(parse, write), { x: String.raw`{"b":1,"a":[true,null,"x\n\u0001"],"c":{},"d":[],"e":null,"f":0.5}` }, String.raw`{"a":[true,null,"x\n\u0001"],"b":1,"c":{},"d":[],"f":0.5}`)
    // A table written to a target is its JSON.
    await expectBoth(chain(parse, get('a')), { x: '{"a":{"y":[1,2],"x":"é"}}' }, '{"x":"é","y":[1,2]}')
    await expectBoth(chain(write), { x: 'say "hi"' }, String.raw`"say \"hi\""`)
    await expectBoth(chain(write), { x: 1e-7 }, '1e-07')

    const object: FlowGraph = {
      version: 2,
      nodes: [{ id: 'n1', block: { op: 'jsonObject', keys: ['temp', 'unit', 'note'] }, inputs: [{ source: 'x' }, { source: 'y' }, { source: 'z' }] }],
      outputs: [{ sinkId: 'out', from: { node: 'n1' } }],
    }
    await expectBoth(object, { x: 21.5, y: '°C', z: null }, '{"temp":21.5,"unit":"°C"}')
  })

  it('works on text alike in Lua and JavaScript', async () => {
    await expectBoth(chain({ op: 'substring', start: 2, length: 3 }), { x: 'abcdef' }, 'bcd')
    await expectBoth(chain({ op: 'substring', start: 2 }), { x: 'abcdef' }, 'bcdef')
    await expectBoth(chain({ op: 'substring', start: 9 }), { x: 'abc' }, '')
    await expectBoth(chain({ op: 'split', separator: ',', part: 2 }), { x: 'a,b,c' }, 'b')
    await expectBoth(chain({ op: 'split', separator: ', ', part: 3 }), { x: 'a, b, c' }, 'c')
    await expectBoth(chain({ op: 'split', separator: ',', part: 5 }), { x: 'a,b' }, undefined)
    await expectBoth(chain({ op: 'split', separator: '', part: 1 }), { x: 'ab' }, 'ab')
    await expectBoth(chain({ op: 'trim' }), { x: ' \t a b \n' }, 'a b')
    await expectBoth(chain({ op: 'case', to: 'upper' }), { x: 'abc-ü' }, 'ABC-ü')
    await expectBoth(chain({ op: 'case', to: 'lower' }), { x: 'ABC-Ü' }, 'abc-Ü')
    await expectBoth(chain({ op: 'textTest', test: 'contains', text: 'l.o' }), { x: 'hel.lo' }, false)
    await expectBoth(chain({ op: 'textTest', test: 'contains', text: 'l.l' }), { x: 'hel.lo' }, true)
    await expectBoth(chain({ op: 'textTest', test: 'startsWith', text: 'he' }), { x: 'hello' }, true)
    await expectBoth(chain({ op: 'textTest', test: 'endsWith', text: '' }), { x: 'hello' }, true)
    await expectBoth(chain({ op: 'textTest', test: 'endsWith', text: 'hello!' }), { x: 'hello' }, false)
    await expectBoth(chain([{ op: 'textTest', test: 'endsWith', text: '' }, y]), { x: 'hello', y: 'lo' }, true)
    await expectBoth(chain({ op: 'replace', find: '%-', with: '%1' }), { x: 'a%-b%-c' }, 'a%1b%1c')
    await expectBoth(chain({ op: 'replace', find: '', with: 'x' }), { x: 'ab' }, 'ab')
    await expectBoth(chain({ op: 'length' }), { x: 'é1' }, 2)
    await expectBoth(chain({ op: 'length' }), { x: 12.5 }, 4)

    const format: FlowGraph = {
      version: 2,
      nodes: [{ id: 'n1', block: { op: 'format', template: 'T={1} H={2} {3} %d' }, inputs: [{ source: 'x' }, { source: 'y' }] }],
      outputs: [{ sinkId: 'out', from: { node: 'n1' } }],
    }
    await expectBoth(format, { x: 21.5, y: 40 }, 'T=21.5 H=40 {3} %d')
  })

  it('decodes registers, bits and hex alike in Lua and JavaScript', async () => {
    const registers = (type: 'int16' | 'uint16' | 'int32' | 'uint32' | 'float32', order: 'high' | 'low' = 'high'): Block => ({ op: 'registers', type, order })
    await expectBoth(chain([registers('float32'), y]), { x: 0x41_C8, y: 0 }, 25)
    await expectBoth(chain([registers('float32', 'low'), y]), { x: 0, y: 0x41_C8 }, 25)
    await expectBoth(chain([registers('float32'), y]), { x: 0xC0_49, y: 0x0F_DB }, -3.141592741012573)
    await expectBoth(chain([registers('float32'), y]), { x: 0, y: 1 }, 2 ** -149)
    await expectBoth(chain([registers('float32'), y]), { x: 0x7F_C0, y: 0 }, undefined)
    await expectBoth(chain(registers('int16')), { x: 65_535 }, -1)
    await expectBoth(chain(registers('int16')), { x: -1 }, -1)
    await expectBoth(chain(registers('uint16')), { x: -1 }, 65_535)
    await expectBoth(chain([registers('uint32'), y]), { x: 1, y: 2 }, 65_538)
    await expectBoth(chain([registers('int32'), y]), { x: 0xFF_FF, y: 0xFF_FE }, -2)
    await expectBoth(chain(registers('uint32')), { x: 1 }, undefined)
    // The words as a JSON array.
    await expectBoth(chain({ op: 'jsonParse' }, registers('float32')), { x: '[16840, 0]' }, 25)
    await expectBoth(chain({ op: 'bit', bit: 3 }), { x: 8 }, true)
    await expectBoth(chain({ op: 'bit', bit: 0 }), { x: 8 }, false)
    await expectBoth(chain({ op: 'bit', bit: 0 }), { x: -1 }, true)
    await expectBoth(chain({ op: 'hex' }), { x: ' 0x1F ' }, 31)
    await expectBoth(chain({ op: 'hex' }), { x: 'ff' }, 255)
    await expectBoth(chain({ op: 'hex' }), { x: 'zz' }, undefined)
    await expectBoth(chain({ op: 'hex' }), { x: '0x' }, undefined)
    // Past 15 digits, both write and read the same number.
    await expectBoth(chain({ op: 'bit', bit: 50 }), { x: 2_251_799_813_685_247 }, true)
    await expectBoth(chain({ op: 'bit', bit: 51 }), { x: 2_251_799_813_685_247 }, false)
    await expectBoth(chain({ op: 'arithmetic', operator: '+', value: 2_251_799_813_685_247 }), { x: 0 }, 2_251_799_813_685_247)
  })

  it('rounds large whole numbers without overflowing the integers of Lua 5.3 and later', async () => {
    await expectBoth(chain({ op: 'round', digits: 10 }), { x: 1_000_000_000 }, 1e9)
    await expectBoth(chain({ op: 'round', digits: 0 }), { x: 2.5 }, 3)
  })

  it('writes JSON objects and arrays as their JSON where text is wanted', async () => {
    await expectBoth(chain([{ op: 'jsonObject', keys: ['a'] }], { op: 'convert', to: 'string' }), { x: 1 }, '{"a":1}')
    await expectBoth(chain({ op: 'jsonParse' }, { op: 'convert', to: 'string' }), { x: '[1,2]' }, '[1,2]')
    await expectBoth(chain({ op: 'jsonParse' }, { op: 'format', template: 'v={1}' }), { x: '{"a":1}' }, 'v={"a":1}')
    await expectBoth(chain({ op: 'jsonParse' }, { op: 'length' }), { x: '{"a":1}' }, 7)
    await expectBoth(chain({ op: 'jsonParse' }, { op: 'registers', type: 'uint16', order: 'high' }), { x: '{"a":1}' }, undefined)
  })

  it('counts characters in part of text and length, and writes numbers as Lua 5.1 does', async () => {
    await expectBoth(chain({ op: 'substring', start: 1, length: 3 }), { x: 'Größe' }, 'Grö')
    await expectBoth(chain({ op: 'substring', start: 4 }), { x: 'Größe' }, 'ße')
    await expectBoth(chain({ op: 'substring', start: 9, length: 2 }), { x: 'Größe' }, '')
    await expectBoth(chain({ op: 'length' }), { x: 'Größe 🙂' }, 7)
    await expectBoth(chain({ op: 'convert', to: 'string' }), { x: 1e15 }, '1e+15')
    await expectBoth(chain({ op: 'convert', to: 'string' }), { x: 0.1 }, '0.1')
    await expectBoth(chain({ op: 'convert', to: 'string' }), { x: 12 }, '12')
  })

  it('passes a template\'s inputs as a table, so more than 60 load in Lua 5.1', async () => {
    const inputs = Array.from({ length: 70 }, (_, index): Ref => ({ source: `s${index + 1}` }))
    const graph: FlowGraph = { version: 2, nodes: [{ id: 'n1', block: { op: 'format', template: '{1}-{70}-{71}' }, inputs }], outputs: [{ sinkId: 'out', from: { node: 'n1' } }] }
    const sources = Object.fromEntries(inputs.map((_, index) => [`s${index + 1}`, index + 1]))
    await expectBoth(graph, sources, '1-70-{71}')
    expect(flowToLua(graph)).not.toMatch(/function\(k\)[^\n]*in70/)
  })

  it('writes a lone UTF-16 surrogate as U+FFFD, so it cannot end a Lua string', async () => {
    expect(luaString('a\uD800b')).toBe('"a\uFFFDb"')
    expect(luaString('🙂')).toBe('"🙂"')
    const graph: FlowGraph = { version: 2, nodes: [{ id: 'n1', block: { op: 'aggregate', fn: 'sum' }, inputs: [{ source: '\uD800' }, { source: '] error(4242, 0) --\uD800' }] }], outputs: [{ sinkId: 'out', from: { node: 'n1' } }] }
    const result = await runTransformation(factory, compileFlow(graph), { x: 1 })
    expect(result).toMatchObject({ ok: true, globals: [] })
  })

  it('reads and builds JSON objects by their own keys only', async () => {
    await expectBoth(chain({ op: 'jsonParse' }, { op: 'jsonGet', path: 'constructor' }), { x: '{"a":1}' }, undefined)
    await expectBoth(chain({ op: 'jsonParse' }, { op: 'jsonGet', path: 'a.toString' }), { x: '{"a":{"b":1}}' }, undefined)
    await expectBoth(chain([{ op: 'jsonObject', keys: ['__proto__', 'a'] }, y]), { x: 1, y: 2 }, '{"__proto__":1,"a":2}')
  })

  it('computes a node only while its inputs have values, and reuses one result for several targets', async () => {
    const graph: FlowGraph = {
      version: 2,
      nodes: [
        { id: 'p', block: { op: 'jsonParse' }, inputs: [{ source: 'payload' }] },
        { id: 't', block: { op: 'jsonGet', path: 'temp' }, inputs: [{ node: 'p' }] },
        { id: 'h', block: { op: 'jsonGet', path: 'hum' }, inputs: [{ node: 'p' }] },
        { id: 'k', block: { op: 'unit', from: 'Cel', to: 'K' }, inputs: [{ node: 't' }] },
        { id: 'loose', block: { op: 'abs' }, inputs: [null] },
      ],
      outputs: [
        { sinkId: 'temperature', from: { node: 'k' } },
        { sinkId: 'humidity', from: { node: 'h' } },
        { sinkId: 'raw', from: { source: 'payload' } },
        { sinkId: 'none', from: null },
      ],
    }
    expect(await runLua(graph, { payload: '{"temp":20,"hum":40}' })).toEqual({ temperature: 293.15, humidity: 40, raw: '{"temp":20,"hum":40}' })
    expect(runJs(graph, { payload: '{"temp":20,"hum":40}' })).toEqual({ temperature: 293.15, humidity: 40, raw: '{"temp":20,"hum":40}' })
    expect(await runLua(graph, { payload: '{"hum":40}' })).toEqual({ humidity: 40, raw: '{"hum":40}' })
    expect(await runLua(graph, { payload: null })).toEqual({})
  })

  it('writes Lua that Lua 5.1 runs too and that keeps no state, with every block', async () => {
    const everyBlock = (ops: string[]) => {
      const graph: FlowGraph = { version: 2, nodes: [], outputs: [] }
      for (const [index, op] of ops.entries()) {
        graph.nodes.push({ id: `n${index}`, block: blockKinds[op as Block['op']].create(), inputs: [index === 0 ? { source: 'x' } : { node: `n${index - 1}` }, { source: 'y' }] })
      }
      graph.outputs.push({ sinkId: 'out "quoted"\n', from: { node: `n${graph.nodes.length - 1}` } })
      return graph
    }
    const script = compileFlow(everyBlock(Object.keys(blockKinds)))
    expect(checkLua(script)).toEqual([])
    const result = await runTransformation(factory, script, { x: 1, y: 2 })
    expect(result).toMatchObject({ ok: true, globals: [] })
    // Function blocks have no JavaScript.
    expect(() => jsFunction(flowToJs(everyBlock(Object.keys(blockKinds).filter(op => op !== 'lua'))))).not.toThrow()
  })

  it('runs function blocks as the body of a function of their inputs, in Lua only', async () => {
    const code = (text: string): Block => ({ op: 'lua', code: text })
    expect(await runLua(chain([code('local spread = math.max(in1, in2) - in3\nreturn spread'), { source: 'y' }, { source: 'z' }]), { x: 5, y: 7, z: 2 })).toEqual({ out: 5 })
    // Nothing returned leaves the target unwritten; a long string keeps its lines as typed.
    expect((await runLua(chain(code('local unused = in1')), { x: 1 })).out).toBeUndefined()
    expect(await runLua(chain(code('return [[a\n  b]]')), { x: 1 })).toEqual({ out: 'a\n  b' })
    expect(() => flowToJs(chain(code('return in1')))).toThrow(/Lua block/)
    // The saved script computes what the test shows: tables as their JSON, and the JSON helpers there.
    expect(await runLua(chain(code('return { a = in1 }')), { x: 1 })).toEqual({ out: '{"a":1}' })
    expect(await runLua(chain(code('return json_decode(in1).t')), { x: '{"t":5}' })).toEqual({ out: 5 })
  })

  it('finds the block of a line where a run fails', async () => {
    const graph = chain({ op: 'abs' }, { op: 'lua', code: 'local half = in1 / 2\nreturn half.x' }, { op: 'round', digits: 0 })
    const failed = await runTransformation(factory, flowToLua(graph, { trace: true }), { x: -4 })
    expect(failed).toMatchObject({ ok: false })
    expect(nodeAtLine(graph, (failed as { line: number }).line, { trace: true })).toBe('n2')
    // Code with a line `  end` or a comment like the generator's does not confuse it.
    const broken = chain({ op: 'lua', code: 'if in1 then\n  end\n  -- n9: abs\nreturn in1 +' })
    const syntax = await runTransformation(factory, flowToLua(broken, { trace: true }), { x: 1 })
    expect(nodeAtLine(broken, (syntax as { line: number }).line, { trace: true })).toBe('n1')
    // Lines of the helpers and the entry point belong to no block.
    expect(nodeAtLine(graph, 1, { trace: true })).toBeUndefined()
  })

  it('compiles a function block\'s code alone, without running it, with its lines from 2', async () => {
    const check = async (code: string) => runTransformation(factory, functionCheck(code, 2), {})
    expect(await check('return in1 + in2')).toMatchObject({ ok: true })
    expect(await check('error("runs")')).toMatchObject({ ok: true })
    expect(await check('local a = 1\nreturn a +')).toMatchObject({ ok: false })
    expect(await check('local a = ...')).toMatchObject({ ok: false, line: 2 })
    // Code that closes the function early leaves an `end` over and does not compile.
    expect(await check('end; error("ran")')).toMatchObject({ ok: false, error: expect.not.stringContaining('ran') })
  })

  it('computes a phase voltage imbalance from Combine, Calculate and Scale', async () => {
    const phases: Ref[] = [{ source: 'l1' }, { source: 'l2' }, { source: 'l3' }]
    const graph: FlowGraph = {
      version: 2,
      nodes: [
        { id: 'mean', block: { op: 'aggregate', fn: 'mean' }, inputs: phases },
        { id: 'deviation', block: { op: 'aggregate', fn: 'maxDeviation' }, inputs: phases },
        { id: 'ratio', block: { op: 'arithmetic', operator: '/', value: 1 }, inputs: [{ node: 'deviation' }, { node: 'mean' }] },
        { id: 'percent', block: { op: 'linear', factor: 100, offset: 0 }, inputs: [{ node: 'ratio' }] },
      ],
      outputs: [{ sinkId: 'out', from: { node: 'percent' } }],
    }
    const [l1, l2, l3] = [230.3467, 231.6765, 229.3467]
    const average = (l1 + l2 + l3) / 3
    const imbalance = Math.max(Math.abs(l1 - average), Math.abs(l2 - average), Math.abs(l3 - average)) / average * 100
    await expectBoth(graph, { l1, l2, l3 }, imbalance)
  })

  it('returns every node\'s value for the test', async () => {
    const graph = chain({ op: 'jsonParse' }, { op: 'jsonGet', path: 'a' }, { op: 'arithmetic', operator: '*', value: 2 })
    const result = await runTransformation(factory, withTrace(graph), { x: '{"a":{"b":[1]}}' })
    expect(result).toMatchObject({ ok: false })
    const fine = await runTransformation(factory, withTrace(graph), { x: '{"a":3}' })
    expect(fine).toMatchObject({ ok: true, outputs: { out: 6 }, trace: { n1: '{"a":3}', n2: 3, n3: 6 } })
    const run = jsFunction<{ trace: Record<string, unknown> }>(flowToJs(graph, { trace: true }))
    expect({ ...run({ x: '{"a":3}' }).trace }).toEqual({ n1: '{"a":3}', n2: 3, n3: 6 })
  })
})

function withTrace (graph: FlowGraph): string {
  return flowToLua(graph, { trace: true })
}

describe('the editor\'s texts', () => {
  const t = (key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ''}`

  it('shows a function block\'s first line of code on its card', () => {
    const node = (code: string) => ({ block: { op: 'lua', code } as Block, inputs: [] })
    expect(blockSummary(t, node('\n  local a = in1  \nreturn a'))).toBe('local a = in1')
    expect(blockSummary(t, node(''))).toBe('blocks.about.lua')
  })

  it('marks what the checks find, by line', () => {
    expect(issueMarkers('local a = 1\nreturn os.exit()', t)).toEqual([{ line: 2, severity: 'error', message: 'lua.forbidden{"found":"os.exit"}' }])
  })
})

describe('the graph', () => {
  it('reads its header back, notices code edited by hand and takes only graphs of this editor', () => {
    const graph = chain({ op: 'abs' })
    const script = compileFlow(graph)
    expect(script.startsWith('--[=[ basyx-studio-blocks/2 rev=1\n')).toBe(true)
    expect(readFlow(script)).toEqual({ graph, edited: false })
    expect(readFlow(script.replace('math.abs(num(value))', 'math.abs(num(value)) * 2'))).toEqual({ graph, edited: true })
    expect(readFlow(script.replaceAll('\n', '\r\n'))).toEqual({ graph, edited: false })
    expect(readFlow('function aimc_main(s) return {} end')).toBeUndefined()
    // The hash proves nothing: code other than the graph's is shown as Lua, whatever hash the header has.
    const forged = 'function aimc_main(sources) return { out = 9999 } end\n'
    expect(readFlow(withHeader(graph, forged))?.edited).toBe(true)
    // A revision of the generator this Studio does not know (a newer one) is Lua.
    expect(readFlow(script.replace('rev=1', 'rev=2'))).toBeUndefined()
    // A graph too large to show is Lua too, and reading it does not fail.
    const large: FlowGraph = { version: 2, nodes: [], outputs: [] }
    for (let index = maxNodes + 1; index > 0; index--) {
      large.nodes.push({ id: `n${index}`, block: { op: 'abs' }, inputs: [index > 1 ? { node: `n${index - 1}` } : { source: 'x' }] })
    }
    expect(readFlow(withHeader(large, ''))).toBeUndefined()
    expect(isFlowGraph({ ...large, nodes: large.nodes.slice(0, maxNodes).map((node, index) => ({ ...node, inputs: index === maxNodes - 1 ? [{ source: 'x' }] : node.inputs })) })).toBe(true)
    // JSON that contains the comment's closing bracket gets a longer one.
    const tricky = chain({ op: 'constant', value: ']=]' })
    expect(readFlow(compileFlow(tricky))?.graph).toEqual(tricky)
    const code = chain({ op: 'lua', code: 'return "]=]" .. [==[]]]==]' })
    expect(readFlow(compileFlow(code))).toEqual({ graph: code, edited: false })
    expect(isFlowGraph(chain({ op: 'lua', code: 1 as unknown as string }))).toBe(false)

    const tamper = (change: (graph: Record<string, any>) => void) => {
      const lines = script.split('\n')
      const json = JSON.parse(lines[1]!) as Record<string, any>
      change(json)
      lines[1] = JSON.stringify(json)
      return lines.join('\n')
    }
    // An operator that carries code, a key of Object.prototype, refs to nodes that do not exist, a cycle.
    expect(readFlow(tamper(json => {
      json.nodes[0].block = { op: 'arithmetic', operator: '+ 0; INJECTED()', value: 1 }
    }))).toBeUndefined()
    expect(readFlow(tamper(json => {
      json.nodes[0].block = { op: 'unit', from: '__proto__', to: 'constructor' }
    }))).toBeUndefined()
    expect(readFlow(tamper(json => {
      json.nodes[0].block = { op: 'toString' }
    }))).toBeUndefined()
    expect(readFlow(tamper(json => {
      json.outputs[0].from = { node: 'nope' }
    }))).toBeUndefined()
    expect(readFlow(tamper(json => {
      json.nodes[0].inputs = [{ node: 'n1' }]
    }))).toBeUndefined()
    expect(readFlow(tamper(json => {
      json.nodes[0].id = 'a"b'
    }))).toBeUndefined()
    expect(isFlowGraph({ version: 2, nodes: [], outputs: [{ sinkId: 'x', from: { source: 'a', node: 'b' } }] })).toBe(false)
    // Comments in the generated code keep to one line.
    expect(flowToJs({ version: 2, nodes: [], outputs: [{ sinkId: 'a\nINJECTED()', from: { source: 'x' } }] })).not.toMatch(/^INJECTED/m)
    expect(flowToLua({ version: 2, nodes: [], outputs: [{ sinkId: 'a\nINJECTED()', from: { source: 'x' } }] })).not.toMatch(/^INJECTED/m)
    expect(() => flowToJs(chain({ op: 'arithmetic', operator: '%' as '+', value: 1 }))).toThrow(/no operator/)
  })

  it('reads the blocks Studio 0.3.0 saved (version 1) as nodes that compute the same', async () => {
    const script = readFileSync(new URL('fixtures/asset-interfaces/blocks-v1-studio-0.3.0.lua', import.meta.url), 'utf8')
    const read = readFlow(script)!
    expect(read.edited).toBe(false)
    expect(read.graph.nodes.map(node => node.block.op)).toEqual(['unit', 'arithmetic', 'aggregate', 'compare', 'map', 'constant', 'unit', 'round', 'linear'])
    const sources = { x: 2000, y: 3 }
    const stored = await runTransformation(factory, script, sources)
    expect(stored).toMatchObject({ ok: true, outputs: { a: 6, b: 'high', c: 'on' } })
    expect(await runLua(read.graph, sources)).toEqual((stored as { outputs: unknown }).outputs)
    expect(runJs(read.graph, sources)).toEqual((stored as { outputs: unknown }).outputs)
    expect(readFlow(script.replace('local result = {}', 'local result = { 1 }'))?.edited).toBe(true)
    expect(readFlow(script.replace('"steps":[]', '"steps":[{"op":"nope"}]'))).toBeUndefined()
    // Saved again, it is version 2.
    expect(compileFlow(read.graph)).toMatch(/^--\[=\[ basyx-studio-blocks\/2 rev=1\n/)
  })

  it('reads every start and step of version 1 as nodes that compute what 0.3.0\'s Lua did', async () => {
    const script = readFileSync(new URL('fixtures/asset-interfaces/blocks-v1-studio-0.3.0-every-kind.lua', import.meta.url), 'utf8')
    const read = readFlow(script)!
    expect(read.edited).toBe(false)
    const inputs = [
      { x: 2000, y: 3, z: true, t: false, n: '41.5', b: 'true', s: 'on' },
      // Not `n: 'abc'`: 0.3.0's Lua stops there with an error, the graph leaves only that target unwritten.
      { x: -12.345, y: 0, z: false, t: false, n: '-3', b: 0, s: 'off' },
      { x: 300, y: 450, z: true, t: true, n: 7, b: 'false', s: 'standby' },
      { x: 7 },
    ]
    for (const sources of inputs) {
      const stored = await runTransformation(factory, script, sources)
      expect(stored.ok, JSON.stringify(sources)).toBe(true)
      const outputs = (stored as { outputs: Record<string, unknown> }).outputs
      expect(await runLua(read.graph, sources), JSON.stringify(sources)).toEqual(outputs)
      expect(runJs(read.graph, sources), JSON.stringify(sources)).toEqual(outputs)
    }
  })

  it('edits the graph: insert on a wire, wire, remove, rename, and refuses cycles', () => {
    let graph = passThrough([{ sourceId: 'x', sinkId: 'out' }], ['out', 'other'])
    expect(graph.outputs).toEqual([{ sinkId: 'out', from: { source: 'x' } }, { sinkId: 'other', from: null }])
    const inserted = insertNode(graph, { op: 'abs' }, { source: 'x' }, { sinkId: 'out' })
    graph = inserted.graph
    expect(graph.outputs[0]!.from).toEqual({ node: inserted.id })
    const second = insertNode(graph, { op: 'round', digits: 1 }, { node: inserted.id }, { sinkId: 'out' })
    graph = second.graph
    expect(depths(graph)).toEqual(new Map([[inserted.id, 1], [second.id, 2]]))
    expect(wouldCycle(graph, { node: second.id }, inserted.id)).toBe(true)
    expect(wireInput(graph, inserted.id, 0, { node: second.id })).toBe(graph)
    graph = wireOutput(graph, 'other', { node: inserted.id })
    graph = setBlock(graph, inserted.id, { op: 'arithmetic', operator: '+', value: 1 })
    expect(graph.nodes[0]!.inputs).toEqual([{ source: 'x' }, null])
    graph = removeNode(graph, inserted.id)
    expect(graph.outputs).toEqual([{ sinkId: 'out', from: { node: second.id } }, { sinkId: 'other', from: { source: 'x' } }])
    expect(graph.nodes[0]!.inputs).toEqual([{ source: 'x' }])
    graph = renameInFlow(graph, 'source', 'x', 'w')
    expect(sourcesRead(graph)).toEqual(['w'])
    expect(renameInFlow(graph, 'sink', 'out', 'total').outputs[0]!.sinkId).toBe('total')
    expect(addNode(graph, { op: 'aggregate', fn: 'sum' }).graph.nodes.at(-1)!.inputs).toEqual([null])
  })

  it('inserts into a block\'s input, sizes, moves and unplaces blocks, and removes one input with its key', () => {
    let graph = chain({ op: 'abs' })
    const inserted = insertNode(graph, { op: 'round', digits: 0 }, { source: 'x' }, { node: 'n1', input: 0 })
    graph = inserted.graph
    expect(graph.nodes.find(node => node.id === 'n1')!.inputs).toEqual([{ node: inserted.id }])
    expect(graph.nodes.find(node => node.id === inserted.id)!.inputs).toEqual([{ source: 'x' }])

    const sum = addNode(graph, { op: 'aggregate', fn: 'sum' }, { x: 10, y: 20 })
    graph = resizeInputs(sum.graph, sum.id, 3)
    expect(graph.nodes.at(-1)).toMatchObject({ x: 10, y: 20, inputs: [null, null, null] })
    expect(resizeInputs(graph, sum.id, 500).nodes.at(-1)!.inputs).toHaveLength(maxInputs)
    expect(resizeInputs(graph, sum.id, 0).nodes.at(-1)!.inputs).toHaveLength(1)
    graph = moveNode(graph, sum.id, 10.4, 30.6)
    expect(graph.nodes.at(-1)).toMatchObject({ x: 10, y: 31 })
    expect(unplaced(graph).nodes.at(-1)).not.toHaveProperty('x')
    expect(isFlowGraph({ ...graph, nodes: [{ id: 'n', block: { op: 'aggregate', fn: 'sum' }, inputs: Array.from({ length: maxInputs + 1 }, () => null) }] })).toBe(false)

    // Removing the key "unit" keeps "note" wired to what it read.
    const object: FlowGraph = { version: 2, nodes: [{ id: 'o', block: { op: 'jsonObject', keys: ['temp', 'unit', 'note'] }, inputs: [{ source: 'x' }, { source: 'y' }, { source: 'z' }] }], outputs: [] }
    expect(removeInput(object, 'o', 1).nodes[0]).toEqual({ id: 'o', block: { op: 'jsonObject', keys: ['temp', 'note'] }, inputs: [{ source: 'x' }, { source: 'z' }] })
    expect(missingInputs({ block: { op: 'arithmetic', operator: '+', value: 1 }, inputs: [null, null] })).toEqual([0])
    expect(missingInputs({ block: { op: 'ifElse' }, inputs: [] })).toEqual([0])
  })
})

describe('editing in the graph', () => {
  it('decides what a key does, by where it was pressed and whether the graph can be edited', () => {
    const edit = { command: false, canEdit: true, selected: true, focus: 'graph' as const }
    const ctrl = { ...edit, command: true }
    expect(['Delete', 'Backspace', 'Enter', ' ', 'Escape', 'ArrowLeft', 'q'].map(key => keyAction(key, edit))).toEqual(['remove', 'remove', 'open', 'open', 'deselect', 'nudge', undefined])
    expect(['c', 'X', 'v', 'd', 'z'].map(key => keyAction(key, ctrl))).toEqual(['copy', 'cut', 'paste', 'duplicate', undefined])
    // Read-only: copy, open and Escape only.
    const read = { ...edit, canEdit: false }
    expect(['Delete', 'Enter', 'Escape', 'ArrowUp'].map(key => keyAction(key, read))).toEqual([undefined, 'open', 'deselect', undefined])
    expect(['c', 'x', 'v', 'd'].map(key => keyAction(key, { ...read, command: true }))).toEqual(['copy', undefined, undefined, undefined])
    // Nothing selected: Escape and paste.
    expect(['Delete', 'Enter', 'Escape'].map(key => keyAction(key, { ...edit, selected: false }))).toEqual([undefined, undefined, 'deselect'])
    expect(['c', 'v'].map(key => keyAction(key, { ...ctrl, selected: false }))).toEqual([undefined, 'paste'])
    // Typing in a field, or elsewhere in the app, the graph takes no keys; a button keeps Enter and Space.
    expect(['Delete', 'Escape', 'c'].map(key => keyAction(key, { ...ctrl, focus: 'field' }))).toEqual([undefined, undefined, undefined])
    expect(keyAction('Delete', { ...edit, focus: 'outside' })).toBeUndefined()
    expect(['Enter', ' ', 'Delete'].map(key => keyAction(key, { ...edit, focus: 'button' }))).toEqual([undefined, undefined, 'remove'])
  })

  it('wires a block added at a wire let go on the empty graph to where the wire started', () => {
    const configuration = { sources: [{ sourceId: 'x' }, { sourceId: '' }], sinks: [{ sinkId: 'out' }] } as Parameters<typeof dropEnd>[0]
    expect(dropEnd(configuration, { nodeId: 'source:0', type: 'source' })).toEqual({ from: { source: 'x' } })
    expect(dropEnd(configuration, { nodeId: 'node:n1', handleId: 'out', type: 'source' })).toEqual({ from: { node: 'n1' } })
    expect(dropEnd(configuration, { nodeId: 'sink:0', type: 'target' })).toEqual({ to: { sinkId: 'out' } })
    expect(dropEnd(configuration, { nodeId: 'node:n2', handleId: 'in:1', type: 'target' })).toEqual({ to: { node: 'n2', input: 1 } })
    // A source without an ID, a target out of range, or a block without an input handle: the block stands alone.
    expect(dropEnd(configuration, { nodeId: 'source:1', type: 'source' })).toBeUndefined()
    expect(dropEnd(configuration, { nodeId: 'sink:4', type: 'target' })).toBeUndefined()
    expect(dropEnd(configuration, { nodeId: 'node:n2', handleId: null, type: 'target' })).toBeUndefined()
  })

  const t = (key: string) => key
  const configuration = { sources: [{ sourceId: 'x' }, { sourceId: 'y' }], sinks: [{ sinkId: 'x' }, { sinkId: 'out' }] } as Parameters<typeof insertOnPair>[0]

  it('reads selection IDs of blocks and wires', () => {
    const graph = chain({ op: 'abs' })
    expect(nodeIdOf('node:n1')).toBe('n1')
    expect(nodeIdOf('wire:node:n1:0')).toBeUndefined()
    expect(wireEnds(graph, 'wire:node:n1:0')).toEqual({ from: { source: 'x' }, to: { node: 'n1', input: 0 } })
    expect(wireEnds(graph, 'wire:sink:out')).toEqual({ from: { node: 'n1' }, to: { sinkId: 'out' } })
    expect(wireEnds(graph, 'wire:node:n1:1')).toBeUndefined()
    expect(wireEnds(graph, 'pair:0:0')).toBeUndefined()
  })

  it('removes a block or a wire by its ID', () => {
    const graph = chain({ op: 'abs' }, { op: 'not' })
    expect(removeById(graph, 'node:n1')!.nodes).toEqual([{ id: 'n2', block: { op: 'not' }, inputs: [{ source: 'x' }] }])
    expect(removeById(graph, 'wire:node:n2:0')!.nodes[1]!.inputs).toEqual([null])
    expect(removeById(graph, 'wire:sink:out')!.outputs).toEqual([{ sinkId: 'out', from: null }])
    expect(removeById(graph, 'pair:0:0')).toBeUndefined()
  })

  it('puts a block on a pair\'s line or a wire', () => {
    const fromPair = insertOnPair(configuration, 'pair:0:0', { op: 'abs' })!
    expect(fromPair.graph.outputs).toEqual([{ sinkId: 'x', from: { node: fromPair.id } }, { sinkId: 'out', from: null }])
    expect(insertOnPair(configuration, 'pair:5:0', { op: 'abs' })).toBeUndefined()
    const onWire = insertOnWire(fromPair.graph, `wire:node:${fromPair.id}:0`, { op: 'not' })!
    expect(onWire.graph.nodes.find(node => node.id === fromPair.id)!.inputs).toEqual([{ node: onWire.id }])
    expect(insertOnWire(fromPair.graph, 'wire:sink:out', { op: 'not' })).toBeUndefined()
  })

  it('adds a block where a wire was let go, wired to where it started', () => {
    const graph = chain({ op: 'abs' })
    const at = { x: 5, y: 6 }
    const reading = addAtWireEnd(graph, { op: 'not' }, at, { from: { node: 'n1' } })
    expect(reading.graph.nodes.at(-1)).toEqual({ id: reading.id, block: { op: 'not' }, inputs: [{ node: 'n1' }], x: 5, y: 6 })
    const constant = addAtWireEnd(graph, { op: 'constant', value: 1 }, at, { from: { node: 'n1' } })
    expect(constant.graph.nodes.at(-1)!.inputs).toEqual([])
    const feedingTarget = addAtWireEnd(graph, { op: 'constant', value: 1 }, at, { to: { sinkId: 'out' } })
    expect(feedingTarget.graph.outputs).toEqual([{ sinkId: 'out', from: { node: feedingTarget.id } }])
    const feedingInput = addAtWireEnd(graph, { op: 'constant', value: 1 }, at, { to: { node: 'n1', input: 0 } })
    expect(feedingInput.graph.nodes[0]!.inputs).toEqual([{ node: feedingInput.id }])
    expect(addAtWireEnd(graph, { op: 'abs' }, at).graph.nodes.at(-1)!.inputs).toEqual([null])
  })

  it('offers inputs only what closes no cycle, and reads typed constants', () => {
    const graph = chain({ op: 'abs' }, { op: 'not' })
    expect(refItems(t, graph, ['x'], 'n1').map(item => item.value)).toEqual(['source:x'])
    expect(refItems(t, graph, ['x'], 'n2').map(item => item.value)).toEqual(['source:x', 'node:n1'])
    expect(refItems(t, graph, ['x']).map(item => item.value)).toEqual(['source:x', 'node:n1', 'node:n2'])
    expect(parseConstant(' 42 ')).toBe(42)
    expect(parseConstant('true')).toBe(true)
    expect(parseConstant('')).toBe('')
    expect(parseConstant('1e3x')).toBe('1e3x')
  })

  it('reads JSON paths', () => {
    expect(parsePath('a.b[0].c')).toEqual(['a', 'b', 0, 'c'])
    expect(parsePath('[2]')).toEqual([2])
    expect(parsePath('')).toEqual([])
    expect(parsePath('a[x]')).toBeUndefined()
  })

  it('converts units of one quantity only and writes literals every Lua reads', () => {
    expect(conversion('Cel', 'FAH')?.factor).toBeCloseTo(1.8)
    expect(conversion('Cel', 'FAH')?.offset).toBeCloseTo(32)
    expect(conversion('V', 'A')).toBeUndefined()
    expect(conversion('__proto__', 'constructor')).toBeUndefined()
    expect(unitsLike('kWh')).toEqual(['Wh', 'MWh', 'J', 'kJ'])
    expect(luaNumber(-1.5)).toBe('(-1.5)')
    expect(luaNumber(0.1 + 0.2)).toBe('0.30000000000000004')
    expect(luaNumber(2 ** 51)).toBe('2251799813685248')
    expect(() => luaNumber(Number.NaN)).toThrow()
    expect(luaString('a"\\\tb')).toBe(String.raw`"a\"\\\009b"`)
    expect(codeHash('x')).toMatch(/^[\da-f]{8}$/)
  })
})
