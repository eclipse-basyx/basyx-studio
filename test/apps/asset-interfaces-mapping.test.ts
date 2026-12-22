// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { jsonization, verification } from '@aas-core-works/aas-core3.1-typescript'
import { describe, expect, it } from 'vitest'
import { readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setEndpointTerm, setFormFields } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { blobText, fillBlobValues, readAimc } from '../../apps/asset-interfaces/ui/src/model/aimc'
import { addConfiguration, addSink, addSource, connect, convertInPlace, disconnect, duplicateConfiguration, isAimcV1, moveSink, removeConfiguration, removeSink, removeSource, renameId, setDefaultPolling, setOrdered, setReference, setSourcePolling, setTransformation } from '../../apps/asset-interfaces/ui/src/model/aimc-edit'
import { childNamed, children } from '../../apps/asset-interfaces/ui/src/model/elements'
import { compileFlow, readFlow } from '../../apps/asset-interfaces/ui/src/model/flow-lua'
import { elementAt, locate, referenceTo } from '../../apps/asset-interfaces/ui/src/model/references'
import { resolvedFor, resolveReferences } from '../../apps/asset-interfaces/ui/src/model/resolve'
import { addTargetProperty, normalizeName, suggestTargets, valueElements, valueTypeFor } from '../../apps/asset-interfaces/ui/src/model/targets'
import { newAimcSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, insecureOpcUa, targetKind, validateAimc, validateAimcResolved } from '../../apps/asset-interfaces/ui/src/model/validate'

// The mapping editor's changes to AIMC 2.0 drafts and its target
// suggestions, against the power meter demo of the test environment.

const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
const byIdShort = (idShort: string) => structuredClone(demo.submodels.find(item => item.idShort === idShort)!)
const aid = byIdShort('AssetInterfacesDescription')
const operational = byIdShort('OperationalData')
const property = (itf: string, name: string) => referenceTo(aid, `${itf}.InteractionMetadata.properties.${name}`)!
const target = (path: string) => referenceTo(operational, path)!

function verify (value: JsonObject): string[] {
  const parsed = jsonization.submodelFromJsonable(value as never)
  if (parsed.error !== null) {
    return [`${parsed.error.path}: ${parsed.error.message}`]
  }
  return [...verification.verify(parsed.mustValue())].map(error => `${error.path}: ${error.message}`)
}

