// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Generates the asset interfaces demo (open/studio-asset-interfaces.json) for
// the Asset Interfaces app: a power meter with an Asset Interfaces
// Description 1.2 (HTTP with basic auth and a nested object, MQTT, Modbus TCP
// and OPC UA), an Asset Interfaces Mapping Configuration 2.0 (two mappings
// that pair sources and targets by ID, one of them with per-source polling and
// a source left without an interval, and two with a Lua transformation), the
// same MQTT mapping as AIMC 1.0, and the operational data the mappings write.
// Every element is written here, so the fixture carries no third-party
// content. Verified with AAS Core 3.1.
//
// Run with: pnpm testenv:fixtures

import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { jsonization, verification } = require('@aas-core-works/aas-core3.1-typescript')

const fixturesDir = dirname(fileURLToPath(import.meta.url))

const ids = {
  shell: 'urn:studio:test:aas:asset-interfaces',
  asset: 'urn:studio:test:asset:asset-interfaces:pm-200-000417',
  aid: 'urn:studio:test:sm:asset-interfaces:aid',
  aimc: 'urn:studio:test:sm:asset-interfaces:aimc',
  aimc1: 'urn:studio:test:sm:asset-interfaces:aimc-1-0',
  operational: 'urn:studio:test:sm:asset-interfaces:operational-data',
}

const aid = 'https://admin-shell.io/idta/AssetInterfacesDescription'
const aimc = 'https://admin-shell.io/idta/AssetInterfacesMappingConfiguration'
const td = 'https://www.w3.org/2019/wot/td#'
const hypermedia = 'https://www.w3.org/2019/wot/hypermedia#'
const security = 'https://www.w3.org/2019/wot/security#'
const jsonSchema = 'https://www.w3.org/2019/wot/json-schema#'

// ---------------------------------------------------------------------------
// Elements
// ---------------------------------------------------------------------------

const en = text => [{ language: 'en', text }]
const global = value => ({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value }] })

function property (idShort, semanticId, value, valueType = 'xs:string') {
  return { modelType: 'Property', idShort, ...(semanticId ? { semanticId: global(semanticId) } : {}), valueType, ...(value === undefined ? {} : { value: String(value) }) }
}

function collection (idShort, semanticId, value, extra = {}) {
  return { modelType: 'SubmodelElementCollection', ...(idShort ? { idShort } : {}), ...(semanticId ? { semanticId: global(semanticId) } : {}), ...extra, value }
}

function list (idShort, semanticId, itemSemanticId, typeValueListElement, value) {
  return {
    modelType: 'SubmodelElementList',
    idShort,
    semanticId: global(semanticId),
    orderRelevant: false,
    semanticIdListElement: global(itemSemanticId),
    typeValueListElement,
    ...(value.length > 0 ? { value } : {}),
  }
}

/** A model reference to an element: the submodel, then each [type, idShort]. */
function reference (submodelId, ...path) {
  return { type: 'ModelReference', keys: [{ type: 'Submodel', value: submodelId }, ...path.map(([type, value]) => ({ type, value }))] }
}

// ---------------------------------------------------------------------------
// Asset Interfaces Description 1.2
// ---------------------------------------------------------------------------

function securityDefinition (name, scheme, fields = []) {
  const type = { nosec: 'NoSecurityScheme', basic: 'BasicSecurityScheme' }[scheme]
  return collection(name, `${security}${type}`, [property('scheme', `${security}SecurityScheme`, scheme), ...fields])
}

