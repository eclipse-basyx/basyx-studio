import type { BlockGraph, OutputBlock } from '../../apps/asset-interfaces/ui/src/model/lua-blocks'
import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LuaFactory } from 'wasmoon'
import { readAimc } from '../../apps/asset-interfaces/ui/src/model/aimc'
import { compileBlocksToJs } from '../../apps/asset-interfaces/ui/src/model/js-blocks'
import { codeHash, compileBlocks, conversion, luaNumber, luaString, passThrough, readBlocks, renameInBlocks, unitsLike } from '../../apps/asset-interfaces/ui/src/model/lua-blocks'
import { checkLua, stripLua } from '../../apps/asset-interfaces/ui/src/model/lua-check'
import { runTransformation } from '../../apps/asset-interfaces/ui/src/model/lua-run'
import { definesEntryPoint, validateAimc } from '../../apps/asset-interfaces/ui/src/model/validate'

// Transformations: blocks compiled to portable Lua, run in real Lua 5.4
// (wasmoon, as the editor's test does), the static checks for Lua 5.1 and
// the sandbox, and the runner's limits.

const factory = new LuaFactory()

async function run (graph: BlockGraph, sources: Record<string, number | string | boolean | null>) {
  const result = await runTransformation(factory, compileBlocks(graph), sources)
  if (!result.ok) {
    throw new Error(result.error)
  }
  return result.outputs
}

function single (output: Omit<OutputBlock, 'sinkId'>): BlockGraph {
  return { version: 1, outputs: [{ sinkId: 'out', ...output }] }
}

/** Each step and start, with sources and the value the target gets. */
const cases: Array<[Omit<OutputBlock, 'sinkId'>, Record<string, number | string | boolean>, unknown]> = [
  [{ start: { kind: 'source', id: 'x' }, steps: [] }, { x: 4 }, 4],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'linear', factor: 0.1, offset: -5 }] }, { x: 100 }, 5],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'arithmetic', operator: '*', operand: { kind: 'source', id: 'y' } }] }, { x: 230, y: 2 }, 460],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'arithmetic', operator: '-', operand: { kind: 'number', value: -2 } }] }, { x: 1 }, 3],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'unit', from: 'FAH', to: 'Cel' }, { op: 'round', digits: 1 }] }, { x: 212 }, 100],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'unit', from: 'Cel', to: 'K' }] }, { x: 0 }, 273.15],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'unit', from: 'Wh', to: 'kWh' }] }, { x: 1500 }, 1.5],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'round', digits: 2 }] }, { x: 3.14159 }, 3.14],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'clamp', min: 0, max: 10 }] }, { x: 12 }, 10],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'clamp', min: 0 }] }, { x: -3 }, 0],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'abs' }] }, { x: -3 }, 3],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'compare', operator: '>', operand: { kind: 'number', value: 70 } }] }, { x: 71 }, true],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'compare', operator: '~=', operand: { kind: 'source', id: 'y' } }, { op: 'not' }] }, { x: 1, y: 1 }, true],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'map', entries: [{ from: '1', to: 'running' }, { from: '2', to: 'stopped' }], fallback: 'unknown' }] }, { x: 2 }, 'stopped'],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'map', entries: [{ from: '1', to: 'running' }], fallback: 'unknown' }] }, { x: 9 }, 'unknown'],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'convert', to: 'number' }] }, { x: '42.5' }, 42.5],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'convert', to: 'boolean' }] }, { x: 1 }, true],
  [{ start: { kind: 'aggregate', fn: 'mean', ids: ['a', 'b', 'c'] }, steps: [] }, { a: 1, b: 2, c: 6 }, 3],
  [{ start: { kind: 'aggregate', fn: 'sum', ids: ['a', 'b'] }, steps: [] }, { a: 1, b: 2 }, 3],
  [{ start: { kind: 'aggregate', fn: 'max', ids: ['a', 'b'] }, steps: [] }, { a: 1, b: 2 }, 2],
  [{ start: { kind: 'aggregate', fn: 'all', ids: ['a', 'b'] }, steps: [] }, { a: true, b: false }, false],
  [{ start: { kind: 'aggregate', fn: 'any', ids: ['a', 'b'] }, steps: [] }, { a: true, b: false }, true],
  [{ start: { kind: 'aggregate', fn: 'countTrue', ids: ['a', 'b', 'c'] }, steps: [] }, { a: true, b: false, c: true }, 2],
  [{ start: { kind: 'constant', value: 'ok' }, steps: [] }, {}, 'ok'],
  // Whole numbers are text without the ".0" of Lua 5.3 and later, after any step that makes a float.
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'round', digits: 0 }, { op: 'map', entries: [{ from: '1', to: 'on' }], fallback: 'off' }] }, { x: 1.2 }, 'on'],
  [{ start: { kind: 'aggregate', fn: 'mean', ids: ['a', 'b'] }, steps: [{ op: 'map', entries: [{ from: '2', to: 'two' }], fallback: 'no' }] }, { a: 1, b: 3 }, 'two'],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'arithmetic', operator: '/', operand: { kind: 'number', value: 2 } }, { op: 'convert', to: 'string' }] }, { x: 10 }, '5'],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'unit', from: 'mm', to: 'm' }, { op: 'convert', to: 'string' }] }, { x: 1000 }, '1'],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'convert', to: 'string' }] }, { x: 0.1 }, '0.1'],
  // Numbers from text, as Lua's arithmetic takes them.
  [{ start: { kind: 'aggregate', fn: 'sum', ids: ['a', 'b'] }, steps: [] }, { a: '1', b: '2' }, 3],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'arithmetic', operator: '+', operand: { kind: 'number', value: 1 } }] }, { x: '1' }, 2],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'compare', operator: '>', operand: { kind: 'number', value: 3 } }] }, { x: '5' }, true],
  [{ start: { kind: 'aggregate', fn: 'max', ids: ['a', 'b'] }, steps: [] }, { a: '10', b: '9' }, 10],
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'convert', to: 'number' }] }, { x: '0x10' }, 16],
  // A map without entries still gives its fallback.
  [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'map', entries: [], fallback: 'none' }] }, { x: 1 }, 'none'],
]

