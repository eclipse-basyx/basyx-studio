// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AidInterface } from '../../apps/asset-interfaces/ui/src/model/aid'
import type { JsonObject } from '@basyx/studio-sdk'
import type { TestOperation } from '@basyx/studio-sdk/testing'
import { readFileSync } from 'node:fs'
import { connectionsHandler, createTestStudio, testContext } from '@basyx/studio-sdk/testing'
import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import manifest from '../../apps/asset-interfaces/studio-app.json'
import { browsable, browse, browseTopics, datalinkAvailable, dryRun, listMappings, problemText, propertyOfNode, propertyOfTopic, readable, readOnce, requestText, secured, statusesOf, useMappingStatus } from '../../apps/asset-interfaces/ui/src/datalink'
import { traceText } from '../../apps/asset-interfaces/ui/src/editor/test-inputs'
import { addressOf, flatProperties, readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setInterfaceField } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { elementAt, referenceTo } from '../../apps/asset-interfaces/ui/src/model/references'

// Device access through DataLink (ADR 0062): where the app offers it, the
// three calls it sends through the connection `datalink`, how it reads
// DataLink's answers, and the property a browsed variable becomes.

const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
const submodel = (idShort: string) => structuredClone(demo.submodels.find(item => item.idShort === idShort)!)

/** The app's Studio with a test DataLink; `bound` as the target's infrastructure has it. */
function studioWith (operations: Record<string, TestOperation>, bound = true) {
  return createTestStudio({
    manifest,
    context: { mode: 'edit', connections: { datalink: { bound } } },
    handlers: { 'studio.connections.call': connectionsHandler({ datalink: operations }) },
  })
}

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key)

