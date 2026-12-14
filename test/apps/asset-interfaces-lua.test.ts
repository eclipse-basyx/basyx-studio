// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { FlowGraph } from '../../apps/asset-interfaces/ui/src/model/flow'
import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LuaFactory } from 'wasmoon'
import { readAimc } from '../../apps/asset-interfaces/ui/src/model/aimc'
import { compileFlow } from '../../apps/asset-interfaces/ui/src/model/flow-lua'
import { checkLua, stripLua } from '../../apps/asset-interfaces/ui/src/model/lua-check'
import { runTransformation } from '../../apps/asset-interfaces/ui/src/model/lua-run'
import { definesEntryPoint, validateAimc } from '../../apps/asset-interfaces/ui/src/model/validate'

// Transformations: the static checks for Lua 5.1 and the sandbox, the
// runner's limits (wasmoon, Lua 5.4, as the editor's test runs it), and the
// findings. The blocks are tested in asset-interfaces-flow.test.ts.

const factory = new LuaFactory()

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

  it('reports what a function block\'s code must not use', () => {
    const graph: FlowGraph = {
      version: 2,
      nodes: [{ id: 'n1', block: { op: 'lua', code: 'os.exit()\nreturn in1 // 2' }, inputs: [{ source: 'voltage_l1' }] }],
      outputs: [{ sinkId: 'voltage_average', from: { node: 'n1' } }, { sinkId: 'voltage_imbalance', from: { node: 'n1' } }],
    }
    expect(findingsFor(compileFlow(graph))).toEqual([
      ['error', 'luaForbidden', 'os.exit'],
      ['warning', 'luaPortability', '//'],
    ])
  })

  it('reports blocks that read missing sources and targets they leave out', () => {
    const graph: FlowGraph = {
      version: 2,
      nodes: [
        { id: 'n1', block: { op: 'aggregate', fn: 'mean' }, inputs: [{ source: 'voltage_l1' }, { source: 'nope' }] },
        { id: 'n2', block: { op: 'constant', value: 1 }, inputs: [] },
        { id: 'n3', block: { op: 'abs' }, inputs: [null] },
      ],
      outputs: [{ sinkId: 'voltage_average', from: { node: 'n1' } }, { sinkId: 'extra', from: { node: 'n2' } }],
    }
    expect(findingsFor(compileFlow(graph))).toEqual([
      ['error', 'blocksUnknownSource', 'nope'],
      ['warning', 'blockInputMissing', 'n3'],
      ['warning', 'sinkNotWritten', 'voltage_imbalance'],
      ['warning', 'blocksUnknownSink', 'extra'],
    ])
  })
})
