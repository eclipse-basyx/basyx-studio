import type { Block, FlowGraph, Ref } from '../../apps/asset-interfaces/ui/src/model/flow'
import type { BlockGraph, OutputBlock } from '../../apps/asset-interfaces/ui/src/model/lua-blocks'
import type { LuaValue } from '../../apps/asset-interfaces/ui/src/model/lua-run'
import { describe, expect, it } from 'vitest'
import { LuaFactory } from 'wasmoon'
import { addNode, blockKinds, depths, fromChains, insertNode, isFlowGraph, passThrough, readFlow, removeNode, renameInFlow, setBlock, sourcesRead, wireInput, wireOutput, wouldCycle } from '../../apps/asset-interfaces/ui/src/model/flow'
import { flowToJs } from '../../apps/asset-interfaces/ui/src/model/flow-js'
import { compileFlow, flowToLua, parsePath } from '../../apps/asset-interfaces/ui/src/model/flow-lua'
import { codeHash, conversion, luaNumber, luaString, unitsLike } from '../../apps/asset-interfaces/ui/src/model/lua-blocks'
import { checkLua } from '../../apps/asset-interfaces/ui/src/model/lua-check'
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

function runJs (graph: FlowGraph, sources: Sources): Record<string, unknown> {
  const run = new Function('sources', flowToJs(graph)) as (sources: Record<string, unknown>) => Record<string, unknown>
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
    const aggregate = (fn: 'sum' | 'mean' | 'min' | 'max' | 'all' | 'any' | 'countTrue'): FlowGraph => ({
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
    await expectBoth(chain({ op: 'case', to: 'lower' }), { x: 'ABC' }, 'abc')
    await expectBoth(chain({ op: 'textTest', test: 'contains', text: 'l.o' }), { x: 'hel.lo' }, false)
    await expectBoth(chain({ op: 'textTest', test: 'contains', text: 'l.l' }), { x: 'hel.lo' }, true)
    await expectBoth(chain({ op: 'textTest', test: 'startsWith', text: 'he' }), { x: 'hello' }, true)
    await expectBoth(chain({ op: 'textTest', test: 'endsWith', text: '' }), { x: 'hello' }, true)
    await expectBoth(chain({ op: 'textTest', test: 'endsWith', text: 'hello!' }), { x: 'hello' }, false)
    await expectBoth(chain([{ op: 'textTest', test: 'endsWith', text: '' }, y]), { x: 'hello', y: 'lo' }, true)
    await expectBoth(chain({ op: 'replace', find: '%-', with: '%1' }), { x: 'a%-b%-c' }, 'a%1b%1c')
    await expectBoth(chain({ op: 'replace', find: '', with: 'x' }), { x: 'ab' }, 'ab')
    await expectBoth(chain({ op: 'length' }), { x: 'é1' }, 3)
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
    const graph: FlowGraph = { version: 2, nodes: [], outputs: [] }
    for (const [index, op] of Object.keys(blockKinds).entries()) {
      graph.nodes.push({ id: `n${index}`, block: blockKinds[op as Block['op']].create(), inputs: [index === 0 ? { source: 'x' } : { node: `n${index - 1}` }, { source: 'y' }] })
    }
    graph.outputs.push({ sinkId: 'out "quoted"\n', from: { node: `n${graph.nodes.length - 1}` } })
    const script = compileFlow(graph)
    expect(checkLua(script)).toEqual([])
    const result = await runTransformation(factory, script, { x: 1, y: 2 })
    expect(result).toMatchObject({ ok: true, globals: [] })
    expect(() => new Function('sources', flowToJs(graph))).not.toThrow()
  })

  it('returns every node\'s value for the test', async () => {
    const graph = chain({ op: 'jsonParse' }, { op: 'jsonGet', path: 'a' }, { op: 'arithmetic', operator: '*', value: 2 })
    const result = await runTransformation(factory, withTrace(graph), { x: '{"a":{"b":[1]}}' })
    expect(result).toMatchObject({ ok: false })
    const fine = await runTransformation(factory, withTrace(graph), { x: '{"a":3}' })
    expect(fine).toMatchObject({ ok: true, outputs: { out: 6 }, trace: { n1: '{"a":3}', n2: 3, n3: 6 } })
    const run = new Function('sources', flowToJs(graph, { trace: true })) as (sources: Record<string, unknown>) => { trace: Record<string, unknown> }
    expect({ ...run({ x: '{"a":3}' }).trace }).toEqual({ n1: '{"a":3}', n2: 3, n3: 6 })
  })
})

function withTrace (graph: FlowGraph): string {
  return flowToLua(graph, { trace: true })
}

describe('the graph', () => {
  it('reads its header back, notices code edited by hand and takes only graphs of this editor', () => {
    const graph = chain({ op: 'abs' })
    const script = compileFlow(graph)
    expect(script.startsWith('--[=[ basyx-studio-blocks/2 hash=')).toBe(true)
    expect(readFlow(script)).toEqual({ graph, edited: false })
    expect(readFlow(script.replace('math.abs(num(value))', 'math.abs(num(value)) * 2'))).toEqual({ graph, edited: true })
    expect(readFlow(script.replaceAll('\n', '\r\n'))).toEqual({ graph, edited: false })
    expect(readFlow('function aimc_main(s) return {} end')).toBeUndefined()
    // JSON that contains the comment's closing bracket gets a longer one.
    const tricky = chain({ op: 'constant', value: ']=]' })
    expect(readFlow(compileFlow(tricky))?.graph).toEqual(tricky)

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

  it('reads version 1 headers as a chain of nodes that computes the same', async () => {
    const chains: BlockGraph = {
      version: 1,
      outputs: [
        { sinkId: 'a', start: { kind: 'source', id: 'x' }, steps: [{ op: 'unit', from: 'W', to: 'kW' }, { op: 'arithmetic', operator: '*', operand: { kind: 'source', id: 'y' } }] },
        { sinkId: 'b', start: { kind: 'aggregate', fn: 'mean', ids: ['x', 'y'] }, steps: [{ op: 'compare', operator: '>', operand: { kind: 'number', value: 10 } }] },
        { sinkId: 'c', start: { kind: 'constant', value: 'on' }, steps: [] },
      ] satisfies OutputBlock[],
    }
    const code = 'function aimc_main(sources) return {} end\n'
    const script = `--[=[ basyx-studio-blocks/1 hash=${codeHash(code)}\n${JSON.stringify(chains)}\n]=]\n${code}`
    const read = readFlow(script)!
    expect(read.edited).toBe(false)
    expect(read.graph).toEqual(fromChains(chains))
    expect(await runLua(read.graph, { x: 2000, y: 3 })).toEqual({ a: 6, b: true, c: 'on' })
    expect(readFlow(script.replace('{}', '{ 1 }'))?.edited).toBe(true)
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
    expect(luaNumber(0.1 + 0.2)).toBe('0.3')
    expect(() => luaNumber(Number.NaN)).toThrow()
    expect(luaString('a"\\\tb')).toBe(String.raw`"a\"\\\009b"`)
    expect(codeHash('x')).toMatch(/^[\da-f]{8}$/)
  })
})
