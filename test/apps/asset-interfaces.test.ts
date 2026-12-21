// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject } from '@basyx/studio-sdk'
import { readFileSync } from 'node:fs'
import { jsonization, verification } from '@aas-core-works/aas-core3.1-typescript'
import { describe, expect, it } from 'vitest'
import { addressOf, detectBinding, flatProperties, readAid, resolveHref, termValue } from '../../apps/asset-interfaces/ui/src/model/aid'
import { aimcSubmodelSemanticIds, convertAimcToV2, readAimc, uniqueId } from '../../apps/asset-interfaces/ui/src/model/aimc'
import { genericFormTerms, templateBindings } from '../../apps/asset-interfaces/ui/src/model/bindings'
import { childNamed, children, decodeBase64, encodeBase64, semanticId, supplementalSemanticIds } from '../../apps/asset-interfaces/ui/src/model/elements'
import { elementAt, lastIdShort, locate, parsePath, referenceTo } from '../../apps/asset-interfaces/ui/src/model/references'
import { canHoldValue, displayValue, resolvedFor, resolveReferences } from '../../apps/asset-interfaces/ui/src/model/resolve'
import { instantiate, newAidSubmodel, newAimcSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { definesEntryPoint, validateAid, validateAimc } from '../../apps/asset-interfaces/ui/src/model/validate'

// The asset interfaces app's model of IDTA 02017 (AID) and IDTA 02027
// (AIMC), against the IDTA templates of every AID version and the AID 1.2.1
// example (CC BY 4.0, admin-shell-io/submodel-templates).

const fixtures = new URL('fixtures/asset-interfaces/', import.meta.url)

function environment (name: string): { submodels: JsonObject[] } {
  return JSON.parse(readFileSync(new URL(name, fixtures), 'utf8'))
}

function submodel (name: string, idShort: string): JsonObject {
  const found = environment(name).submodels.find(item => item.idShort === idShort)
  if (!found) {
    throw new Error(`${name} has no ${idShort}`)
  }
  return found
}

/** Errors of AAS Core's verification of a submodel; empty if it is valid. */
function verify (value: JsonObject): string[] {
  const parsed = jsonization.submodelFromJsonable(value as never)
  if (parsed.error !== null) {
    return [`${parsed.error.path}: ${parsed.error.message}`]
  }
  return [...verification.verify(parsed.mustValue())].map(error => `${error.path}: ${error.message}`)
}

function hasTemplateQualifier (element: unknown): boolean {
  if (Array.isArray(element)) {
    return element.some(item => hasTemplateQualifier(item))
  }
  if (typeof element !== 'object' || element === null) {
    return false
  }
  const object = element as JsonObject
  const qualifiers = Array.isArray(object.qualifiers) ? object.qualifiers as JsonObject[] : []
  return qualifiers.some(qualifier => qualifier.kind === 'TemplateQualifier' || String(qualifier.type).startsWith('SMT/'))
    || Object.values(object).some(value => hasTemplateQualifier(value))
}

const example = submodel('aid-1.2.1-example.json', 'AssetInterfacesDescription')
const exampleAimc = submodel('aid-1.2.1-example.json', 'AssetInterfacesMappingConfiguration')

describe('AID model', () => {
  it('reads every interface of the 1.2.1 example with its binding', () => {
    const model = readAid(example)
    expect(model.version).toBe('1.2')
    expect(model.interfaces.map(item => [item.idShort, item.binding])).toEqual([
      ['InterfaceHTTP', 'http'],
      ['InterfaceMODBUS', 'modbus'],
      ['InterfaceMQTT', 'mqtt'],
      ['InterfaceOPCUA', 'opcua'],
      ['InterfaceBACNET', 'bacnet'],
      ['InterfaceIOLINK_OVER_PROFINET', 'iolink'],
      ['InterfaceIOLINK_OVER_REST', 'iolink'],
      ['InterfaceCAN', 'can'],
      ['InterfaceSNMP', 'snmp'],
    ])
  })

  it('reads endpoint, security and properties', () => {
    const http = readAid(example).interfaces[0]!
    expect(http.base).toBe('http://127.0.0.1:8080')
    expect(http.contentType).toBe('application/json')
    expect(http.securitySchemes.map(scheme => scheme.name)).toContain('nosec_sc')
    expect(http.security.length).toBeGreaterThan(0)
    const voltage = http.properties[0]!
    expect(voltage).toMatchObject({ idShort: 'Voltage_L1_N', title: 'Voltage L1 to N', type: 'float', unit: 'V', observable: true })
    expect(voltage.form?.href).toBe('L1')
    // Terms the template does not have stay in the model, so writes can keep them.
    expect(termValue(voltage.form!.terms, 'htv_pollingTime')).toBe('1000')
  })

  it('shows each binding\'s address of a property', () => {
    const model = readAid(example)
    const address = (index: number) => {
      const item = model.interfaces[index]!
      return addressOf(item.binding, item.base, item.properties[0]!.form)
    }
    expect(address(0)).toBe('GET http://127.0.0.1:8080/L1')
    expect(address(1)).toBe('1 ×2')
    expect(address(2)).toBe('voltage/L1')
    expect(address(3)).toBe('ns=1;s=Line1Voltage')
    expect(address(4)).toBe('/0,1/85')
  })

  it('resolves hrefs against base where both are URLs', () => {
    expect(resolveHref('http://host:8080', '/a/b')).toBe('http://host:8080/a/b')
    expect(resolveHref('http://host:8080/api/', 'L2')).toBe('http://host:8080/api/L2')
    expect(resolveHref('modbus+tcp://host:502/99/', '1?quantity=2')).toBe('modbus+tcp://host:502/99/1?quantity=2')
    expect(resolveHref('192.168.0.1', '1.3.6.1')).toBe('1.3.6.1')
    expect(resolveHref('http://host', 'https://other/x')).toBe('https://other/x')
    expect(resolveHref('http://host', undefined)).toBe('http://host')
  })

  it('recognises the versions of the templates', () => {
    expect(readAid(submodel('aid-1.0.1-template.json', 'AssetInterfacesDescription')).version).toBe('1.0')
    expect(readAid(submodel('aid-1.1.2-template.json', 'AssetInterfacesDescription')).version).toBe('1.1')
    expect(readAid(submodel('aid-1.2.1-template.json', 'AssetInterfacesDescription')).version).toBe('1.2')
  })

  it('recognises a binding by its terms where the semantic ID is wrong (AID 1.1 template)', () => {
    const template = submodel('aid-1.1.2-template.json', 'AssetInterfacesDescription')
    const opcua = children(template).find(element => element.idShort === 'InterfaceTemplateForOPCUA')!
    expect(detectBinding(opcua)).toEqual({ binding: 'opcua', declared: 'mqtt' })
    const findings = validateAid(readAid(template))
    expect(findings).toContainEqual(expect.objectContaining({ code: 'bindingMismatch', path: 'InterfaceTemplateForOPCUA' }))
  })

  it('has the terms and semantic IDs of the 1.2.1 template for every binding', () => {
    const template = submodel('aid-1.2.1-template.json', 'AssetInterfacesDescription')
    for (const binding of templateBindings) {
      const item = children(template).find(element => supplementalSemanticIds(element).some(id => binding.semanticIds.includes(id)))
      expect(item, binding.id).toBeDefined()
      const property = children(childNamed(childNamed(item, 'InteractionMetadata'), 'properties'))[0]
      const form = childNamed(property, 'forms')
      const terms = children(form).filter(element => !(genericFormTerms as readonly string[]).includes(String(element.idShort)))
      expect(terms.map(element => [element.idShort, semanticId(element)]), binding.id)
        .toEqual(binding.formTerms.map(term => [term.idShort, term.semanticId]))
      const endpoint = children(childNamed(item, 'EndpointMetadata')).filter(element => String(element.idShort).startsWith(binding.prefix))
      expect(endpoint.map(element => [element.idShort, semanticId(element)]), binding.id)
        .toEqual(binding.endpointTerms.map(term => [term.idShort, term.semanticId]))
    }
  })

  it('finds the mistakes of the example', () => {
    // The IDTA example misspells a scheme, leaves two titles out and refers
    // to the submodel instead of a scheme.
    expect(validateAid(readAid(example)).filter(finding => finding.severity === 'error')).toEqual([
      { severity: 'error', code: 'securityUndefined', path: 'InterfaceMODBUS.EndpointMetadata.security', params: { name: 'nosed_sc' } },
      { severity: 'error', code: 'interfaceTitleMissing', path: 'InterfaceBACNET' },
      { severity: 'error', code: 'securityReferenceInvalid', path: 'InterfaceBACNET.EndpointMetadata.security' },
      // The CAN example points at InterfaceTemplateForCAN instead of InterfaceCAN.
      ...[1, 2, 3].map(n => ({ severity: 'error', code: 'canAddress', path: `InterfaceCAN.InteractionMetadata.properties.MotorVoltage.properties.Voltage_L${n}_N` })),
      { severity: 'error', code: 'interfaceTitleMissing', path: 'InterfaceSNMP' },
    ])
  })

  it('reports missing forms, hrefs and undefined security schemes', () => {
    const broken = structuredClone(example)
    const http = children(broken)[0]!
    const properties = childNamed(childNamed(http, 'InteractionMetadata'), 'properties')!
    const [first, second] = children(properties)
    first!.value = children(first).filter(element => element.idShort !== 'forms')
    const form = childNamed(second, 'forms')!
    form.value = children(form).filter(element => element.idShort !== 'href')
    childNamed(childNamed(http, 'EndpointMetadata'), 'securityDefinitions')!.value = []
    const codes = validateAid(readAid(broken)).map(finding => finding.code)
    expect(codes).toContain('formMissing')
    expect(codes).toContain('hrefMissing')
    expect(codes).toContain('securityUndefined')
  })

  it('lists nested properties depth first', () => {
    const tree = [{ idShort: 'a', properties: [{ idShort: 'b', properties: [] }] }, { idShort: 'c', properties: [] }]
    expect(flatProperties(tree as never).map(property => property.idShort)).toEqual(['a', 'b', 'c'])
  })
})

describe('AIMC model', () => {
  it('reads the 1.0 example as pairs with one ID per pair', () => {
    const model = readAimc(exampleAimc)
    expect(model.version).toBe('1.0')
    expect(model.configurations).toHaveLength(5)
    const [http] = model.configurations
    expect(http!.interfaceReference?.keys.at(-1)?.value).toBe('InterfaceHTTP')
    expect(http!.transformation).toBeUndefined()
    expect(http!.sources.map(source => source.sourceId)).toEqual(http!.sinks.map(sink => sink.sinkId))
    expect(locate(http!.sources[0]!.reference)?.idShortPath).toBe('InterfaceHTTP.InteractionMetadata.properties.Voltage_L1_N')
    expect(locate(http!.sinks[0]!.reference)?.idShortPath).toBe('ViaHTTP.L1')
    const findings = validateAimc(model)
    expect(findings).toContainEqual(expect.objectContaining({ code: 'aimcVersion1' }))
    expect(findings.filter(finding => finding.severity === 'error')).toEqual([])
  })

  it('converts 1.0 to a valid 2.0 submodel with the same mappings', () => {
    const converted = convertAimcToV2(exampleAimc)
    expect(semanticId(converted)).toBe(aimcSubmodelSemanticIds['2.0'])
    expect(converted.id).toBe(exampleAimc.id)
    expect(verify(converted)).toEqual([])
    const before = readAimc(exampleAimc)
    const after = readAimc(converted)
    expect(after.version).toBe('2.0')
    expect(after.configurations.map(configuration => configuration.sources.map(source => [source.sourceId, locate(source.reference)])))
      .toEqual(before.configurations.map(configuration => configuration.sources.map(source => [source.sourceId, locate(source.reference)])))
    expect(after.configurations[0]!.sources[0]!.path).toBe('MappingConfigurations[0].Sources[0]')
    expect(validateAimc(after)).toEqual([])
  })

  it('reads the 2.0 template and reports its empty references', () => {
    const model = readAimc(submodel('aimc-2.0.1-template.json', 'AssetInterfacesMappingConfiguration'))
    expect(model.version).toBe('2.0')
    expect(model.configurations).toHaveLength(1)
    expect(model.configurations[0]!.defaultPollingInterval).toBe(1)
    const codes = validateAimc(model).map(finding => finding.code)
    expect(codes).toContain('sourceReferenceMissing')
    expect(codes).toContain('sinkReferenceMissing')
  })

  it('reads a Lua transformation and checks its entry point', () => {
    const script = 'function aimc_main(sources)\n  return { celsius = (sources["fahrenheit"] - 32) * 5 / 9 } -- °C\nend\n'
    const converted = convertAimcToV2(exampleAimc)
    const configuration = children(childNamed(converted, 'MappingConfigurations'))[0]!
    ;(configuration.value as JsonObject[]).unshift({ modelType: 'Blob', idShort: 'Transformation', contentType: 'text/plain', value: encodeBase64(script) })
    const model = readAimc(converted)
    expect(model.configurations[0]!.transformation).toBe(script)
    // With a transformation, sources and sinks need not pair.
    model.configurations[0]!.sinks.pop()
    expect(validateAimc(model).map(finding => finding.code)).not.toContain('pairCount')
    model.configurations[0]!.transformation = 'return 1'
    expect(validateAimc(model).map(finding => finding.code)).toContain('entryPointMissing')
  })

  it('reports unpaired and duplicate IDs without a transformation', () => {
    const model = readAimc(convertAimcToV2(exampleAimc))
    const [configuration] = model.configurations
    configuration!.sinks[0]!.sinkId = 'other'
    configuration!.sources[2]!.sourceId = configuration!.sources[1]!.sourceId
    const codes = validateAimc(model).map(finding => finding.code)
    expect(codes).toEqual(expect.arrayContaining(['sourceUnpaired', 'sinkUnpaired', 'sourceIdDuplicate']))
  })

  it('asks for a polling interval for sources that are polled', () => {
    const model = readAimc(convertAimcToV2(exampleAimc))
    const codes = validateAimc(model, { bindingOfSource: () => 'http' }).map(finding => finding.code)
    expect(codes).toContain('pollingMissing')
    expect(validateAimc(model, { bindingOfSource: () => 'mqtt' }).map(finding => finding.code)).not.toContain('pollingMissing')
  })

  it('makes unique IDs from names', () => {
    const taken = new Set<string>()
    expect([uniqueId('Voltage L1', taken), uniqueId('Voltage_L1', taken), uniqueId('', taken)]).toEqual(['Voltage_L1', 'Voltage_L1_2', 'value'])
  })

  it('recognises entry points', () => {
    expect(definesEntryPoint('function aimc_main(sources) end')).toBe(true)
    expect(definesEntryPoint('aimc_main = function (s) end')).toBe(true)
    expect(definesEntryPoint('function main(sources) end')).toBe(false)
  })
})

describe('resolving sources and sinks', () => {
  it('finds AID properties and AAS elements, reading each submodel once', async () => {
    const submodels = environment('aid-1.2.1-example.json').submodels
    const reads: string[] = []
    const getSubmodel = async (id: string) => {
      reads.push(id)
      return submodels.find(item => item.id === id) ?? null
    }
    const [http] = readAimc(exampleAimc).configurations
    const references = [...http!.sources.map(source => source.reference), ...http!.sinks.map(sink => sink.reference)]
    const resolved = await resolveReferences(references, getSubmodel)
    expect(reads).toHaveLength(2)
    const source = resolvedFor(resolved, http!.sources[0]!.reference)
    expect(source.found).toBe(true)
    expect(source.aid?.item.binding).toBe('http')
    expect(source.aid?.property.title).toBe('Voltage L1 to N')
    const sink = resolvedFor(resolved, http!.sinks[0]!.reference)
    expect(sink).toMatchObject({ found: true, submodelIdShort: 'OperationalData', aid: undefined })
    expect(displayValue(sink.element)).toBe('97.66')
    expect(canHoldValue(sink.element)).toBe(true)
  })

  it('marks references to missing submodels and elements as not found', async () => {
    const reference = { type: 'ModelReference', keys: [{ type: 'Submodel', value: 'urn:missing' }, { type: 'Property', value: 'x' }] }
    const resolved = await resolveReferences([reference, null], async () => {
      throw new Error('not found')
    })
    expect(resolvedFor(resolved, reference).found).toBe(false)
  })
})

describe('the demo of the test environment', () => {
  const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
  const byIdShort = (idShort: string) => demo.submodels.find(item => item.idShort === idShort)!

  it('has a valid AID with four protocols', () => {
    const model = readAid(byIdShort('AssetInterfacesDescription'))
    expect(model.interfaces.map(item => item.binding)).toEqual(['http', 'mqtt', 'modbus', 'opcua'])
    expect(validateAid(model)).toEqual([])
    expect(model.interfaces[0]!.properties[3]!.properties.map(property => property.idShort)).toEqual(['state', 'uptime'])
  })

  it('reports only the frequency without a polling interval', async () => {
    const model = readAimc(byIdShort('AssetInterfacesMappingConfiguration'))
    const references = model.configurations.flatMap(configuration => [...configuration.sources, ...configuration.sinks].map(item => item.reference))
    const resolved = await resolveReferences(references, async id => demo.submodels.find(item => item.id === id) ?? null)
    expect([...resolved.values()].every(item => item.found)).toBe(true)
    const findings = validateAimc(model, { bindingOfSource: (index, configuration) => resolvedFor(resolved, configuration.sources[index]!.reference).aid?.item.binding })
    expect(findings).toEqual([{ severity: 'warning', code: 'pollingMissing', path: 'MappingConfigurations[2].Sources[3]', params: { id: 'frequency', protocol: 'Modbus' } }])
    expect(model.configurations.map(configuration => configuration.transformation === undefined)).toEqual([true, false, true, false])
  })

  it('converts its AIMC 1.0 to the first mapping of its AIMC 2.0', () => {
    const converted = readAimc(convertAimcToV2(byIdShort('AssetInterfacesMappingConfigurationV1')))
    const current = readAimc(byIdShort('AssetInterfacesMappingConfiguration'))
    const pairs = (configuration: typeof current.configurations[number]) => configuration.sources.map((source, index) => [locate(source.reference), locate(configuration.sinks[index]!.reference)])
    expect(pairs(converted.configurations[0]!)).toEqual(pairs(current.configurations[0]!))
  })
})

describe('references', () => {
  it('locates elements below lists by index', () => {
    const reference = {
      type: 'ModelReference',
      keys: [
        { type: 'Submodel', value: 'urn:sm' },
        { type: 'SubmodelElementList', value: 'MappingConfigurations' },
        { type: 'SubmodelElementCollection', value: '0' },
        { type: 'Property', value: 'DefaultPollingInterval' },
      ],
    }
    expect(locate(reference)).toEqual({ submodelId: 'urn:sm', idShortPath: 'MappingConfigurations[0].DefaultPollingInterval' })
    expect(lastIdShort(reference)).toBe('DefaultPollingInterval')
    expect(locate({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: 'x' }] })).toBeNull()
    expect(parsePath('a.b[2].c')).toEqual(['a', 'b', 2, 'c'])
  })

  it('builds references to elements and finds them again', () => {
    const converted = convertAimcToV2(exampleAimc)
    const path = 'MappingConfigurations[1].Sources[0].SourceId'
    const reference = referenceTo(converted, path)
    expect(reference?.keys.map(key => key.type)).toEqual(['Submodel', 'SubmodelElementList', 'SubmodelElementCollection', 'SubmodelElementList', 'SubmodelElementCollection', 'Property'])
    expect(locate(reference)?.idShortPath).toBe(path)
    expect(elementAt(converted, path)?.idShort).toBe('SourceId')
    expect(referenceTo(converted, 'MappingConfigurations[9]')).toBeNull()
  })
})