describe('blocks', () => {
  it('compiles each step to Lua that computes it', async () => {
    for (const [output, sources, expected] of cases) {
      const outputs = await run(single(output), sources)
      if (typeof expected === 'number') {
        expect(outputs.out as number, JSON.stringify(output)).toBeCloseTo(expected, 9)
      } else {
        expect(outputs.out, JSON.stringify(output)).toBe(expected)
      }
    }
  })

  it('compiles each step to JavaScript that computes what the Lua computes', async () => {
    const extra: typeof cases = [
      [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'not' }] }, { x: 0 }, false],
      [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'convert', to: 'number' }] }, { x: 'abc' }, undefined],
      [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'map', entries: [{ from: 'true', to: 'on' }] }] }, { x: true }, 'on'],
      [{ start: { kind: 'source', id: 'x' }, steps: [{ op: 'map', entries: [{ from: '1', to: 'a' }] }, { op: 'map', entries: [{ from: 'a', to: 'b' }] }] }, { x: 1 }, 'b'],
    ]
    for (const [output, sources, expected] of [...cases, ...extra]) {
      const graph = single(output)

      const js = new Function('sources', compileBlocksToJs(graph)) as (sources: Record<string, unknown>) => Record<string, unknown>
      const fromJs = js(sources).out
      const fromLua = (await run(graph, sources)).out
      if (typeof expected === 'number') {
        expect(fromJs as number, JSON.stringify(output)).toBeCloseTo(fromLua as number, 9)
      } else {
        expect(fromJs, JSON.stringify(output)).toBe(fromLua ?? undefined)
        expect(fromJs, JSON.stringify(output)).toBe(expected)
      }
    }

    const partial = new Function('sources', compileBlocksToJs({ version: 1, outputs: [{ sinkId: 'a', start: { kind: 'source', id: 'x' }, steps: [] }, { sinkId: 'b', start: { kind: 'source', id: 'y' }, steps: [] }] })) as (sources: Record<string, unknown>) => Record<string, unknown>
    expect(partial({ x: 1 })).toEqual({ a: 1 })
  })

  it('leaves a target out while a source it needs has no value', async () => {
    const graph: BlockGraph = {
      version: 1,
      outputs: [
        { sinkId: 'a', start: { kind: 'source', id: 'x' }, steps: [] },
        { sinkId: 'b', start: { kind: 'source', id: 'x' }, steps: [{ op: 'arithmetic', operator: '+', operand: { kind: 'source', id: 'y' } }] },
      ],
    }
    expect(await run(graph, { x: 1, y: null })).toEqual({ a: 1 })
  })

  it('writes Lua that Lua 5.1 runs too and that keeps no state', async () => {
    const graph: BlockGraph = {
      version: 1,
      outputs: [
        { sinkId: 'power kW', start: { kind: 'source', id: 'p' }, steps: [{ op: 'unit', from: 'W', to: 'kW' }, { op: 'round', digits: 3 }, { op: 'clamp', min: 0, max: 1e6 }] },
        { sinkId: 'state', start: { kind: 'source', id: 's' }, steps: [{ op: 'map', entries: [{ from: '0', to: 'off "quoted"\n' }] }] },
        { sinkId: 'hot', start: { kind: 'aggregate', fn: 'countTrue', ids: ['a', 'b'] }, steps: [{ op: 'compare', operator: '>=', operand: { kind: 'number', value: 1 } }] },
      ],
    }
    const script = compileBlocks(graph)
    expect(checkLua(script)).toEqual([])
    const result = await runTransformation(factory, script, { p: 1234, s: 0, a: true, b: false })
    expect(result).toMatchObject({ ok: true, outputs: { 'power kW': 1.234, 'state': 'off "quoted"\n', 'hot': true }, globals: [] })
  })

  it('reads its blocks back and notices code edited by hand', () => {
    const graph = single({ start: { kind: 'source', id: 'x' }, steps: [{ op: 'abs' }] })
    const script = compileBlocks(graph)
    expect(script.startsWith('--[=[ basyx-studio-blocks/1 hash=')).toBe(true)
    expect(readBlocks(script)).toEqual({ graph, edited: false })
    expect(readBlocks(script.replace('math.abs(num(value))', 'math.abs(num(value)) * 2'))).toEqual({ graph, edited: true })
    expect(readBlocks('function aimc_main(s) return {} end')).toBeUndefined()
    // JSON that contains the comment's closing bracket gets a longer one.
    const tricky = single({ start: { kind: 'constant', value: ']=]' }, steps: [] })
    expect(readBlocks(compileBlocks(tricky))?.graph).toEqual(tricky)
  })

  it('takes blocks only as this editor writes them, so their text never becomes code', () => {
    const graph = single({ start: { kind: 'source', id: 'x' }, steps: [{ op: 'abs' }] })
    const script = compileBlocks(graph)
    // The blocks are the header's second line.
    const tamper = (change: (graph: Record<string, unknown>) => void) => {
      const lines = script.split('\n')
      const json = JSON.parse(lines[1]!) as Record<string, unknown>
      change(json)
      lines[1] = JSON.stringify(json)
      return lines.join('\n')
    }
    const step = (value: unknown) => (json: Record<string, unknown>) => {
      (json.outputs as Array<{ steps: unknown[] }>)[0]!.steps = [value]
    }
    // An operator or unit that carries code, a broken output, a key of Object.prototype.
    expect(readBlocks(tamper(step({ op: 'arithmetic', operator: '+ 0; globalThis.PWNED = 1; value = value +', operand: { kind: 'number', value: 1 } })))).toBeUndefined()
    expect(readBlocks(tamper(step({ op: 'unit', from: 'x\nINJECTED()', to: 'kW' })))).toBeUndefined()
    expect(readBlocks(tamper(step({ op: 'unit', from: '__proto__', to: 'constructor' })))).toBeUndefined()
    expect(readBlocks(tamper(json => {
      json.outputs = [{ sinkId: 'o' }]
    }))).toBeUndefined()
    expect(readBlocks(script.replaceAll('\n', '\r\n'))).toEqual({ graph, edited: false })
    expect(conversion('__proto__', 'constructor')).toBeUndefined()
    // Comments in the generated code keep to one line.
    const sinkWithBreak = compileBlocksToJs({ version: 1, outputs: [{ sinkId: 'a\nINJECTED()', start: { kind: 'constant', value: 1 }, steps: [] }] })
    expect(sinkWithBreak).not.toMatch(/^INJECTED/m)
    expect(() => compileBlocksToJs(single({ start: { kind: 'source', id: 'x' }, steps: [{ op: 'arithmetic', operator: '%' as '+', operand: { kind: 'number', value: 1 } }] }))).toThrow(/no operator/)
  })

  it('renames IDs in the blocks', () => {
    const graph: BlockGraph = { version: 1, outputs: [
      { sinkId: 'out', start: { kind: 'aggregate', fn: 'sum', ids: ['a', 'b'] }, steps: [{ op: 'arithmetic', operator: '*', operand: { kind: 'source', id: 'a' } }] },
    ] }
    expect(renameInBlocks(graph, 'source', 'a', 'c').outputs[0]).toEqual({
      sinkId: 'out',
      start: { kind: 'aggregate', fn: 'sum', ids: ['c', 'b'] },
      steps: [{ op: 'arithmetic', operator: '*', operand: { kind: 'source', id: 'c' } }],
    })
    expect(renameInBlocks(graph, 'sink', 'out', 'total').outputs[0]!.sinkId).toBe('total')
  })

  it('starts a transformation from the pairs of a mapping', () => {
    expect(passThrough([{ sourceId: 'a', sinkId: 'a' }], ['a', 'b']).outputs.map(output => output.start)).toEqual([{ kind: 'source', id: 'a' }, { kind: 'constant', value: 0 }])
  })

  it('converts units of one quantity only', () => {
    expect(conversion('Cel', 'FAH')?.factor).toBeCloseTo(1.8)
    expect(conversion('Cel', 'FAH')?.offset).toBeCloseTo(32)
    expect(conversion('V', 'A')).toBeUndefined()
    expect(unitsLike('kWh')).toEqual(['Wh', 'MWh', 'J', 'kJ'])
  })

  it('writes literals every Lua version reads', () => {
    expect(luaNumber(-1.5)).toBe('(-1.5)')
    expect(luaNumber(0.1 + 0.2)).toBe('0.3')
    expect(() => luaNumber(Number.NaN)).toThrow()
    expect(luaString('a"\\\tb')).toBe(String.raw`"a\"\\\009b"`)
    expect(codeHash('x')).toMatch(/^[\da-f]{8}$/)
  })
})

