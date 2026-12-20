// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { FlowGraph } from '../../apps/asset-interfaces/ui/src/model/flow'
import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { readAimc } from '../../apps/asset-interfaces/ui/src/model/aimc'
import { compileFlow } from '../../apps/asset-interfaces/ui/src/model/flow-lua'
import { encodeIdentifier, exportNodeRed, valuePath } from '../../apps/asset-interfaces/ui/src/model/node-red'
import { resolvedFor, resolveReferences } from '../../apps/asset-interfaces/ui/src/model/resolve'

// The Node-RED export of the power meter demo of the test environment: the
// nodes per protocol, the wiring, the code of the function nodes run as
// Node-RED would run them, and what the export tells the user.

const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
const submodel = demo.submodels.find(item => item.idShort === 'AssetInterfacesMappingConfiguration')!
const model = readAimc(submodel)
const references = model.configurations.flatMap(configuration => [...configuration.sources.map(source => source.reference), ...configuration.sinks.map(sink => sink.reference)])
const resolved = await resolveReferences(references, async id => demo.submodels.find(item => item.id === id) ?? null)
const resolve = (reference: Parameters<typeof resolvedFor>[1]) => resolvedFor(resolved, reference)

type Node = JsonObject & { id: string, type: string, z?: string, wires?: string[][], func?: string }

/**
 * Runs a function node's code as Node-RED does: in a sandbox with only its
 * globals besides JavaScript's own, its environment and a node that records
 * errors.
 */
function runFunction (node: Node, msg: JsonObject, environment: Record<string, string> = {}) {
  const errors: string[] = []
  const sandbox = {
    msg: structuredClone(msg),
    env: { get: (name: string) => environment[name] },
    node: { error: (text: string) => errors.push(text), warn: () => {} },
    Buffer,
    console,
    Date,
    setTimeout,
    clearTimeout,
  }
  const result: unknown = runInNewContext(`(function (msg) {\n${node.func!}\n})(msg)`, sandbox)
  return { result, errors }
}

