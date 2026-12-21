// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

/* eslint-disable unicorn/prefer-https -- the semantic IDs of the W3C and OPC UA binding vocabularies use http by specification; they are names, not network URLs, and the rule's autofix would break them. */
// The protocol bindings of AID 1.2 (IDTA 02017): how each interface is
// recognised, and the terms its forms and endpoint add to the generic WoT
// ones (href, contentType, subprotocol, security). The terms and their
// semantic IDs are those of the 1.2.1 template; a unit test checks them
// against it.

export type BindingId = 'http' | 'mqtt' | 'modbus' | 'opcua' | 'bacnet' | 'iolink' | 'snmp' | 'can' | 's7' | 'mtconnect' | 'ethernetip'

export interface Term {
  idShort: string
  semanticId: string
  /** The XSD type of a Property; `collection` for nested terms such as HTTP headers. */
  valueType: string
  /** Suggested values (the binding's vocabulary), if it has a fixed set. */
  values?: string[]
}

/**
 * How a Data Mapping Processor gets the binding's values: `poll` needs a
 * polling interval in AIMC, `push` delivers updates (MQTT), `either` depends
 * on the property (OPC UA subscribes to observable nodes).
 */
export type Delivery = 'poll' | 'push' | 'either'

export interface Binding {
  id: BindingId
  /** The protocol's name, not translated. */
  label: string
  /** The Material Design icon in the views. */
  icon: string
  /** The interface's supplemental semantic IDs that name the binding. */
  semanticIds: string[]
  /** The prefix of the binding's terms in idShorts (`htv_`). */
  prefix: string
  formTerms: Term[]
  /** Terms of the binding in `EndpointMetadata`, besides base, contentType and protocolVersion. */
  endpointTerms: Term[]
  delivery: Delivery
  /** URL schemes of `base` that indicate the binding. */
  schemes: string[]
}

const wot = 'https://www.w3.org/2019/wot'
const aid = 'https://admin-shell.io/idta/AssetInterfacesDescription'

function terms (namespace: string, prefix: string, list: Array<[string, string, string, string[]?]>): Term[] {
  return list.map(([name, fragment, valueType, values]) => ({
    idShort: `${prefix}${name}`,
    semanticId: `${namespace}${fragment}`,
    valueType,
    ...(values ? { values } : {}),
  }))
}

export const sparkplugContentType = 'application/vnd.sparkplug.b'

export function isSparkplug (contentType?: string | null): boolean {
  return contentType?.split(';', 1)[0]?.trim().toLowerCase() === sparkplugContentType
}