describe('checks', () => {
  it('finds what Lua 5.1 lacks and what the sandbox forbids, outside strings and comments', () => {
    const script = [
      'function aimc_main(sources) -- a // comment',
      '  local a = sources.x // 2',
      '  local b = sources.y & 1',
      '  local s = "os.time() and a // b"',
      '  local c = os.time()',
      '  if a ~= b then return {} end',
      '  local d <const> = utf8.char(65)',
      '  return { out = load("return 1")() }',
      'end',
    ].join('\n')
    expect(checkLua(script).map(issue => [issue.line, issue.code, issue.found])).toEqual([
      [2, 'floorDivision', '//'],
      [3, 'bitwise', '&'],
      [5, 'forbidden', 'os.time'],
      [7, 'newerLibrary', 'utf8.char'],
      [7, 'attribute', '<const>'],
      [8, 'forbidden', 'load('],
    ])
  })

  it('keeps lines when it blanks strings and comments', () => {
    const script = 'a = "x\\"y" -- c\n--[[ long\ncomment ]] b = 1'
    const stripped = stripLua(script)
    expect(stripped.length).toBe(script.length)
    expect(stripped.split('\n').length).toBe(3)
    expect(stripped).toContain('b = 1')
    expect(stripped).not.toContain('comment')
  })
})