function aidProperty (idShort, { title, type, unit, observable, nested, form }) {
  return collection(idShort, `${aid}/1/0/PropertyDefinition`, [
    property('title', `${td}title`, title),
    property('type', 'https://www.w3.org/1999/02/22-rdf-syntax-ns#type', type),
    ...(unit ? [property('unit', 'https://schema.org/unitCode', unit)] : []),
    ...(observable === undefined ? [] : [property('observable', `${td}isObservable`, observable, 'xs:boolean')]),
    ...(nested
      ? [collection('properties', `${jsonSchema}properties`, nested.map(([name, fields]) => collection(name, `${jsonSchema}propertyName`, [
          property('key', `${aid}/1/0/key`, name),
          property('title', `${td}title`, fields.title),
          property('type', 'https://www.w3.org/1999/02/22-rdf-syntax-ns#type', fields.type),
          ...(fields.unit ? [property('unit', 'https://schema.org/unitCode', fields.unit)] : []),
        ])))]
      : []),
    ...(form ? [collection('forms', `${td}hasForm`, form)] : []),
  ])
}

function form (href, terms, contentType) {
  return [
    property('href', `${hypermedia}hasTarget`, href),
    ...(contentType ? [property('contentType', `${hypermedia}forContentType`, contentType)] : []),
    ...terms,
  ]
}

function aidInterface (idShort, binding, title, endpoint, schemes, used, properties) {
  return collection(idShort, `${aid}/1/0/Interface`, [
    property('title', `${td}title`, title),
    property('created', 'http://purl.org/dc/terms/created', '2026-11-30T09:00:00Z'),
    collection('EndpointMetadata', `${aid}/1/0/EndpointMetadata`, [
      ...endpoint,
      list('security', `${td}hasSecurityConfiguration`, `${td}definesSecurityScheme`, 'ReferenceElement', [{
        modelType: 'ReferenceElement',
        semanticId: global(`${td}definesSecurityScheme`),
        value: reference(ids.aid, ['SubmodelElementCollection', idShort], ['SubmodelElementCollection', 'EndpointMetadata'], ['SubmodelElementCollection', 'securityDefinitions'], ['SubmodelElementCollection', used]),
      }]),
      collection('securityDefinitions', `${td}definesSecurityScheme`, schemes),
    ]),
    collection('InteractionMetadata', `${aid}/1/0/InteractionMetadata`, [
      collection('properties', `${td}PropertyAffordance`, properties),
    ]),
  ], { supplementalSemanticIds: [global(binding), global('https://www.w3.org/2019/wot/td')] })
}

const http = (method, href) => form(href, [property('htv_methodName', 'https://www.w3.org/2011/http#methodName', method)])
function mqtt (topic, qos, retain) {
  return form(topic, [
    ...(retain === undefined ? [] : [property('mqv_retain', 'https://www.w3.org/2019/wot/mqtt#hasRetainFlag', retain, 'xs:boolean')]),
    property('mqv_controlPacket', 'https://www.w3.org/2019/wot/mqtt#ControlPacket', 'subscribe'),
    property('mqv_qos', 'https://www.w3.org/2019/wot/mqtt#hasQoSFlag', qos),
  ])
}
function modbus (register) {
  return form(`${register}?quantity=2`, [
    property('modv_function', 'https://www.w3.org/2019/wot/modbus#hasFunction', 'readHoldingRegisters'),
    property('modv_type', 'https://www.w3.org/2019/wot/modbus#hasPayloadDataType', 'xsd:float'),
  ])
}
const opcua = (node, browsePath) => form(`?id=${node}`, [property('uav_browsePath', 'http://opcfoundation.org/UA/WoT-Binding/browsePath', browsePath)])

const nosec = securityDefinition('nosec_sc', 'nosec')