describe('editing an AIMC', () => {
  it('builds a mapping that pairs by ID and verifies', () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    const index = addConfiguration(submodel)
    expect(addSource(submodel, index, property('InterfaceMQTT', 'power_total'), 'power_total')).toBe('power_total')
    expect(addSource(submodel, index, property('InterfaceMQTT', 'energy_total'), 'energy_total')).toBe('energy_total')
    expect(addSink(submodel, index, target('Power.Total'), 'Total')).toBe('Total')
    addSink(submodel, index, target('Energy.Total'), 'Total')
    connect(submodel, index, 0, 0)
    connect(submodel, index, 1, 1)
    expect(verify(submodel)).toEqual([])
    const [mapping] = readAimc(submodel).configurations
    expect(mapping!.sinks.map(sink => sink.sinkId)).toEqual(['power_total', 'energy_total'])
    expect(validateAimc(readAimc(submodel))).toEqual([])
  })

  it('moves a pairing to another sink and unpairs the former one', () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    const index = addConfiguration(submodel)
    addSource(submodel, index, property('InterfaceMQTT', 'power_total'), 'power')
    addSink(submodel, index, target('Power.Total'), 'a')
    addSink(submodel, index, target('Energy.Total'), 'b')
    connect(submodel, index, 0, 0)
    connect(submodel, index, 0, 1)
    let sinks = readAimc(submodel).configurations[0]!.sinks.map(sink => sink.sinkId)
    expect(sinks).toEqual(['power_target', 'power'])
    disconnect(submodel, index, 1)
    sinks = readAimc(submodel).configurations[0]!.sinks.map(sink => sink.sinkId)
    expect(sinks).toEqual(['power_target', 'power_target_2'])
  })

  it('renames a pair together, unless a transformation names them', () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    const index = addConfiguration(submodel)
    addSource(submodel, index, property('InterfaceMQTT', 'power_total'), 'power')
    addSink(submodel, index, target('Power.Total'), 'power')
    expect(renameId(submodel, index, 'Sources', 0, 'active power')).toBe('active_power')
    expect(readAimc(submodel).configurations[0]!.sinks[0]!.sinkId).toBe('active_power')
    setTransformation(submodel, index, 'function aimc_main(sources) return { active_power = sources["active_power"] } end')
    renameId(submodel, index, 'Sources', 0, 'p')
    expect(readAimc(submodel).configurations[0]!.sinks[0]!.sinkId).toBe('active_power')
    expect(verify(submodel)).toEqual([])
  })

  it('renames IDs in a transformation\'s blocks too, but not in Lua changed by hand', () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    const index = addConfiguration(submodel)
    addSource(submodel, index, property('InterfaceMQTT', 'power_total'), 'power')
    addSink(submodel, index, target('Power.Total'), 'total')
    setTransformation(submodel, index, compileFlow({ version: 2, nodes: [{ id: 'n1', block: { op: 'abs' }, inputs: [{ source: 'power' }] }], outputs: [{ sinkId: 'total', from: { node: 'n1' } }] }))
    renameId(submodel, index, 'Sources', 0, 'watts')
    renameId(submodel, index, 'Sinks', 0, 'sum')
    const graph = readFlow(readAimc(submodel).configurations[0]!.transformation!)
    expect(graph).toEqual({ edited: false, graph: { version: 2, nodes: [{ id: 'n1', block: { op: 'abs' }, inputs: [{ source: 'watts' }] }], outputs: [{ sinkId: 'sum', from: { node: 'n1' } }] } })

    const edited = `${readAimc(submodel).configurations[0]!.transformation!}-- changed\n`
    setTransformation(submodel, index, edited)
    renameId(submodel, index, 'Sources', 0, 'power')
    expect(readAimc(submodel).configurations[0]!.transformation).toBe(edited)
  })

  it('reads only text from a transformation\'s Blob', () => {
    expect(blobText({ modelType: 'Blob', value: Buffer.from([0x1B, 0x4C, 0x75, 0x61, 0xFF, 0xFE]).toString('base64') })).toBeUndefined()
    expect(blobText({ modelType: 'Blob', value: Buffer.from('\uFEFFreturn 1').toString('base64') })).toBe('\uFEFFreturn 1')
  })

  it('sets polling intervals and transformations in the template\'s order', () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    const index = addConfiguration(submodel)
    addSource(submodel, index, property('InterfaceHTTP', 'voltage_l1'), 'l1')
    addSink(submodel, index, target('Voltage.Average'), 'l1')
    setSourcePolling(submodel, index, 0, 0.5)
    setTransformation(submodel, index, 'function aimc_main(sources) return { l1 = sources.l1 } end')
    setDefaultPolling(submodel, index, 2)
    const [mapping] = readAimc(submodel).configurations
    expect(mapping).toMatchObject({ defaultPollingInterval: 2, transformation: 'function aimc_main(sources) return { l1 = sources.l1 } end' })
    expect(mapping!.sources[0]!.pollingInterval).toBe(0.5)
    expect(verify(submodel)).toEqual([])
    setDefaultPolling(submodel, index, undefined)
    setSourcePolling(submodel, index, 0, undefined)
    setTransformation(submodel, index, undefined)
    expect(readAimc(submodel).configurations[0]).toMatchObject({ defaultPollingInterval: undefined, transformation: undefined })
  })

  it('changes references, removes sources and sinks and copies and removes mappings', () => {
    const submodel = byIdShort('AssetInterfacesMappingConfiguration')
    setReference(submodel, 0, 'Sinks', 1, target('Frequency'))
    expect(locate(readAimc(submodel).configurations[0]!.sinks[1]!.reference)?.idShortPath).toBe('Frequency')
    removeSource(submodel, 2, 3)
    removeSink(submodel, 2, 3)
    expect(readAimc(submodel).configurations[2]!.sources.map(source => source.sourceId)).toEqual(['current_l1', 'current_l2', 'current_l3'])
    expect(duplicateConfiguration(submodel, 0)).toBe(1)
    removeConfiguration(submodel, 4)
    expect(readAimc(submodel).configurations).toHaveLength(4)
    expect(verify(submodel)).toEqual([])
  })

  it('converts AIMC 1.0 in place', () => {
    const submodel = byIdShort('AssetInterfacesMappingConfigurationV1')
    expect(isAimcV1(submodel)).toBe(true)
    convertInPlace(submodel)
    expect(isAimcV1(submodel)).toBe(false)
    expect(submodel.id).toBe('urn:studio:test:sm:asset-interfaces:aimc-1-0')
    expect(readAimc(submodel).configurations[0]!.sources.map(source => source.sourceId)).toEqual(['power_total', 'energy_total'])
    expect(verify(submodel)).toEqual([])
  })
})