describe('running', () => {
  const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
  const aimc = readAimc(demo.submodels.find(item => item.idShort === 'AssetInterfacesMappingConfiguration')!)

  it('runs the demo\'s hand-written scripts', async () => {
    const voltage = await runTransformation(factory, aimc.configurations[1]!.transformation!, { voltage_l1: 230, voltage_l2: 232, voltage_l3: 228 })
    expect(voltage.ok).toBe(true)
    if (voltage.ok) {
      expect(voltage.outputs.voltage_average).toBeCloseTo(230)
      expect(voltage.outputs.voltage_imbalance as number).toBeCloseTo(2 / 230 * 100)
    }
    const temperature = await runTransformation(factory, aimc.configurations[3]!.transformation!, { temperature: 75 })
    expect(temperature).toMatchObject({ ok: true, outputs: { temperature: 75, overheated: true } })
    expect(checkLua(aimc.configurations[1]!.transformation!)).toEqual([])
  })

  it('stops endless loops, reports errors with their line and finds kept state', async () => {
    const loop = await runTransformation(factory, 'function aimc_main(s)\n  while true do end\nend', {}, 200)
    expect(loop).toMatchObject({ ok: false, timeout: true })
    const failing = await runTransformation(factory, 'function aimc_main(s)\n  local x = nil\n  return { a = x.y }\nend', {})
    expect(failing).toMatchObject({ ok: false, line: 3, timeout: false })
    const missing = await runTransformation(factory, 'function main(s) return {} end', {})
    expect(missing).toMatchObject({ ok: false, error: 'aimc_main is not defined' })
    const counting = await runTransformation(factory, 'count = 0\nfunction aimc_main(s)\n  count = count + 1\n  return { n = count }\nend', {})
    expect(counting).toMatchObject({ ok: true, outputs: { n: 1 }, globals: ['count'] })
    const notTable = await runTransformation(factory, 'function aimc_main(s) return 1 end', {})
    expect(notTable).toMatchObject({ ok: false, error: 'aimc_main did not return a table' })
  })

  it('keeps the time limit inside pcall, calls only a global aimc_main and names errors by line', async () => {
    const caught = await runTransformation(factory, 'function aimc_main(s)\n  while true do pcall(function() while true do end end) end\nend', {}, 200)
    expect(caught).toMatchObject({ ok: false, timeout: true })
    const local = await runTransformation(factory, 'local function aimc_main(s) return { a = 1 } end', {})
    expect(local).toMatchObject({ ok: false, error: 'aimc_main is not defined' })
    expect(definesEntryPoint('local function aimc_main(s) return {} end')).toBe(false)
    expect(definesEntryPoint('-- function aimc_main(s)\nreturn 1')).toBe(false)
    expect(definesEntryPoint('function aimc_main(s) return {} end')).toBe(true)
    const quoted = await runTransformation(factory, 'function aimc_main(s) local x = "timeout"\n  error("bad \\"value\\"")\nend', {})
    expect(quoted).toMatchObject({ ok: false, line: 2, timeout: false })
    expect(quoted.ok ? '' : quoted.error).toMatch(/^bad "value"/)
  })

  it('runs without files, the operating system or loading code', async () => {
    const result = await runTransformation(factory, 'function aimc_main(s) return { t = os.time() } end', {})
    expect(result.ok).toBe(false)
    const loading = await runTransformation(factory, 'function aimc_main(s) return { v = load("return 1")() } end', {})
    expect(loading.ok).toBe(false)
  })
})