const aidSubmodel = {
  modelType: 'Submodel',
  id: ids.aid,
  idShort: 'AssetInterfacesDescription',
  kind: 'Instance',
  semanticId: global(`${aid}/1/2/Submodel`),
  submodelElements: [
    aidInterface('InterfaceHTTP', 'http://www.w3.org/2011/http', 'PM-200 REST API', [
      property('base', `${td}baseURI`, 'http://pm-200.local:8080/api/'),
      property('contentType', `${hypermedia}forContentType`, 'application/json'),
    ], [nosec, securityDefinition('basic_sc', 'basic', [property('in', `${security}in`, 'header')])], 'basic_sc', [
      aidProperty('voltage_l1', { title: 'Voltage L1–N', type: 'number', unit: 'V', observable: false, form: http('GET', 'measurements/voltage/l1') }),
      aidProperty('voltage_l2', { title: 'Voltage L2–N', type: 'number', unit: 'V', observable: false, form: http('GET', 'measurements/voltage/l2') }),
      aidProperty('voltage_l3', { title: 'Voltage L3–N', type: 'number', unit: 'V', observable: false, form: http('GET', 'measurements/voltage/l3') }),
      aidProperty('status', {
        title: 'Device status',
        type: 'object',
        nested: [['state', { title: 'Operating state', type: 'string' }], ['uptime', { title: 'Uptime', type: 'integer', unit: 's' }]],
        form: http('GET', 'status'),
      }),
    ]),
    aidInterface('InterfaceMQTT', 'http://www.w3.org/2011/mqtt', 'PM-200 MQTT', [
      property('base', `${td}baseURI`, 'mqtt://broker.local:1883'),
      property('contentType', `${hypermedia}forContentType`, 'application/json'),
    ], [nosec], 'nosec_sc', [
      aidProperty('power_total', { title: 'Active power', type: 'number', unit: 'W', observable: true, form: mqtt('pm200/000417/power', '1') }),
      aidProperty('energy_total', { title: 'Active energy', type: 'number', unit: 'kWh', observable: true, form: mqtt('pm200/000417/energy', '1', true) }),
    ]),
    aidInterface('InterfaceMODBUS', 'http://www.w3.org/2011/modbus', 'PM-200 Modbus TCP', [
      property('base', `${td}baseURI`, 'modbus+tcp://pm-200.local:502/1/'),
      property('contentType', `${hypermedia}forContentType`, 'application/octet-stream'),
      property('modv_mostSignificantByte', 'https://www.w3.org/2019/wot/modbus#hasMostSignificantByte', true, 'xs:boolean'),
      property('modv_mostSignificantWord', 'https://www.w3.org/2019/wot/modbus#hasMostSignificantWord', true, 'xs:boolean'),
    ], [nosec], 'nosec_sc', [
      aidProperty('current_l1', { title: 'Current L1', type: 'number', unit: 'A', form: modbus(3000) }),
      aidProperty('current_l2', { title: 'Current L2', type: 'number', unit: 'A', form: modbus(3002) }),
      aidProperty('current_l3', { title: 'Current L3', type: 'number', unit: 'A', form: modbus(3004) }),
      aidProperty('frequency', { title: 'Frequency', type: 'number', unit: 'Hz', form: modbus(3110) }),
    ]),
    aidInterface('InterfaceOPCUA', 'http://opcfoundation.org/UA/WoT-Binding/', 'PM-200 OPC UA', [
      property('base', `${td}baseURI`, 'opc.tcp://pm-200.local:4840'),
      property('contentType', `${hypermedia}forContentType`, 'application/octet-stream'),
    ], [nosec], 'nosec_sc', [
      aidProperty('temperature', { title: 'Device temperature', type: 'number', unit: 'Cel', observable: true, form: opcua('ns=2;s=Device.Temperature', '/Objects/Device/Temperature') }),
    ]),
  ],
}

// ---------------------------------------------------------------------------
// Operational data: where the mappings write
// ---------------------------------------------------------------------------

const operationalSubmodel = {
  modelType: 'Submodel',
  id: ids.operational,
  idShort: 'OperationalData',
  kind: 'Instance',
  description: en('Live values of the power meter, written by a Data Mapping Processor from the mappings.'),
  semanticId: global('urn:studio:test:semantic:operational-data'),
  submodelElements: [
    collection('Power', undefined, [property('Total', undefined, 1830.5, 'xs:double')]),
    collection('Energy', undefined, [property('Total', undefined, 15_422.8, 'xs:double')]),
    collection('Voltage', undefined, [property('Average', undefined, 230.4, 'xs:double'), property('Imbalance', undefined, 0.7, 'xs:double')]),
    collection('Current', undefined, [property('L1', undefined, 2.71, 'xs:double'), property('L2', undefined, 2.64, 'xs:double'), property('L3', undefined, 2.69, 'xs:double')]),
    property('Frequency', undefined, 50.01, 'xs:double'),
    property('Temperature', undefined, 41.2, 'xs:double'),
    property('Overheated', undefined, false, 'xs:boolean'),
  ],
}