describe('where the app offers DataLink', () => {
  it('shows the controls only with a bound DataLink and where the user may edit', () => {
    expect(datalinkAvailable(testContext({ mode: 'edit', connections: { datalink: { bound: true } } }))).toBe(true)
    expect(datalinkAvailable(testContext({ mode: 'view', connections: { datalink: { bound: true } } }))).toBe(false)
    expect(datalinkAvailable(testContext({ mode: 'edit', connections: { datalink: { bound: false } } }))).toBe(false)
    expect(datalinkAvailable(testContext({ mode: 'edit' }))).toBe(false)
    // A Studio older than app API 0.1.9 sends no connections.
    expect(datalinkAvailable(testContext({ mode: 'edit', connections: undefined }))).toBe(false)
  })

  it('browses OPC UA and plain MQTT interfaces with the security DataLink connects with', () => {
    const aid = submodel('AssetInterfacesDescription')
    const interfaces = readAid(aid).interfaces
    expect(interfaces.filter(item => browsable(item)).map(item => item.idShort)).toEqual(['InterfaceMQTT', 'InterfaceOPCUA'])
    const scheme = (item: AidInterface, value: string) => ({ ...item, securitySchemes: item.securitySchemes.map(entry => ({ ...entry, scheme: value })) })
    const opcua = interfaces.find(item => item.idShort === 'InterfaceOPCUA')!
    expect(secured(opcua)).toBe(false)
    for (const value of ['uav_channelsec', 'uav_authentication']) {
      expect(browsable(scheme(opcua, value)), value).toBe(true)
      expect(secured(scheme(opcua, value)), value).toBe(true)
    }
    // DataLink matches scheme names exactly.
    for (const value of ['basic', 'uav:uav_channelsec', 'UAV_ChannelSec', 'NoSec']) {
      expect(browsable(scheme(opcua, value)), value).toBe(false)
    }
    expect(browsable({ ...opcua, base: 'opc.https://pm-200.local' })).toBe(false)
    // MQTT with a basic credential, with or without TLS.
    const mqtt = interfaces.find(item => item.idShort === 'InterfaceMQTT')!
    expect(browsable({ ...mqtt, base: 'tcp://broker.local' })).toBe(true)
    expect(browsable({ ...mqtt, base: 'mqtts://broker.local' })).toBe(true)
    expect(browsable(scheme(mqtt, 'basic'))).toBe(true)
    expect(secured(scheme(mqtt, 'basic'))).toBe(true)
    for (const value of ['bearer', 'uav_channelsec']) {
      expect(browsable(scheme(mqtt, value)), value).toBe(false)
    }
    for (const base of ['wss://broker.local/mqtt', 'opc.tcp://broker.local:4840']) {
      expect(browsable({ ...mqtt, base }), base).toBe(false)
    }
  })

  it('offers Read once only where DataLink reads the property', () => {
    const interfaces = readAid(submodel('AssetInterfacesDescription')).interfaces
    const first = (idShort: string) => {
      const item = interfaces.find(entry => entry.idShort === idShort)!
      return { item, path: item.properties[0]!.path }
    }
    for (const idShort of ['InterfaceHTTP', 'InterfaceMQTT', 'InterfaceMODBUS', 'InterfaceOPCUA']) {
      const { item, path } = first(idShort)
      expect(readable(item, path), idShort).toBe(true)
    }
    const { item: opcua, path } = first('InterfaceOPCUA')
    // DataLink reads no nested OPC UA property, and OPC UA only with the security it browses with.
    expect(readable(opcua, `${path}.properties.inner`)).toBe(false)
    expect(readable({ ...opcua, securitySchemes: opcua.securitySchemes.map(scheme => ({ ...scheme, scheme: 'uav_channelsec' })) }, path)).toBe(true)
    expect(readable({ ...opcua, securitySchemes: opcua.securitySchemes.map(scheme => ({ ...scheme, scheme: 'basic' })) }, path)).toBe(false)
    expect(readable({ ...opcua, binding: 'bacnet' }, path)).toBe(false)
  })

  it('offers Read once of SNMP properties of the interface itself with a scalar type, SNMPv1 or v2c and a GET', () => {
    const aid = submodel('AssetInterfacesDescription')
    const itf = addInterface(aid, 'snmp', 'Switch', 'snmp://switch.local')
    const add = (name: string, type: string, terms: Record<string, string> = {}) => addProperty(aid, itf, name, { type }, { href: '1.3.6.1.2.1.1.5.0', terms })
    const name = add('sysName', 'string')
    const get = add('sysUpTime', 'integer', { snmpv_pduType: 'snmpv:GetRequestPDU' })
    const set = add('sysContact', 'string', { snmpv_pduType: 'SetRequestPDU' })
    const flag = add('enabled', 'boolean')
    const table = add('ifTable', 'object')
    const v1 = add('sysLocation', 'string', { snmpv_version: 'SNMPv1' })
    const v3 = add('sysDescr', 'string', { snmpv_version: 'snmpv:SNMPv3' })
    const item = () => readAid(aid).interfaces.find(entry => entry.idShort === itf)!
    expect([name, get, set, flag, table, v1, v3].map(path => readable(item(), path))).toEqual([true, true, false, false, false, true, false])
    expect(readable(item(), `${table}.properties.ifIndex`)).toBe(false)
    // The form's snmpv_version wins over the endpoint's protocolVersion.
    setInterfaceField(aid, itf, 'protocolVersion', 'SNMPv3')
    expect([name, v1].map(path => readable(item(), path))).toEqual([false, true])
  })

  it('declares the connection with the four operations of DataLink\'s document', () => {
    expect(manifest.permissions).toContain('studio.connections')
    expect(manifest.connections).toEqual([expect.objectContaining({ id: 'datalink', api: 'api/datalink.openapi.json', operations: ['browse', 'read', 'dryRun', 'listMappings'] })])
    const api = JSON.parse(readFileSync(new URL('../../apps/asset-interfaces/api/datalink.openapi.json', import.meta.url), 'utf8')) as { info: { version: string }, paths: Record<string, Record<string, { operationId?: string }>> }
    expect(api.info.version).toBe('0.9.0')
    const operations = Object.values(api.paths).flatMap(path => Object.values(path).map(operation => operation.operationId))
    expect(operations).toEqual(expect.arrayContaining(['browse', 'read', 'dryRun', 'listMappings']))
  })
})