export const templateBindings: Binding[] = [
  {
    id: 'http',
    label: 'HTTP',
    icon: 'mdi-web',
    semanticIds: ['http://www.w3.org/2011/http'],
    prefix: 'htv_',
    formTerms: terms('https://www.w3.org/2011/http#', 'htv_', [
      ['methodName', 'methodName', 'xs:string', ['GET', 'PUT', 'POST', 'PATCH', 'DELETE']],
      ['headers', 'headers', 'collection'],
    ]),
    endpointTerms: [],
    delivery: 'poll',
    schemes: ['http', 'https'],
  },
  {
    id: 'mqtt',
    label: 'MQTT',
    icon: 'mdi-access-point-network',
    semanticIds: ['http://www.w3.org/2011/mqtt'],
    prefix: 'mqv_',
    formTerms: terms(`${wot}/mqtt#`, 'mqv_', [
      ['retain', 'hasRetainFlag', 'xs:boolean'],
      ['controlPacket', 'ControlPacket', 'xs:string', ['publish', 'subscribe', 'unsubscribe']],
      ['qos', 'hasQoSFlag', 'xs:string', ['0', '1', '2']],
    ]),
    endpointTerms: [],
    delivery: 'push',
    schemes: ['mqtt', 'tcp', 'mqtts', 'ws', 'wss'],
  },
  {
    id: 'modbus',
    label: 'Modbus',
    icon: 'mdi-memory',
    semanticIds: ['http://www.w3.org/2011/modbus'],
    prefix: 'modv_',
    formTerms: terms(`${wot}/modbus#`, 'modv_', [
      ['function', 'hasFunction', 'xs:string', ['readCoil', 'readDiscreteInput', 'readHoldingRegisters', 'readInputRegisters', 'writeSingleCoil', 'writeSingleHoldingRegister', 'writeMultipleCoils', 'writeMultipleHoldingRegisters']],
      ['entity', 'hasEntity', 'xs:string', ['Coil', 'DiscreteInput', 'InputRegister', 'HoldingRegister']],
      ['zeroBasedAddressing', 'hasZeroBasedAddressingFlag', 'xs:boolean'],
      ['pollingTime', 'hasPollingTime', 'xs:integer'],
      ['timeout', 'hasTimeout', 'xs:integer'],
      ['type', 'hasPayloadDataType', 'xs:string'],
      ['mostSignificantByte', 'hasMostSignificantByte', 'xs:boolean'],
      ['mostSignificantWord', 'hasMostSignificantWord', 'xs:boolean'],
    ]),
    endpointTerms: terms(`${wot}/modbus#`, 'modv_', [
      ['mostSignificantByte', 'hasMostSignificantByte', 'xs:boolean'],
      ['mostSignificantWord', 'hasMostSignificantWord', 'xs:boolean'],
    ]),
    delivery: 'poll',
    schemes: ['modbus+tcp', 'modbus+rtu', 'modbus'],
  },
  {
    id: 'opcua',
    label: 'OPC UA',
    icon: 'mdi-lan',
    semanticIds: ['http://opcfoundation.org/UA/WoT-Binding/'],
    prefix: 'uav_',
    formTerms: terms('http://opcfoundation.org/UA/WoT-Binding/', 'uav_', [
      ['browsePath', 'browsePath', 'xs:string'],
    ]),
    endpointTerms: [],
    delivery: 'either',
    schemes: ['opc.tcp', 'opc.https', 'opc.wss'],
  },
  {
    id: 'bacnet',
    label: 'BACnet',
    icon: 'mdi-home-thermometer-outline',
    semanticIds: ['http://www.w3.org/2022/bacnet'],
    prefix: 'bacv_',
    formTerms: terms('http://www.w3.org/2022/bacnet#', 'bacv_', [
      ['useService', 'usesService', 'xs:string', ['ReadProperty', 'WriteProperty', 'SubscribeCOV']],
      ['hasDataType', 'hasDataType', 'collection'],
    ]),
    endpointTerms: [],
    delivery: 'either',
    schemes: ['bacnet'],
  },
  {
    id: 'iolink',
    label: 'IO-Link',
    icon: 'mdi-connection',
    semanticIds: [`${aid}/1/1/IO-Link`],
    prefix: 'iolv_',
    formTerms: terms(`${aid}/1/1/IO-Link/`, 'iolv_', [
      ['method', 'hasMethod', 'xs:string', ['GET', 'POST']],
      ['accessRights', 'hasAccessRights', 'xs:string', ['R', 'W', 'RW']],
      ['type', 'hasPayloadDataType', 'xs:string', ['BooleanT', 'UIntegerT', 'IntegerT', 'Float32T', 'StringT', 'complex']],
      ['byteOffset', 'byteOffset', 'xs:nonNegativeInteger'],
      ['byteLength', 'byteLength', 'xs:nonNegativeInteger'],
      ['bitOffset', 'bitOffset', 'xs:nonNegativeInteger'],
      ['bitLength', 'bitLength', 'xs:nonNegativeInteger'],
      ['referenceToCondition', 'referenceToCondition', 'reference'],
      ['enumeratedValues', 'hasEnumeratedValues', 'collection'],
      ['payloadMapping', 'hasPayloadMapping', 'collection'],
    ]),
    endpointTerms: [],
    delivery: 'poll',
    schemes: ['iolink.profinet', 'iolink.http', 'iolink.https'],
  },
  {
    id: 'snmp',
    label: 'SNMP',
    icon: 'mdi-router-network',
    semanticIds: [`${aid}/1/2/SNMP`],
    prefix: 'snmpv_',
    formTerms: [],
    endpointTerms: [],
    delivery: 'poll',
    schemes: ['snmp'],
  },
  {
    id: 'can',
    label: 'CAN',
    icon: 'mdi-car-connected',
    semanticIds: [`${aid}/1/2/CAN`],
    prefix: 'canv_',
    formTerms: terms(`${aid}/1/2/CAN/`, 'canv_', [
      ['offset', 'offset', 'xs:nonNegativeInteger'],
      ['length', 'length', 'xs:nonNegativeInteger'],
      ['valueOffset', 'value-offset', 'xs:double'],
      ['enumeratedValues', 'hasEnumeratedValues', 'collection'],
      ['payloadMapping', 'hasPayloadMapping', 'collection'],
    ]),
    endpointTerms: [],
    delivery: 'push',
    schemes: ['can'],
  },
]

