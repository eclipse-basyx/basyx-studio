// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { jsonization, verification } from '@aas-core-works/aas-core3.1-typescript'
import { describe, expect, it } from 'vitest'
import { blobText, fillBlobValues, readAimc } from '../../apps/asset-interfaces/ui/src/model/aimc'
import { addConfiguration, addSink, addSource, connect, convertInPlace, disconnect, duplicateConfiguration, isAimcV1, removeConfiguration, removeSink, removeSource, renameId, setDefaultPolling, setReference, setSourcePolling, setTransformation } from '../../apps/asset-interfaces/ui/src/model/aimc-edit'
import { childNamed, children } from '../../apps/asset-interfaces/ui/src/model/elements'
import { compileFlow, readFlow } from '../../apps/asset-interfaces/ui/src/model/flow-lua'
import { elementAt, locate, referenceTo } from '../../apps/asset-interfaces/ui/src/model/references'
import { addTargetProperty, normalizeName, suggestTargets, valueElements, valueTypeFor } from '../../apps/asset-interfaces/ui/src/model/targets'
import { newAimcSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { validateAimc } from '../../apps/asset-interfaces/ui/src/model/validate'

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