describe('targets', () => {
  it('lists the elements that hold a value', () => {
    expect(valueElements(operational).map(candidate => candidate.path)).toEqual([
      'Power.Total',
      'Energy.Total',
      'Voltage.Average',
      'Voltage.Imbalance',
      'Current.L1',
      'Current.L2',
      'Current.L3',
      'Frequency',
      'Temperature',
      'Overheated',
    ])
  })

  it('suggests targets by name', () => {
    const candidates = valueElements(operational)
    expect(normalizeName('Power.Total')).toBe(normalizeName('power_total'))
    expect(suggestTargets('power_total', candidates).map(candidate => candidate.path)[0]).toBe('Power.Total')
    expect(suggestTargets('current_l2', candidates).map(candidate => candidate.path)[0]).toBe('Current.L2')
    expect(suggestTargets('frequency', candidates).map(candidate => candidate.path)).toEqual(['Frequency'])
    expect(suggestTargets('state', candidates)).toEqual([])
  })

  it('creates target properties with types from AID', () => {
    const submodel = structuredClone(operational)
    expect(addTargetProperty(submodel, 'Power', 'Total', valueTypeFor('number'))).toBe('Power.Total_2')
    expect(addTargetProperty(submodel, '', 'state', valueTypeFor('string'))).toBe('state')
    expect(valueTypeFor('integer')).toBe('xs:long')
    expect(verify(submodel)).toEqual([])
    expect(() => addTargetProperty(submodel, 'Frequency', 'x', 'xs:string')).toThrow()
  })
})

describe('Blob values', () => {
  it('fills in the Lua scripts a submodel read left out', async () => {
    const full = byIdShort('AssetInterfacesMappingConfiguration')
    const read = structuredClone(full)
    for (const configuration of children(childNamed(read, 'MappingConfigurations'))) {
      const blob = childNamed(configuration, 'Transformation')
      if (blob) {
        delete blob.value
      }
    }
    expect(readAimc(read).configurations[1]!.transformation).toBeUndefined()
    const paths: string[] = []
    const filled = await fillBlobValues(read, async path => {
      paths.push(path)
      return elementAt(full, path) ?? null
    })
    expect(filled).toBe(2)
    expect(paths.toSorted()).toEqual(['MappingConfigurations[1].Transformation', 'MappingConfigurations[3].Transformation'])
    expect(read).toEqual(full)
  })
})