// BaSyx extensions outside the IDTA 02017 template.
const enip = 'https://eclipse.dev/basyx/datalink/ethernetip'
export const enipTypes = ['BOOL', 'SINT', 'INT', 'DINT', 'LINT', 'USINT', 'UINT', 'UDINT', 'ULINT', 'REAL', 'LREAL']
const mtconnect = 'https://eclipse.dev/basyx/datalink/mtconnect'
const s7 = 'https://eclipse.dev/basyx/datalink/s7'
export const s7Sizes: Record<string, number> = {
  BOOL: 1, BYTE: 1, USINT: 1, SINT: 1, WORD: 2, UINT: 2, INT: 2, DWORD: 4, UDINT: 4, DINT: 4, REAL: 4, LREAL: 8,
}
export const bindings: Binding[] = [...templateBindings, {
  id: 's7',
  label: 'Siemens S7',
  icon: 'mdi-chip',
  semanticIds: [s7],
  prefix: 's7_',
  endpointTerms: terms(`${s7}#`, 's7_', [
    ['rack', 'rack', 'xs:integer'],
    ['slot', 'slot', 'xs:integer'],
  ]),
  formTerms: terms(`${s7}#`, 's7_', [
    ['area', 'area', 'xs:string', ['DB', 'I', 'Q', 'M']],
    ['db', 'db', 'xs:integer'],
    ['offset', 'offset', 'xs:integer'],
    ['type', 'type', 'xs:string', [...Object.keys(s7Sizes), 'STRING']],
    ['bit', 'bit', 'xs:integer'],
    ['length', 'length', 'xs:integer'],
  ]),
  delivery: 'poll',
  schemes: ['s7'],
}, {
  id: 'ethernetip',
  label: 'EtherNet/IP',
  icon: 'mdi-ethernet',
  semanticIds: [enip],
  prefix: 'enip_',
  endpointTerms: terms(`${enip}#`, 'enip_', [
    ['slot', 'slot', 'xs:integer'],
  ]),
  formTerms: terms(`${enip}#`, 'enip_', [
    ['type', 'type', 'xs:string', enipTypes],
    ['tag', 'tag', 'xs:string'],
    ['class', 'class', 'xs:integer'],
    ['instance', 'instance', 'xs:integer'],
    ['attribute', 'attribute', 'xs:integer'],
  ]),
  delivery: 'poll',
  schemes: ['enip'],
}, {
  id: 'mtconnect',
  label: 'MTConnect',
  icon: 'mdi-factory',
  semanticIds: [mtconnect],
  prefix: 'mtconnect_',
  endpointTerms: [],
  formTerms: terms(`${mtconnect}#`, 'mtconnect_', [
    ['dataItemId', 'dataItemId', 'xs:string'],
  ]),
  delivery: 'poll',
  schemes: ['http', 'https'],
}]

/** These bindings share the generic WoT template but define their own address terms. */
export function isExtension (id: BindingId | undefined): boolean {
  return id !== undefined && ['s7', 'mtconnect', 'ethernetip'].includes(id)
}

/** The binding with this ID. */
export function bindingOf (id: BindingId): Binding {
  return bindings.find(binding => binding.id === id)!
}

/** The generic WoT terms of every form. */
export const genericFormTerms = ['href', 'contentType', 'subprotocol', 'security'] as const

/** The interface's own semantic ID in every AID version. */
export const interfaceSemanticId = `${aid}/1/0/Interface`
export const propertyDefinitionId = `${aid}/1/0/PropertyDefinition`

/** The WoT Thing Description's ID, every interface's second supplemental semantic ID. */
export const thingDescriptionId = `${wot}/td`