const target = (...path) => reference(ids.operational, ...path.map((idShort, index) => [index === path.length - 1 ? 'Property' : 'SubmodelElementCollection', idShort]))
const source = (itf, idShort) => reference(ids.aid, ['SubmodelElementCollection', itf], ['SubmodelElementCollection', 'InteractionMetadata'], ['SubmodelElementCollection', 'properties'], ['SubmodelElementCollection', idShort])

// ---------------------------------------------------------------------------
// Asset Interfaces Mapping Configuration 2.0
// ---------------------------------------------------------------------------

const v2 = `${aimc}/2/0/MappingConfiguration`

function mapping ({ polling, lua, sources, sinks }) {
  return collection(undefined, v2, [
    ...(polling === undefined ? [] : [property('DefaultPollingInterval', `${v2}/DefaultPollingInterval`, polling, 'xs:double')]),
    ...(lua === undefined ? [] : [{ modelType: 'Blob', idShort: 'Transformation', semanticId: global(`${v2}/Transformation`), contentType: 'text/plain', value: Buffer.from(lua).toString('base64') }]),
    list('Sources', `${v2}/Sources`, `${v2}/Source`, 'SubmodelElementCollection', sources.map(([id, ref, interval]) => collection(undefined, `${v2}/Source`, [
      { modelType: 'ReferenceElement', idShort: 'Source', semanticId: global(`${v2}/Source/Source`), value: ref },
      ...(interval === undefined ? [] : [property('PollingInterval', `${v2}/Source/PollingInterval`, interval, 'xs:double')]),
      property('SourceId', `${v2}/Source/SourceId`, id),
    ]))),
    list('Sinks', `${v2}/Sinks`, `${v2}/Sink`, 'SubmodelElementCollection', sinks.map(([id, ref]) => collection(undefined, `${v2}/Sink`, [
      { modelType: 'ReferenceElement', idShort: 'Sink', semanticId: global(`${v2}/Sink/Sink`), value: ref },
      property('SinkId', `${v2}/Sink/SinkId`, id),
    ]))),
  ])
}

const voltageLua = `-- Average phase voltage and voltage imbalance: the largest deviation
-- from the average, in percent of it.
function aimc_main(sources)
  local l1, l2, l3 = sources["voltage_l1"], sources["voltage_l2"], sources["voltage_l3"]
  local average = (l1 + l2 + l3) / 3
  local deviation = math.max(math.abs(l1 - average), math.abs(l2 - average), math.abs(l3 - average))
  return {
    voltage_average = average,
    voltage_imbalance = deviation / average * 100
  }
end
`

const temperatureLua = `-- The device temperature, and whether it is above 70 °C.
function aimc_main(sources)
  local temperature = sources["temperature"]
  return {
    temperature = temperature,
    overheated = temperature > 70
  }
end
`