describe('Node-RED export', () => {
  const exported = exportNodeRed(model, resolve, 'PM-200')
  const nodes = exported.flow as Node[]
  const byId = new Map(nodes.map(node => [node.id, node]))
  const tabs = nodes.filter(node => node.type === 'tab')

  it('makes a tab per mapping that takes the repository from the environment', () => {
    expect(tabs.map(tab => tab.label)).toEqual(['PM-200 · 1', 'PM-200 · 2', 'PM-200 · 3', 'PM-200 · 4'])
    expect(tabs[0]!.env).toEqual([
      { name: 'AAS_REPOSITORY_URL', value: 'AAS_REPOSITORY_URL', type: 'env' },
      { name: 'AAS_TOKEN', value: 'AAS_TOKEN', type: 'env' },
    ])
    // Every wire leads to a node of the flow, and nodes of a tab stay on it.
    for (const node of nodes) {
      for (const target of (node.wires ?? []).flat()) {
        expect(byId.get(target)?.z).toBe(node.z)
      }
    }
    expect(new Set(nodes.map(node => node.id)).size).toBe(nodes.length)
    expect(exportNodeRed(model, resolve, 'PM-200').flow).toEqual(exported.flow)
  })

  it('reads each protocol with its nodes and names the contrib packages', () => {
    const onTab = (index: number) => nodes.filter(node => node.z === tabs[index]!.id).map(node => node.type)
    expect(onTab(0)).toContain('mqtt in')
    expect(onTab(1).filter(type => type === 'http request')).toHaveLength(3 + 2)
    expect(onTab(2)).toContain('modbus-read')
    expect(onTab(3)).toEqual(expect.arrayContaining(['OpcUa-Item', 'OpcUa-Client']))
    expect(exported.requirements).toEqual(['node-red-contrib-modbus', 'node-red-contrib-opcua'])
    // Config nodes are shared, not per tab.
    expect(nodes.filter(node => node.type === 'mqtt-broker')).toEqual([expect.objectContaining({ broker: 'broker.local', port: '1883' })])
    expect(nodes.find(node => node.type === 'modbus-client')).toMatchObject({ tcpHost: 'pm-200.local', tcpPort: '502', unit_id: '1' })
  })

  it('tells what it could not carry over', () => {
    expect(exported.notes.filter(note => note.code === 'luaKept').map(note => note.mapping)).toEqual([2, 4])
    expect(exported.notes.some(note => note.code === 'sinkUnresolved' || note.code === 'sourceUnresolved')).toBe(false)
  })

  it('writes sinks with the value types the repository takes', () => {
    const writer = nodes.find(node => node.type === 'function' && node.z === tabs[0]!.id && String(node.name).startsWith('power_total →'))!
    const { result, errors } = runFunction(writer, { payload: 1830.5, topic: 'power_total' }, { AAS_REPOSITORY_URL: 'http://localhost:8081/', AAS_TOKEN: 'secret' })
    expect(errors).toEqual([])
    expect(result).toMatchObject({
      method: 'PATCH',
      url: `http://localhost:8081${valuePath('urn:studio:test:sm:asset-interfaces:operational-data', 'Power.Total')}`,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer secret' },
      payload: '1830.5',
    })
    expect(runFunction(writer, { payload: 1 }).errors).toHaveLength(1)
    expect(byId.get(writer.wires![0]![0]!)).toMatchObject({ type: 'http request', method: 'use' })
  })

  it('keeps a transformation with a function block as Lua', () => {
    const graph: FlowGraph = {
      version: 2,
      nodes: [{ id: 'n1', block: { op: 'lua', code: 'return (in1 + in2 + in3) / 3' }, inputs: [{ source: 'voltage_l1' }, { source: 'voltage_l2' }, { source: 'voltage_l3' }] }],
      outputs: [{ sinkId: 'voltage_average', from: { node: 'n1' } }],
    }
    const changed = { ...model, configurations: model.configurations.map(configuration => configuration.index === 1 ? { ...configuration, transformation: compileFlow(graph) } : configuration) }
    const result = exportNodeRed(changed, resolve, 'PM-200')
    expect(result.notes.filter(note => note.code.startsWith('lua')).map(note => [note.code, note.mapping])).toEqual([['luaBlock', 2], ['luaKept', 4]])
    const flow = result.flow as Node[]
    expect(flow.find(node => node.type === 'comment' && node.z === tabs[1]!.id)?.info).toContain('return (in1 + in2 + in3) / 3')
    const transform = flow.find(node => node.name === 'transformation' && node.z === tabs[1]!.id)!
    expect(runFunction(transform, { payload: { voltage_l1: 230 } }).errors).toHaveLength(1)
    // Changed by hand, it is hand-written Lua, whatever its blocks were.
    const edited = { ...model, configurations: model.configurations.map(configuration => configuration.index === 1 ? { ...configuration, transformation: compileFlow(graph).replace('/ 3', '/ 4') } : configuration) }
    expect(exportNodeRed(edited, resolve, 'PM-200').notes.filter(note => note.code.startsWith('lua')).map(note => [note.code, note.mapping])).toEqual([['luaKept', 2], ['luaKept', 4]])
  })

  it('runs block transformations as JavaScript', () => {
    const graph: FlowGraph = {
      version: 2,
      nodes: [
        { id: 'n1', block: { op: 'aggregate', fn: 'mean' }, inputs: [{ source: 'voltage_l1' }, { source: 'voltage_l2' }, { source: 'voltage_l3' }] },
        { id: 'n2', block: { op: 'round', digits: 1 }, inputs: [{ node: 'n1' }] },
      ],
      outputs: [{ sinkId: 'voltage_average', from: { node: 'n2' } }],
    }
    const changed = { ...model, configurations: model.configurations.map(configuration => configuration.index === 1 ? { ...configuration, transformation: compileFlow(graph) } : configuration) }
    const result = exportNodeRed(changed, resolve, 'PM-200')
    expect(result.notes.filter(note => note.code === 'luaKept').map(note => note.mapping)).toEqual([4])
    const transform = (result.flow as Node[]).find(node => node.name === 'transformation' && node.z === tabs[1]!.id)!
    expect(transform.outputs).toBe(2)
    const { result: messages } = runFunction(transform, { payload: { voltage_l1: 230, voltage_l2: 231, voltage_l3: 229.4 } })
    expect(messages).toEqual([{ payload: 230.1 }, null])
    const join = (result.flow as Node[]).find(node => node.type === 'join' && node.z === tabs[1]!.id)!
    expect(join).toMatchObject({ count: '3', key: 'topic', build: 'object', accumulate: true })
    expect(join.wires).toEqual([[transform.id]])
  })

  it('names each source\'s value by its SourceId and decodes Modbus registers', () => {
    const modbusValues = nodes.filter(node => node.type === 'function' && node.z === tabs[2]!.id && String(node.func).includes('registers'))
    expect(modbusValues.length).toBeGreaterThan(0)
    // 230.5 as a big-endian float32 in two registers.
    const { result } = runFunction(modbusValues[0]!, { payload: [0x43_66, 0x80_00] })
    expect(result).toMatchObject({ payload: 230.5 })
    expect(String((result as JsonObject).topic)).not.toBe('')
    const http = nodes.find(node => node.type === 'function' && node.z === tabs[1]!.id && node.name === 'voltage_l1')!
    expect(runFunction(http, { payload: { voltage_l1: 229.8 } }).result).toMatchObject({ topic: 'voltage_l1', payload: 229.8 })
  })

  it('decodes 64-bit Modbus integers and keeps names out of the code', () => {
    // A Modbus source of type long, and an interface whose name and address hold line breaks.
    const form = (href: string, terms: Array<[string, string]>) => ({ path: 'f', href, contentType: undefined, subprotocol: undefined, security: [], terms: terms.map(([idShort, value]) => ({ idShort, value, path: idShort })) })
    const source = (binding: string, href: string, terms: Array<[string, string]>, idShort = 'Interface') => ({
      location: null,
      found: true,
      submodelIdShort: 'AID',
      element: undefined,
      aid: {
        item: { idShort, binding, base: 'modbus+tcp://meter:502/1/', endpointTerms: [] },
        property: { idShort: 'counter', key: undefined, form: form(href, terms) },
      },
    }) as unknown as ReturnType<typeof resolve>
    const sinkResolved = { location: { submodelId: 'urn:sm', idShortPath: 'Counter' }, found: true, submodelIdShort: 'Data', element: { modelType: 'Property', valueType: 'xs:long' }, aid: undefined } as unknown as ReturnType<typeof resolve>
    const reference = (value: string) => ({ type: 'ModelReference', keys: [{ type: 'Submodel', value }] })
    const configuration = (sourceReference: string) => ({ path: 'MappingConfigurations[0]', index: 0, defaultPollingInterval: 5, transformation: undefined, interfaceReference: null, sources: [{ path: undefined, sourceId: 'counter', reference: reference(sourceReference), pollingInterval: undefined }], sinks: [{ path: undefined, sinkId: 'counter', reference: reference('sink') }], ordered: false })
    const lookup = (resolved: ReturnType<typeof resolve>) => (value: Parameters<typeof resolve>[0]) => value?.keys[0]?.value === 'sink' ? sinkResolved : resolved

    for (const inherited of [true, false]) {
      const sparkplug = source('mqtt', 'spBv1.0/group/DDATA/node/device', [['sparkplug_metric', 'Running']])
      const target = inherited ? sparkplug.aid!.item : sparkplug.aid!.property.form!
      target.contentType = 'application/vnd.sparkplug.b'
      const result = exportNodeRed({ version: '2.0', configurations: [configuration('mqtt')] }, lookup(sparkplug), 'M')
      expect(result.notes).toContainEqual(expect.objectContaining({ code: 'bindingUnsupported' }))
      expect(result.flow).not.toContainEqual(expect.objectContaining({ type: 'mqtt in' }))
    }

    const modbus = exportNodeRed({ version: '2.0', configurations: [configuration('modbus')] }, lookup(source('modbus', '40001?quantity=4', [['modv_type', 'xsd:long']])), 'M').flow as Node[]
    const decode = modbus.find(node => node.type === 'function' && String(node.func).includes('registers'))!
    // 2^40 + 5 in four big-endian registers.
    expect(runFunction(decode, { payload: [0, 0x01_00, 0, 5] }).result).toMatchObject({ payload: 2 ** 40 + 5 })

    // The names register lists use, as the import writes or keeps them.
    const decoded = (type: string, quantity: number, payload: number[]) => {
      const flow = exportNodeRed({ version: '2.0', configurations: [configuration('modbus')] }, lookup(source('modbus', `40001?quantity=${quantity}`, [['modv_type', type]])), 'M').flow as Node[]
      return runFunction(flow.find(node => node.type === 'function' && String(node.func).includes('registers'))!, { payload }).result
    }
    expect(decoded('xsd:float64', 4, [0x3F_F0, 0, 0, 0])).toMatchObject({ payload: 1 })
    expect(decoded('xsd:double', 4, [0x3F_F0, 0, 0, 0])).toMatchObject({ payload: 1 })
    expect(decoded('xsd:uint32', 2, [0xFF_FF, 0xFF_FE])).toMatchObject({ payload: 4_294_967_294 })
    expect(decoded('xsd:int32', 2, [0xFF_FF, 0xFF_FE])).toMatchObject({ payload: -2 })
    expect(decoded('xsd:unsignedLong', 4, [0, 0x01_00, 0, 5])).toMatchObject({ payload: 2 ** 40 + 5 })
    expect(decoded('xsd:int16', 1, [0xFF_FF])).toMatchObject({ payload: -1 })

    const other = exportNodeRed({ version: '2.0', configurations: [configuration('other')] }, lookup(source('bacnet', 'dev\nINJECTED()', [], 'Bad\nINJECTED()')), 'M').flow as Node[]
    const placeholder = other.find(node => node.type === 'function' && String(node.func).startsWith('// Read'))!
    expect(placeholder.func!.split('\n', 1)[0]).toContain('INJECTED()')
    expect(placeholder.func!).not.toMatch(/^INJECTED/m)
  })

  it('leaves out mappings that write to assets and says so', () => {
    // The demo's first mapping with an AID property as its target.
    const writing = { ...model.configurations[0]!, sinks: model.configurations[0]!.sinks.map(sink => ({ ...sink, reference: model.configurations[0]!.sources[0]!.reference })) }
    const partial = exportNodeRed({ version: '2.0', configurations: [writing, model.configurations[1]!] }, resolve, 'PM-200')
    expect((partial.flow as Node[]).filter(node => node.type === 'tab').map(tab => tab.label)).toEqual(['PM-200 · 2'])
    expect(partial.notes.filter(note => note.code === 'deviceSinks')).toEqual([{ code: 'deviceSinks', mapping: 1, params: {} }])
  })

  it('encodes identifiers as the AAS API does', () => {
    expect(encodeIdentifier('urn:studio:test:sm:ä/x?')).toBe(Buffer.from('urn:studio:test:sm:ä/x?').toString('base64url'))
    expect(valuePath('a', 'Values[2].Temp')).toBe('/submodels/YQ/submodel-elements/Values%5B2%5D.Temp/$value')
  })
})