describe('writing to assets', () => {
  // The demo's AID with forms that write: HTTP PUT, MQTT publish, a Modbus
  // write function or entity; OPC UA always writes. Its HTTP interface gets
  // an action, which AID 1.2 does not define.
  const writable = structuredClone(aid)
  const at = (itf: string, name: string) => `${itf}.InteractionMetadata.properties.${name}`
  setFormFields(writable, at('InterfaceHTTP', 'voltage_l1'), { terms: { htv_methodName: 'PUT' } })
  setFormFields(writable, at('InterfaceMQTT', 'power_total'), { terms: { mqv_controlPacket: 'publish' } })
  setFormFields(writable, at('InterfaceMODBUS', 'current_l1'), { terms: { modv_function: 'writeMultipleHoldingRegisters' } })
  setFormFields(writable, at('InterfaceMODBUS', 'current_l2'), { terms: { modv_function: undefined, modv_entity: 'HoldingRegister' } })
  setFormFields(writable, at('InterfaceMODBUS', 'current_l3'), { terms: { modv_function: undefined, modv_entity: 'InputRegister' } })
  const interaction = elementAt(writable, 'InterfaceHTTP.InteractionMetadata')!
  ;(interaction.value as JsonObject[]).push({ modelType: 'SubmodelElementCollection', idShort: 'actions', value: [{ modelType: 'SubmodelElementCollection', idShort: 'reset', value: [] }] })
  // An SNMP interface: a SET where snmpv_pduType is not set or SetRequestPDU.
  const snmp = addInterface(writable, 'snmp', 'Switch', 'snmp://switch.local')
  addProperty(writable, snmp, 'sysName', { type: 'string' }, { href: '1.3.6.1.2.1.1.5.0' })
  addProperty(writable, snmp, 'ifAdminStatus', { type: 'integer' }, { href: '1.3.6.1.2.1.2.2.1.7.1', terms: { snmpv_pduType: 'snmpv:SetRequestPDU' } })
  addProperty(writable, snmp, 'sysUpTime', { type: 'integer' }, { href: '1.3.6.1.2.1.1.3.0', terms: { snmpv_pduType: 'GetRequestPDU' } })
  addProperty(writable, snmp, 'enabled', { type: 'boolean' }, { href: '1.3.6.1.4.1.1.0', terms: { snmpv_version: 'SNMPv3' } })
  const sparkplug = addInterface(writable, 'mqtt', 'Boiler', 'mqtt://broker')
  for (const [name, metric] of [['heat', 'Setpoint'], ['sameHeat', 'Setpoint'], ['fan', 'Speed']] as const) {
    addProperty(writable, sparkplug, name, { type: 'number' }, {
      href: 'spBv1.0/plant/DCMD/edge/boiler', contentType: 'application/vnd.sparkplug.b', terms: { mqv_controlPacket: 'publish', sparkplug_metric: metric },
    })
  }
  const [secured, otherPort] = ['mqtts://broker', 'mqtts://broker:8884'].map((base, index) => {
    const item = addInterface(writable, 'mqtt', `Boiler TLS ${index}`, base)
    addProperty(writable, item, 'heat', { type: 'number' }, {
      href: 'spBv1.0/plant/DCMD/edge/boiler', contentType: 'application/vnd.sparkplug.b', terms: { mqv_controlPacket: 'publish', sparkplug_metric: 'Setpoint' },
    })
    return item
  }) as [string, string]
  const can = addInterface(writable, 'can', 'Bus')
  for (const [name, id, offset] of [['heat', '123', '1'], ['sameHeat', '0123', '3'], ['fan', '124', '1']] as const) {
    addProperty(writable, can, name, { type: 'number' }, { href: `can://0x${id}`, terms: { canv_offset: offset, canv_length: '1' } })
  }
  const enip = addInterface(writable, 'ethernetip', 'Line', 'enip://plc')
  for (const [name, tag] of [['heat', 'Setpoint'], ['sameHeat', 'SETPOINT[0]'], ['fan', 'Setpoint[1]']] as const) {
    addProperty(writable, enip, name, { type: 'number' }, { terms: { enip_tag: tag, enip_type: 'REAL' } })
  }
  const s7 = addInterface(writable, 's7', 'PLC', 's7://192.0.2.1')
  const mapped = addInterface(writable, 's7', 'PLC mapped', 's7://[::ffff:192.0.2.1]:102')
  setEndpointTerm(writable, mapped, 's7_rack', '0')
  setEndpointTerm(writable, mapped, 's7_slot', '1')
  addProperty(writable, mapped, 'heat', { type: 'number' }, { terms: { s7_area: 'DB', s7_db: '1', s7_offset: '0', s7_type: 'REAL' } })
  setEndpointTerm(writable, s7, 's7_rack', '0')
  setEndpointTerm(writable, s7, 's7_slot', '1')
  for (const [name, offset] of [['heat', '0'], ['sameHeat', '00'], ['fan', '4']] as const) {
    addProperty(writable, s7, name, { type: 'number' }, { terms: { s7_area: 'DB', s7_db: '1', s7_offset: offset, s7_type: 'REAL' } })
  }
  const bacnet = addInterface(writable, 'bacnet', 'Heating', 'bacnet://heater')
  const write = { bacnetType: 'Real', terms: { bacv_useService: 'WriteProperty' } }
  addProperty(writable, bacnet, 'heat', { type: 'number' }, { ...write, href: '/2,1/85' })
  addProperty(writable, bacnet, 'sameHeat', { type: 'number' }, { ...write, href: 'bacnet://HEATER:47808/analog-value,1/present-value' })
  // An IO-Link master: a POST with write access rights, of the whole payload.
  const iolink = addInterface(writable, 'iolink', 'Valve block', 'iolink.http://master')
  addProperty(writable, iolink, 'valves', { type: 'integer' }, { href: '/iolink/v1/devices/master1port2', terms: { iolv_type: 'uint8', iolv_accessRights: 'RW' } })
  addProperty(writable, iolink, 'valve1', { type: 'boolean' }, { href: '/iolink/v1/devices/master1port2', terms: { iolv_type: 'BooleanT', iolv_accessRights: 'W', iolv_bitOffset: '0' } })
  addProperty(writable, iolink, 'pressure', { type: 'number' }, { href: '/iolink/v1/devices/master1port3', terms: { iolv_type: 'float32' } })
  // Properties that write where another one does, under another AID path,
  // as DataLink resolves them: the default port, case, an absolute href.
  addProperty(writable, 'InterfaceMODBUS', 'setpoint_l1', { type: 'number' }, { href: '/1/3000', terms: { modv_entity: 'HoldingRegister', modv_type: 'xsd:float' } })
  addProperty(writable, 'InterfaceMODBUS', 'trip_l1', { type: 'boolean' }, { href: '3000', terms: { modv_function: 'writeSingleCoil' } })
  addProperty(writable, 'InterfaceOPCUA', 'temperature_setpoint', { type: 'number' }, { href: 'opc.tcp://PM-200.local/?id=ns%3D2%3Bs%3DDevice.Temperature' })
  addProperty(writable, snmp, 'hostname', { type: 'string' }, { href: 'snmp://switch.local:161/.1.3.6.1.2.1.1.5.0' })
  addProperty(writable, iolink, 'outputs', { type: 'integer' }, { href: '/iolink/v1/devices/master1port2/processdata/value', terms: { iolv_type: 'uint8', iolv_accessRights: 'W' } })
  const parameter = (index: string) => ({ href: `/iolink/v1/devices/master1port2/parameters/${index}`, terms: { iolv_type: 'uint8', iolv_accessRights: 'RW' } })
  addProperty(writable, iolink, 'mode', { type: 'integer' }, parameter('58'))
  addProperty(writable, iolink, 'mode_value', { type: 'integer' }, parameter('58/value'))
  addProperty(writable, iolink, 'delay', { type: 'integer' }, parameter('59'))
  const port = addInterface(writable, 'iolink', 'Valve', 'iolink.http://master/iolink/v1/devices/master1port4')
  addProperty(writable, port, 'open', { type: 'integer' }, { terms: { iolv_type: 'uint8', iolv_accessRights: 'W' } })
  addProperty(writable, port, 'close', { type: 'integer' }, { terms: { iolv_type: 'uint8', iolv_accessRights: 'W' } })
  // Without a base, an absolute href names the master, without its user.
  const noBase = addInterface(writable, 'iolink', 'Valve without base')
  addProperty(writable, noBase, 'on', { type: 'integer' }, { href: 'iolink.http://admin@master/iolink/v1/devices/master1port5', terms: { iolv_type: 'uint8', iolv_accessRights: 'W' } })
  addProperty(writable, noBase, 'off', { type: 'integer' }, { href: 'iolink.http://master/iolink/v1/devices/master1port5', terms: { iolv_type: 'uint8', iolv_accessRights: 'W' } })
  // `?id=` and `/?id=` name a node of the base's server, with its path.
  const server = addInterface(writable, 'opcua', 'Server with a path', 'opc.tcp://pm-200.local:4840/UA')
  addProperty(writable, server, 'level', { type: 'number' }, { href: '?id=ns=2;s=Tank.Level' })
  addProperty(writable, server, 'level_setpoint', { type: 'number' }, { href: '/?id=ns=2;s=Tank.Level' })
  const device = (path: string) => referenceTo(writable, path)!
  const submodels = [writable, operational]

  async function check (submodel: JsonObject) {
    const model = readAimc(submodel)
    const references = model.configurations.flatMap(configuration => [...configuration.sources, ...configuration.sinks].map(entry => entry.reference))
    const resolved = await resolveReferences(references, async id => submodels.find(item => item.id === id) ?? null)
    const resolve = (reference: Parameters<typeof resolvedFor>[1]) => resolvedFor(resolved, reference)
    return { model, resolve, findings: validateAimcResolved(model, resolve).filter(finding => finding.code.startsWith('deviceSink')) }
  }

  it('flags a write-only BACnet source in an existing mapping', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, device(at(bacnet, 'heat')), 'value')
    addSink(submodel, 0, target('Power.Total'), 'value')
    const { model, resolve } = await check(submodel)
    expect(validateAimcResolved(model, resolve)).toContainEqual(expect.objectContaining({
      code: 'bacnetService', severity: 'error', path: model.configurations[0]!.sources[0]!.path,
    }))
  })

  it('offers as targets only top-level properties of a scalar type whose form writes', () => {
    const items = readAid(writable).interfaces
    const problems = (itf: string, name: string) => {
      const item = items.find(entry => entry.idShort === itf)!
      return deviceSinkProblems(item, item.properties.find(property => property.idShort === name)!)
    }
    expect(problems('InterfaceHTTP', 'voltage_l1')).toEqual([])
    expect(problems('InterfaceHTTP', 'voltage_l2')).toEqual(['deviceSinkForm'])
    expect(problems('InterfaceHTTP', 'status')).toEqual(['deviceSinkType', 'deviceSinkForm'])
    expect(problems('InterfaceMQTT', 'power_total')).toEqual([])
    expect(problems('InterfaceMQTT', 'energy_total')).toEqual(['deviceSinkForm'])
    expect(problems('InterfaceMODBUS', 'current_l1')).toEqual([])
    expect(problems('InterfaceMODBUS', 'current_l2')).toEqual([])
    expect(problems('InterfaceMODBUS', 'current_l3')).toEqual(['deviceSinkForm'])
    expect(problems('InterfaceMODBUS', 'frequency')).toEqual(['deviceSinkForm'])
    expect(problems('InterfaceOPCUA', 'temperature')).toEqual([])
    expect(problems(snmp, 'sysName')).toEqual([])
    expect(problems(snmp, 'ifAdminStatus')).toEqual([])
    expect(problems(snmp, 'sysUpTime')).toEqual(['deviceSinkForm'])
    // SNMP has no boolean, and DataLink speaks no SNMPv3.
    expect(problems(snmp, 'enabled')).toEqual(['deviceSinkSnmpType', 'deviceSinkSnmpVersion'])
    expect(problems(iolink, 'valves')).toEqual([])
    // A bit of the payload, and a property without write access rights.
    expect(problems(iolink, 'valve1')).toEqual(['deviceSinkIolinkPart'])
    expect(problems(iolink, 'pressure')).toEqual(['deviceSinkForm'])
    const agent = items.find(entry => entry.idShort === snmp)!
    expect(deviceSinkProblems({ ...agent, protocolVersion: 'SNMPv3' }, agent.properties[0]!)).toEqual(['deviceSinkSnmpVersion'])
    expect(deviceSinkProblems({ ...agent, protocolVersion: 'SNMPv1' }, agent.properties[0]!)).toEqual([])
    const http = items.find(entry => entry.idShort === 'InterfaceHTTP')!
    const status = http.properties.find(property => property.idShort === 'status')!
    expect(deviceSinkProblems(http, status.properties[0]!)).toEqual(['deviceSinkNested'])
    expect(deviceSinkProblems(http, { ...http.properties[0]!, constant: '230' })).toEqual(['deviceSinkConst'])
    // A single write takes one coil or register, as in DataLink.
    const modbus = items.find(entry => entry.idShort === 'InterfaceMODBUS')!
    const single = (fn: string, href: string, type?: string) => deviceSinkProblems(modbus, { ...modbus.properties[0]!, type: 'number', form: { ...modbus.properties[0]!.form!, href, terms: [{ idShort: 'modv_function', value: fn, path: '' }, ...(type ? [{ idShort: 'modv_type', value: type, path: '' }] : [])] } })
    expect(single('writeSingleHoldingRegister', '40001', 'xsd:float')).toEqual(['deviceSinkSingle'])
    expect(single('writeSingleHoldingRegister', '40001', 'xsd:short')).toEqual([])
    expect(single('writeSingleHoldingRegister', '40001?quantity=2')).toEqual(['deviceSinkSingle'])
    expect(single('writeSingleCoil', '1?quantity=3')).toEqual(['deviceSinkSingle'])
    expect(single('writeSingleCoil', '1')).toEqual([])
    expect(single('writeMultipleHoldingRegisters', '40001', 'xsd:float')).toEqual([])
    // A value is one coil, or one register without modv_type.
    expect(single('writeMultipleCoils', '1?quantity=3')).toEqual(['deviceSinkOneValue'])
    expect(single('writeMultipleHoldingRegisters', '40001?quantity=2')).toEqual(['deviceSinkOneValue'])
    expect(single('writeMultipleHoldingRegisters', '40001?quantity=2', 'xsd:int')).toEqual([])
  })

  it('warns about OPC UA writes without channel security or with security mode None', () => {
    const opcua = readAid(writable).interfaces.find(entry => entry.idShort === 'InterfaceOPCUA')!
    const temperature = opcua.properties[0]!
    expect(insecureOpcUa(opcua, temperature)).toBe(true)
    const channel = (mode: string) => ({ ...opcua, security: ['channel'], securitySchemes: [{ name: 'channel', scheme: 'uav_channelsec', path: '', fields: [{ idShort: 'uav_securityMode', value: mode, path: '' }] }] })
    expect(insecureOpcUa(channel('SignAndEncrypt'), temperature)).toBe(false)
    expect(insecureOpcUa(channel('Sign'), temperature)).toBe(false)
    expect(insecureOpcUa(channel('uav:None'), temperature)).toBe(true)
    // The form's security, where it has one, wins over the endpoint's.
    expect(insecureOpcUa(channel('Sign'), { ...temperature, form: { ...temperature.form!, security: ['nosec_sc'] } })).toBe(true)
    const http = readAid(writable).interfaces.find(entry => entry.idShort === 'InterfaceHTTP')!
    expect(insecureOpcUa(http, http.properties[0]!)).toBe(false)
  })

  it('finds device sinks DataLink cannot write, mixed sinks and actions, and warns about OPC UA', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Power.Total'), 'setpoint')
    addSink(submodel, 0, device(at('InterfaceHTTP', 'voltage_l1')), 'a')
    addSink(submodel, 0, device(at('InterfaceHTTP', 'voltage_l2')), 'b')
    addSink(submodel, 0, device(`${at('InterfaceHTTP', 'status')}.properties.state`), 'c')
    addSink(submodel, 0, device(at('InterfaceOPCUA', 'temperature')), 'd')
    addSink(submodel, 0, device('InterfaceHTTP.InteractionMetadata.actions.reset'), 'e')
    addSink(submodel, 0, target('Frequency'), 'f')
    const { findings } = await check(submodel)
    expect(findings.map(finding => [finding.severity, finding.code, finding.params?.id ?? ''])).toEqual([
      ['error', 'deviceSinkForm', 'b'],
      ['error', 'deviceSinkNested', 'c'],
      ['warning', 'deviceSinkInsecure', 'd'],
      ['error', 'deviceSinkAction', 'e'],
      ['error', 'deviceSinksMixed', ''],
    ])
    // A device sink holds no value as an AAS element does, and an action is no such finding either.
    expect(validateAimcResolved(readAimc(submodel), (await check(submodel)).resolve).some(finding => finding.code === 'sinkCannotHoldValue')).toBe(false)
  })

  it('warns about every SNMP write: SNMPv1 and SNMPv2c send the community in clear text', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Power.Total'), 'name')
    addSink(submodel, 0, device(at(snmp, 'sysName')), 'name')
    addSink(submodel, 0, device(at(snmp, 'enabled')), 'enabled')
    const { findings } = await check(submodel)
    // An SNMPv3 target is refused, not warned about.
    expect(findings.map(finding => [finding.severity, finding.code, finding.params?.id ?? ''])).toEqual([
      ['warning', 'deviceSinkInsecureSnmp', 'name'],
      ['error', 'deviceSinkSnmpType', 'enabled'],
      ['error', 'deviceSinkSnmpVersion', 'enabled'],
    ])
  })

  it('refuses IO-Link targets inside a larger payload, naming the property, and warns about booleans', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Power.Total'), 'valves')
    addSink(submodel, 0, device(at(iolink, 'valves')), 'valves')
    addSink(submodel, 0, device(at(iolink, 'valve1')), 'valve1')
    const { findings } = await check(submodel)
    // A boolean also sets every bit of its bytes.
    expect(findings.map(finding => [finding.severity, finding.code, finding.params?.id ?? '', finding.params?.name ?? ''])).toEqual([
      ['error', 'deviceSinkIolinkPart', 'valve1', 'valve1'],
      ['warning', 'deviceSinkIolinkBoolean', 'valve1', ''],
    ])
  })

  it.each([[secured, 1], [otherPort, 0]] as const)('compares a broker with and without TLS as one on the default ports (%s)', async (itf, twice) => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Power.Total'), 'value')
    addSink(submodel, 0, device(at(sparkplug, 'heat')), 'a')
    addSink(submodel, 0, device(at(itf, 'heat')), 'b')
    expect((await check(submodel)).findings.filter(finding => finding.code === 'deviceSinkTwice')).toHaveLength(twice)
  })

  it('compares IPv4 and its mapped IPv6 spelling as one S7 station', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Power.Total'), 'value')
    addSink(submodel, 0, device(at(s7, 'heat')), 'a')
    addSink(submodel, 0, device(at(mapped, 'heat')), 'b')
    expect((await check(submodel)).findings.map(finding => finding.code)).toContain('deviceSinkTwice')
  })

  it('detects a loop between two signals of the same CAN frame', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, device(at(can, 'heat')), 'a')
    addSink(submodel, 0, device(at(can, 'sameHeat')), 'b')
    setOrdered(submodel, 0, true)
    const { model, resolve } = await check(submodel)
    expect(validateAimcResolved(model, resolve).map(finding => finding.code)).toContain('canLoop')
  })

  it('detects a loop between two spellings of a Logix tag', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, device(at(enip, 'heat')), 'a')
    addSink(submodel, 0, device(at(enip, 'sameHeat')), 'b')
    setOrdered(submodel, 0, true)
    const { model, resolve } = await check(submodel)
    expect(validateAimcResolved(model, resolve).map(finding => finding.code)).toContain('enipLoop')
  })

  it.each([
    ['Modbus', 'InterfaceMODBUS', 'current_l1', 'setpoint_l1'],
    ['OPC UA', 'InterfaceOPCUA', 'temperature', 'temperature_setpoint'],
    ['CAN', can, 'heat', 'sameHeat'],
    ['EtherNet/IP', enip, 'heat', 'sameHeat'],
    ['S7', s7, 'heat', 'sameHeat'],
    ['Sparkplug B', sparkplug, 'heat', 'sameHeat'],
    ['BACnet', bacnet, 'heat', 'sameHeat'],
    ['SNMP', snmp, 'sysName', 'hostname'],
    ['IO-Link', iolink, 'valves', 'outputs'],
    ['IO-Link parameter', iolink, 'mode', 'mode_value'],
    ['IO-Link base', port, 'open', 'close'],
    ['IO-Link href', noBase, 'on', 'off'],
    ['OPC UA server', server, 'level', 'level_setpoint'],
  ])('writes one %s address twice only in order, as DataLink compares them', async (_, itf, first, second) => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Power.Total'), 'value')
    addSink(submodel, 0, device(at(itf, first)), 'a')
    addSink(submodel, 0, device(at(itf, second)), 'b')
    expect((await check(submodel)).findings.filter(finding => finding.code === 'deviceSinkTwice')).toEqual([{ severity: 'error', code: 'deviceSinkTwice', path: 'MappingConfigurations[0]', params: { first: 'a', second: 'b' } }])
    setOrdered(submodel, 0, true)
    expect((await check(submodel)).findings.filter(finding => finding.code === 'deviceSinkTwice')).toEqual([])
  })

  it.each([
    ['a Modbus coil from the holding register with its number', 'InterfaceMODBUS', 'current_l1', 'trip_l1'],
    ['two CAN frames', can, 'heat', 'fan'],
    ['two Logix tags', enip, 'heat', 'fan'],
    ['two offsets in an S7 data block', s7, 'heat', 'fan'],
    ['two metrics on one Sparkplug B topic', sparkplug, 'heat', 'fan'],
    ['two parameters of one IO-Link device', iolink, 'mode', 'delay'],
  ])('tells %s', async (_, itf, first, second) => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Overheated'), 'trip')
    addSink(submodel, 0, device(at(itf, first)), 'a')
    addSink(submodel, 0, device(at(itf, second)), 'b')
    expect((await check(submodel)).findings.filter(finding => finding.code === 'deviceSinkTwice')).toEqual([])
  })

  it('takes targets of the kind of the mapping\'s other sinks', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSink(submodel, 0, device(at('InterfaceMQTT', 'power_total')), 'a')
    const { model, resolve } = await check(submodel)
    expect(targetKind(model.configurations[0]!, resolve)).toBe('device')
    // Changing the only sink: any kind.
    expect(targetKind(model.configurations[0]!, resolve, 0)).toBeUndefined()
    setReference(submodel, 0, 'Sinks', 0, target('Frequency'))
    const changed = await check(submodel)
    expect(targetKind(changed.model.configurations[0]!, changed.resolve)).toBe('aas')
  })

  it('writes one property twice only in order, set on the Sinks list alone', async () => {
    const submodel = newAimcSubmodel('urn:test:aimc')
    addConfiguration(submodel)
    addSource(submodel, 0, target('Overheated'), 'trip')
    addSink(submodel, 0, device(at('InterfaceMODBUS', 'current_l1')), 'on')
    addSink(submodel, 0, device(at('InterfaceMODBUS', 'current_l1')), 'off')
    const mapping = elementAt(submodel, 'MappingConfigurations[0]')!
    childNamed(mapping, 'Sources')!.orderRelevant = true
    expect((await check(submodel)).findings).toEqual([{ severity: 'error', code: 'deviceSinkTwice', path: 'MappingConfigurations[0]', params: { first: 'on', second: 'off' } }])
    expect(readAimc(submodel).configurations[0]!.ordered).toBe(false)

    setOrdered(submodel, 0, true)
    expect(readAimc(submodel).configurations[0]!.ordered).toBe(true)
    expect((await check(submodel)).findings).toEqual([])
    delete childNamed(mapping, 'Sinks')!.orderRelevant
    expect(readAimc(submodel).configurations[0]!.ordered).toBe(true)
    moveSink(submodel, 0, 1, 0)
    expect(readAimc(submodel).configurations[0]!.sinks.map(sink => sink.sinkId)).toEqual(['off', 'on'])
    // The Sources list keeps its value, and the template's other lists theirs.
    expect(childNamed(mapping, 'Sources')!.orderRelevant).toBe(true)
    expect(childNamed(submodel, 'MappingConfigurations')!.orderRelevant).toBe(false)
    expect(verify(submodel)).toEqual([])
    setOrdered(submodel, 0, false)
    expect(childNamed(mapping, 'Sinks')!.orderRelevant).toBe(false)
  })
})