const aimcSubmodel = {
  modelType: 'Submodel',
  id: ids.aimc,
  idShort: 'AssetInterfacesMappingConfiguration',
  kind: 'Instance',
  semanticId: global(`${aimc}/2/0/Submodel`),
  submodelElements: [
    list('MappingConfigurations', `${aimc}/1/0/MappingConfigurations`, v2, 'SubmodelElementCollection', [
      mapping({
        sources: [['power_total', source('InterfaceMQTT', 'power_total')], ['energy_total', source('InterfaceMQTT', 'energy_total')]],
        sinks: [['power_total', target('Power', 'Total')], ['energy_total', target('Energy', 'Total')]],
      }),
      mapping({
        polling: 2,
        lua: voltageLua,
        sources: ['l1', 'l2', 'l3'].map(phase => [`voltage_${phase}`, source('InterfaceHTTP', `voltage_${phase}`)]),
        sinks: [['voltage_average', target('Voltage', 'Average')], ['voltage_imbalance', target('Voltage', 'Imbalance')]],
      }),
      // The frequency has no polling interval and there is no default: the app reports it.
      mapping({
        sources: [
          ...['l1', 'l2', 'l3'].map(phase => [`current_${phase}`, source('InterfaceMODBUS', `current_${phase}`), 0.5]),
          ['frequency', source('InterfaceMODBUS', 'frequency')],
        ],
        sinks: [
          ...['L1', 'L2', 'L3'].map(phase => [`current_${phase.toLowerCase()}`, target('Current', phase)]),
          ['frequency', target('Frequency')],
        ],
      }),
      mapping({
        lua: temperatureLua,
        sources: [['temperature', source('InterfaceOPCUA', 'temperature')]],
        sinks: [['temperature', target('Temperature')], ['overheated', target('Overheated')]],
      }),
    ]),
  ],
}

// ---------------------------------------------------------------------------
// The MQTT mapping as AIMC 1.0
// ---------------------------------------------------------------------------

const v1 = `${aimc}/1/0`

const aimc1Submodel = {
  modelType: 'Submodel',
  id: ids.aimc1,
  idShort: 'AssetInterfacesMappingConfigurationV1',
  kind: 'Instance',
  description: en('The MQTT mapping in version 1.0 of the template, to show its conversion.'),
  semanticId: global(`${v1}/Submodel`),
  submodelElements: [
    list('MappingConfigurations', `${v1}/MappingConfigurations`, `${v1}/MappingConfiguration`, 'SubmodelElementCollection', [
      collection(undefined, `${v1}/MappingConfiguration`, [
        { modelType: 'ReferenceElement', idShort: 'InterfaceReference', semanticId: global(`${v1}/InterfaceReference`), value: reference(ids.aid, ['SubmodelElementCollection', 'InterfaceMQTT']) },
        list('MappingSourceSinkRelations', `${v1}/MappingSourceSinkRelations`, `${v1}/MappingSourceSinkRelation`, 'RelationshipElement', [
          { modelType: 'RelationshipElement', semanticId: global(`${v1}/MappingSourceSinkRelation`), first: source('InterfaceMQTT', 'power_total'), second: target('Power', 'Total') },
          { modelType: 'RelationshipElement', semanticId: global(`${v1}/MappingSourceSinkRelation`), first: source('InterfaceMQTT', 'energy_total'), second: target('Energy', 'Total') },
        ]),
      ]),
    ]),
  ],
}

// ---------------------------------------------------------------------------
// The environment
// ---------------------------------------------------------------------------

const submodels = [aidSubmodel, aimcSubmodel, aimc1Submodel, operationalSubmodel]

const environment = {
  assetAdministrationShells: [{
    modelType: 'AssetAdministrationShell',
    id: ids.shell,
    idShort: 'AssetInterfacesDemo',
    displayName: en('Power meter PM-200 (asset interfaces demo)'),
    description: en('A power meter that is reached over HTTP, MQTT, Modbus TCP and OPC UA, with mappings of its data to operational data, for the Asset Interfaces app.'),
    assetInformation: { assetKind: 'Instance', globalAssetId: ids.asset },
    submodels: submodels.map(item => ({ type: 'ModelReference', keys: [{ type: 'Submodel', value: item.id }] })),
  }],
  submodels,
}

const parsed = jsonization.environmentFromJsonable(environment)
if (parsed.error !== null) {
  throw new Error(`deserialization failed at ${parsed.error.path}: ${parsed.error.message}`)
}
const errors = [...verification.verify(parsed.mustValue())]
if (errors.length > 0) {
  throw new Error(errors.map(error => `${error.path}: ${error.message}`).join('\n'))
}
writeFileSync(join(fixturesDir, 'open', 'studio-asset-interfaces.json'), `${JSON.stringify(jsonization.toJsonable(parsed.mustValue()), null, 2)}\n`)
console.log('wrote open/studio-asset-interfaces.json')