describe('templates', () => {
  it('creates a valid AID 1.2.1 with interfaces and no template qualifiers', () => {
    const created = newAidSubmodel('urn:example:aid', [
      { binding: 'http', idShort: 'InterfaceHTTP', title: 'Meter over HTTP', base: 'http://meter.local' },
      { binding: 'mqtt', idShort: 'InterfaceMQTT', title: 'Meter over MQTT' },
    ])
    expect(created.kind).toBe('Instance')
    expect((created.administration as JsonObject | undefined)?.templateId).toBeUndefined()
    expect(hasTemplateQualifier(created)).toBe(false)
    expect(verify(created)).toEqual([])
    const model = readAid(created)
    expect(model.version).toBe('1.2')
    expect(model.interfaces.map(item => [item.idShort, item.binding, item.title, item.base])).toEqual([
      ['InterfaceHTTP', 'http', 'Meter over HTTP', 'http://meter.local'],
      ['InterfaceMQTT', 'mqtt', 'Meter over MQTT', undefined],
    ])
    expect(model.interfaces[0]!.security).toEqual(['nosec_sc'])
    expect(model.interfaces[0]!.securitySchemes.map(scheme => scheme.name)).toEqual(['nosec_sc'])
    expect(validateAid(model).filter(finding => finding.severity === 'error')).toEqual([])
  })

  it('creates a valid empty AIMC 2.0.1', () => {
    const created = newAimcSubmodel('urn:example:aimc')
    expect(verify(created)).toEqual([])
    expect(hasTemplateQualifier(created)).toBe(false)
    expect(readAimc(created)).toEqual({ version: '2.0', configurations: [] })
  })

  it('keeps optional elements only where asked', () => {
    const element = {
      modelType: 'SubmodelElementCollection',
      idShort: 'x',
      value: [
        { modelType: 'Property', idShort: 'a', valueType: 'xs:string', qualifiers: [{ type: 'SMT/Cardinality', kind: 'TemplateQualifier', valueType: 'xs:string', value: 'ZeroToOne' }] },
        { modelType: 'Property', idShort: 'b', valueType: 'xs:string', qualifiers: [{ type: 'SMT/Cardinality', kind: 'TemplateQualifier', valueType: 'xs:string', value: 'One' }] },
      ],
    }
    expect(children(instantiate(element)).map(child => child.idShort)).toEqual(['b'])
    expect(children(instantiate(element, path => path === 'a')).map(child => child.idShort)).toEqual(['a', 'b'])
  })
})

describe('Blob text', () => {
  it('round-trips UTF-8 through base64', () => {
    const value = 'local x = "°C ✓"\n'
    expect(decodeBase64(encodeBase64(value))).toBe(value)
  })
})