describe('the calls', () => {
  it('browses one level from the Objects folder and then below a node', async () => {
    const bodies: unknown[] = []
    const node = { nodeId: 'ns=2;s=Device', href: '?id=ns=2;s=Device', browseName: '2:Device', browsePath: '/Objects/2:Device', displayName: 'Device', nodeClass: 'Object' as const }
    const studio = studioWith({
      browse: ({ body }) => {
        bodies.push(body)
        return { body: { nodes: [node], truncated: false } }
      },
    })
    expect(await browse(studio.client, { base: 'opc.tcp://pm-200.local:4840' })).toEqual({ ok: true, value: { nodes: [node], truncated: false } })
    await browse(studio.client, { base: 'opc.tcp://pm-200.local:4840' }, node)
    // An interface with security by a reference to the saved interface.
    const reference = { type: 'ModelReference', keys: [{ type: 'Submodel', value: 'urn:aid' }, { type: 'SubmodelElementCollection', value: 'InterfaceOPCUA' }] }
    await browse(studio.client, { interface: reference }, node)
    expect(bodies).toEqual([
      { base: 'opc.tcp://pm-200.local:4840', browsePath: '/Objects' },
      { base: 'opc.tcp://pm-200.local:4840', node: 'ns=2;s=Device', browsePath: '/Objects/2:Device' },
      { interface: reference, node: 'ns=2;s=Device', browsePath: '/Objects/2:Device' },
    ])
  })

  it('lists the topics under a filter', async () => {
    const answer = { nodes: [], topics: [{ topic: 'pm200/power', href: '/pm200/power', type: 'number' }], truncated: false }
    let sent: unknown
    const studio = studioWith({
      browse: ({ body }) => {
        sent = body
        return { body: answer }
      },
    })
    expect(await browseTopics(studio.client, { base: 'mqtt://broker.local:1883' }, 'pm200/#')).toEqual({ ok: true, value: answer })
    expect(sent).toEqual({ base: 'mqtt://broker.local:1883', filter: 'pm200/#' })
    const reference = { type: 'ModelReference', keys: [{ type: 'Submodel', value: 'urn:aid' }, { type: 'SubmodelElementCollection', value: 'InterfaceMQTT' }] }
    await browseTopics(studio.client, { interface: reference }, '#')
    expect(sent).toEqual({ interface: reference, filter: '#' })
  })

  it('reads a stored property by its reference', async () => {
    const aid = submodel('AssetInterfacesDescription')
    const property = flatProperties(readAid(aid).interfaces.find(item => item.idShort === 'InterfaceOPCUA')!.properties)[0]!
    const reference = referenceTo(aid, property.path)!
    let sent: unknown
    const studio = studioWith({
      read: ({ body }) => {
        sent = body
        return { body: { value: 21.5 } }
      },
    })
    expect(await readOnce(studio.client, reference)).toEqual({ ok: true, value: { value: 21.5 } })
    expect(sent).toEqual({ property: reference })
    expect(reference.keys[0]).toEqual({ type: 'Submodel', value: 'urn:studio:test:sm:asset-interfaces:aid' })
  })

  it('sends the mapping as the editor holds it, with its script base64, and gets each value or error', async () => {
    const aimc = submodel('AssetInterfacesMappingConfiguration')
    const mapping = elementAt(aimc, 'MappingConfigurations[0]')!
    const answer = { sources: [{ id: 'a', value: 230 }, { id: 'b', error: 'the address is not on the allowlist' }], sinks: [{ id: 'a', value: '230' }] }
    let sent: unknown
    const studio = studioWith({
      dryRun: ({ body }) => {
        sent = body
        return { body: answer }
      },
    })
    expect(await dryRun(studio.client, mapping)).toEqual({ ok: true, value: answer })
    expect(sent).toEqual({ mapping })
  })

  it('sends the values of AAS sources with a write plan and gets the request each device sink would send', async () => {
    const mapping = elementAt(submodel('AssetInterfacesMappingConfiguration'), 'MappingConfigurations[0]')!
    const request = { binding: 'modbus', target: 'modbus+tcp://pm-200.local:502/1/40001', function: 16, registers: [17_076, 0], payload: '230' }
    let sent: unknown
    const studio = studioWith({
      dryRun: ({ body }) => {
        sent = body
        return { body: { sources: [{ id: 'setpoint', value: 230 }], sinks: [{ id: 'setpoint', value: 230, request }] } }
      },
    })
    const result = await dryRun(studio.client, mapping, { setpoint: 230, mode: 'auto' })
    expect(sent).toEqual({ mapping, values: { setpoint: 230, mode: 'auto' } })
    expect(result.ok && result.value.sinks[0]!.request).toEqual(request)
    expect(requestText(t, request)).toBe('modbus+tcp://pm-200.local:502/1/40001 · datalink.modbusFunction {"code":16} · datalink.registers {"values":"17076, 0"}')
    expect(requestText(t, { binding: 'http', target: 'https://pm-200.local/setpoint', method: 'PUT', contentType: 'application/json', payload: '230' })).toBe('PUT · https://pm-200.local/setpoint · application/json')
    expect(requestText(t, { binding: 'mqtt', target: 'mqtt://broker.local:1883', topic: 'pm200/setpoint', qos: 1, retain: true })).toBe('mqtt://broker.local:1883 · pm200/setpoint · QoS 1 · retain')
    // DataLink leaves out QoS 0.
    expect(requestText(t, { binding: 'mqtt', target: 'mqtt://broker.local:1883', topic: 'pm200/setpoint' })).toBe('mqtt://broker.local:1883 · pm200/setpoint · QoS 0')
    expect(requestText(t, { binding: 'opcua', target: 'opc.tcp://pm-200.local:4840', node: 'ns=2;s=Setpoint', dataType: 'Double' })).toBe('opc.tcp://pm-200.local:4840 · ns=2;s=Setpoint · Double')
  })

  it('reads the status of the plans without a body and keeps those of one AIMC by index', async () => {
    const mappings = [
      { id: 'urn:aimc#0', state: 'running' },
      { id: 'urn:aimc#2', state: 'failing', deviceSinks: { setpoint: { binding: 'modbus', target: 'modbus+tcp://pm-200.local:502/1/40001', result: 'refused', answer: 'exception 2' } } },
      { id: 'urn:aimc#x', state: 'running' },
      { id: 'urn:aimc-2#0', state: 'invalid' },
      { id: 'urn:other#1', state: 'running' },
    ]
    let request: unknown
    const studio = studioWith({
      listMappings: input => {
        request = input
        return { body: { mappings } }
      },
    })
    const result = await listMappings(studio.client)
    expect(request).not.toHaveProperty('body')
    expect(result.ok && [...statusesOf(result.value.mappings, 'urn:aimc')]).toEqual([[0, mappings[0]], [2, mappings[1]]])
    // An AIMC that DataLink can not run at all is one plan with the submodel ID.
    expect([...statusesOf([{ id: 'urn:aimc', state: 'invalid', findings: ['AIMC 1.0 is not supported'] }], 'urn:aimc').keys()]).toEqual([-1])
    // An AIMC ID with a # in it.
    expect([...statusesOf([{ id: 'urn:a#b#3', state: 'running' }], 'urn:a#b').keys()]).toEqual([3])
  })

  it('reads the status where a DataLink is bound, also for viewers, and says when the role is missing', async () => {
    let answer: { status?: number, body: unknown } = { body: { mappings: [{ id: 'urn:aimc#1', state: 'starting' }] } }
    let calls = 0
    const studio = studioWith({ listMappings: () => {
      calls++
      return answer
    } })
    const read = async (bound: boolean, embedded = false) => {
      const context = ref(testContext({ mode: 'view', embedded, connections: { datalink: { bound } } }))
      const scope = effectScope()
      const status = scope.run(() => useMappingStatus(studio.client, context, 'urn:aimc'))!.status
      await nextTick()
      await new Promise(resolve => setTimeout(resolve, 0))
      scope.stop()
      return status.value
    }
    expect(await read(false)).toBeUndefined()
    // A view embedded in another app's page may not call connections.
    expect(await read(true, true)).toBeUndefined()
    expect(calls).toBe(0)
    expect(await read(true)).toEqual({ ok: true, value: new Map([[1, { id: 'urn:aimc#1', state: 'starting' }]]) })
    answer = { status: 403, body: { error: 'forbidden' } }
    expect(await read(true)).toEqual({ ok: false, problem: { kind: 'forbidden' } })
    expect(problemText(t, 'listMappings', { kind: 'forbidden' })).toBe('datalink.forbiddenStatus')
  })

  it('discards late diagnostics after a target change, unbinding or saving', async () => {
    const studio = studioWith({ listMappings: () => ({ body: { mappings: [{ id: 'urn:aimc#0', state: 'running' }] } }) })
    const context = ref(testContext({ connections: { datalink: { bound: true } } }))
    const scope = effectScope()
    const { read, status, clear } = scope.run(() => useMappingStatus(studio.client, context, 'urn:aimc'))!
    await read()
    expect(status.value?.ok).toBe(true)
    const previous = read()
    context.value = testContext({ target: null })
    await previous
    expect(status.value).toBeUndefined()
    context.value = testContext({ connections: { datalink: { bound: true } } })
    const pending = read()
    clear()
    await pending
    expect(status.value).toBeUndefined()
    scope.stop()
  })

  it('reads the status at the auto-refresh pace and stops after a refusal, since every call is audited', async () => {
    vi.useFakeTimers()
    try {
      let status = 200
      let calls = 0
      const studio = studioWith({ listMappings: () => {
        calls++
        return status === 200 ? { body: { mappings: [] } } : { status, body: { error: 'forbidden' } }
      } })
      const context = ref(testContext({ mode: 'view', refreshSeconds: 5, connections: { datalink: { bound: true } } }))
      const scope = effectScope()
      scope.run(() => useMappingStatus(studio.client, context, 'urn:aimc'))
      await vi.advanceTimersByTimeAsync(10_000)
      expect(calls).toBe(3)
      status = 403
      await vi.advanceTimersByTimeAsync(20_000)
      expect(calls).toBe(4)
      scope.stop()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('DataLink\'s answers', () => {
  it('tells busy, a refusal, the mapping\'s findings and other answers apart', async () => {
    const studio = studioWith({
      browse: () => ({ status: 429, body: { error: 'busy' } }),
      read: () => ({ status: 403, body: { error: 'forbidden' } }),
      dryRun: ({ body }) => ((body as { mapping: JsonObject }).mapping.idShort === 'bad'
        ? { status: 422, body: { findings: ['source a has no reference'], sources: [], sinks: [] } }
        : { status: 502, body: { error: 'the device could not be read' } }),
    })
    const busy = await browse(studio.client, { base: 'opc.tcp://x:4840' })
    expect(busy).toEqual({ ok: false, problem: { kind: 'busy' } })
    const forbidden = await readOnce(studio.client, { type: 'ModelReference', keys: [] })
    expect(forbidden).toEqual({ ok: false, problem: { kind: 'forbidden' } })
    expect(problemText(t, 'read', { kind: 'forbidden' })).toBe('datalink.forbidden')
    expect(problemText(t, 'dryRun', { kind: 'forbidden' })).toBe('datalink.forbiddenRun')
    const findings = await dryRun(studio.client, { idShort: 'bad' })
    expect(findings).toEqual({ ok: false, problem: { kind: 'findings', findings: ['source a has no reference'] } })
    expect(await dryRun(studio.client, {})).toEqual({ ok: false, problem: { kind: 'message', text: 'the device could not be read' } })
  })

  it('takes a 2xx only with an object, and cuts a long error page', async () => {
    const page = `<html>${'x'.repeat(2000)}</html>`
    const studio = studioWith({
      browse: () => ({ status: 204, body: null }),
      read: () => ({ status: 200, body: '<html>proxy</html>' }),
      dryRun: () => ({ status: 502, body: page }),
    })
    expect(await browse(studio.client, { base: 'opc.tcp://x:4840' })).toEqual({ ok: false, problem: { kind: 'unexpected', status: 204 } })
    expect(await readOnce(studio.client, { type: 'ModelReference', keys: [] })).toEqual({ ok: false, problem: { kind: 'unexpected', status: 200 } })
    expect(problemText(t, 'read', { kind: 'unexpected', status: 200 })).toBe('datalink.unexpected {"status":200}')
    const cut = await dryRun(studio.client, {})
    expect(cut).toEqual({ ok: false, problem: { kind: 'message', text: `${page.slice(0, 500)}…` } })
  })

  it('answers with Studio\'s message where the connection is not bound, as Studio refuses the call', async () => {
    const studio = studioWith({ browse: () => ({ body: { nodes: [], truncated: false } }) }, false)
    const result = await browse(studio.client, { base: 'opc.tcp://x:4840' })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.problem.kind).toBe('message')
  })
})

describe('a browsed variable', () => {
  it('becomes a property with its href, browse path and suggested type', () => {
    const aid = submodel('AssetInterfacesDescription')
    const opcua = readAid(aid).interfaces.find(item => item.idShort === 'InterfaceOPCUA')!
    const picked = propertyOfNode({ nodeId: 'ns=2;s=Device.Speed', href: '?id=ns=2;s=Device.Speed', browseName: '2:Speed', browsePath: '/Objects/2:Device/2:Speed', displayName: 'Speed', nodeClass: 'Variable', dataType: 'Double', type: 'number' })
    const path = addProperty(aid, opcua.path, picked.name, picked.fields, picked.form)
    const property = flatProperties(readAid(aid).interfaces.find(item => item.idShort === 'InterfaceOPCUA')!.properties).find(entry => entry.path === path)!
    expect(property).toMatchObject({ idShort: 'Speed', title: 'Speed', type: 'number' })
    expect(property.form?.href).toBe('?id=ns=2;s=Device.Speed')
    expect(property.form?.terms.find(term => term.idShort === 'uav_browsePath')?.value).toBe('/Objects/2:Device/2:Speed')
  })

  it('keeps its type empty where DataLink suggests none', () => {
    const picked = propertyOfNode({ nodeId: 'i=1', href: '?id=i=1', browseName: '0:Blob', displayName: '', nodeClass: 'Variable' })
    expect(picked).toEqual({ name: 'Blob', fields: { title: 'Blob' }, form: { href: '?id=i=1', terms: {} } })
  })
})

describe('a browsed topic', () => {
  it('becomes a subscribed property with the href, type and content type DataLink suggests', () => {
    const aid = submodel('AssetInterfacesDescription')
    const mqtt = () => readAid(aid).interfaces.find(item => item.idShort === 'InterfaceMQTT')!
    const picked = propertyOfTopic({ topic: 'pm200/state', href: '/pm200/state', type: 'string', contentType: 'text/plain' })
    const path = addProperty(aid, mqtt().path, picked.name, picked.fields, picked.form)
    const property = flatProperties(mqtt().properties).find(entry => entry.path === path)!
    expect(property).toMatchObject({ idShort: 'state', title: 'state', type: 'string', observable: true })
    expect(property.form).toMatchObject({ href: '/pm200/state', contentType: 'text/plain' })
    expect(property.form?.terms.find(term => term.idShort === 'mqv_controlPacket')?.value).toBe('subscribe')
    // The table shows the topic, as DataLink reads it.
    expect(addressOf('mqtt', mqtt().base, property.form)).toBe('pm200/state')
  })

  it('says JSON where DataLink suggests a type without a content type, so the interface\'s does not apply', () => {
    expect(propertyOfTopic({ topic: 'pm200/power', href: '/pm200/power', type: 'number' }).form.contentType).toBe('application/json')
  })

  it('keeps a leading / or a colon part of the topic', () => {
    expect(propertyOfTopic({ topic: '/plant/temp', href: '//plant/temp', type: 'number' })).toMatchObject({ name: 'temp', form: { href: '//plant/temp' } })
    expect(propertyOfTopic({ topic: 'dev:1/x', href: '/dev:1/x', type: 'number' })).toMatchObject({ name: 'x', form: { href: '/dev:1/x' } })
    expect(addressOf('mqtt', 'mqtt://broker.local', { path: '', href: '//plant/temp', contentType: undefined, subprotocol: undefined, security: [], terms: [] })).toBe('/plant/temp')
  })

  it('is named by its last level and keeps what DataLink does not suggest empty', () => {
    expect(propertyOfTopic({ topic: 'pm200/image/', href: '/pm200/image/', contentType: 'image/png' })).toEqual({
      name: 'image',
      fields: { title: 'image', observable: true },
      form: { href: '/pm200/image/', contentType: 'image/png', terms: { mqv_controlPacket: 'subscribe' } },
    })
  })
})

describe('values as the editor shows them', () => {
  it('shows the test\'s and DataLink\'s values the same way, a list or table once as JSON', () => {
    expect(traceText(undefined)).toBe('nil')
    expect(traceText(null)).toBe('nil')
    expect(traceText(1 / 3)).toBe('0.3333333333')
    expect(traceText('1830.5')).toBe('"1830.5"')
    expect(traceText(false)).toBe('false')
    expect(traceText([1, 2, 3])).toBe('[1,2,3]')
    expect(traceText({ state: 'running' })).toBe('{"state":"running"}')
  })
})