describe('findings', () => {
  const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
  const model = readAimc(demo.submodels.find(item => item.idShort === 'AssetInterfacesMappingConfiguration')!)
  const voltage = model.configurations[1]!

  function findingsFor (transformation: string) {
    const changed = { ...model, configurations: [{ ...voltage, transformation }] }
    return validateAimc(changed).filter(finding => finding.path.endsWith('.Transformation')).map(finding => [finding.severity, finding.code, finding.params?.id ?? finding.params?.found])
  }

  it('reports what keeps a script from running everywhere', () => {
    expect(findingsFor('function aimc_main(s)\n  return { voltage_average = os.time() // 2 }\nend')).toEqual([
      ['error', 'luaForbidden', 'os.time'],
      ['warning', 'luaPortability', '//'],
    ])
  })

  it('reports blocks that read missing sources and targets they leave out', () => {
    const graph: BlockGraph = { version: 1, outputs: [
      { sinkId: 'voltage_average', start: { kind: 'aggregate', fn: 'mean', ids: ['voltage_l1', 'nope'] }, steps: [] },
      { sinkId: 'extra', start: { kind: 'constant', value: 1 }, steps: [] },
    ] }
    expect(findingsFor(compileBlocks(graph))).toEqual([
      ['error', 'blocksUnknownSource', 'nope'],
      ['warning', 'sinkNotWritten', 'voltage_imbalance'],
      ['warning', 'blocksUnknownSink', 'extra'],
    ])
  })
})
