// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AidForm, AidInterface, AidProperty } from './aid'
import type { AimcModel, MappingConfiguration } from './aimc'
import type { Reference } from './references'
import type { Resolved } from './resolve'
import type { JsonObject } from '@basyx/studio-sdk'
import { resolveHref, termValue } from './aid'
import { bindingOf, isSparkplug } from './bindings'
import { flowToJs } from './flow-js'
import { readFlow } from './flow-lua'
import { payloadTypeOf } from './imports'
import { codeHash, commentText } from './lua-blocks'
import { formatNodeId, nodeIdOfHref } from './opcua'
import { writesToDevices } from './validate'

// An AIMC as a Node-RED flow (ADR 0056): a tab per mapping configuration,
// each source read with its protocol's nodes and named by its SourceId, the
// values joined and transformed in a function node, and each sink written
// with the Submodel Repository API (`PATCH …/$value`). Block
// transformations run as the JavaScript of their blocks; hand-written Lua,
// and block transformations with a Lua function block, are kept as a
// comment and their node fails until it is replaced. The repository's URL and token are the Node-RED process's environment
// variables (`AAS_REPOSITORY_URL`, `AAS_TOKEN`), never values from Studio.
// Modbus and OPC UA need contrib nodes, which the export names. A starting
// point: contrib nodes change their options between versions.

export type NodeRedNoteCode = 'luaKept' | 'luaBlock' | 'bindingUnsupported' | 'sourceUnresolved' | 'sinkUnresolved' | 'pollingAssumed' | 'unpaired' | 'deviceSinks'

export interface NodeRedNote {
  code: NodeRedNoteCode
  /** The mapping's number, from 1. */
  mapping: number
  params: Record<string, string | number>
}

export interface NodeRedExport {
  /** The flow, as Node-RED imports it. */
  flow: JsonObject[]
  /** The node packages the flow needs besides Node-RED's own. */
  requirements: string[]
  notes: NodeRedNote[]
}

/** Seconds between reads of a source that has no polling interval. */
export const assumedPollingSeconds = 10

const contrib = { modbus: 'node-red-contrib-modbus', opcua: 'node-red-contrib-opcua' } as const

/** The identifier as the AAS API puts it into a path: base64url of its UTF-8, without padding. */
export function encodeIdentifier (id: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(id)) {
    binary += String.fromCodePoint(byte)
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** The element's `$value` path below the repository's URL. */
export function valuePath (submodelId: string, idShortPath: string): string {
  return `/submodels/${encodeIdentifier(submodelId)}/submodel-elements/${encodeURIComponent(idShortPath)}/$value`
}

/** A Markdown code fence longer than any run of backticks in the text, so the text cannot close it. */
function fence (text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(match => match[0].length))
  return '`'.repeat(Math.max(3, longest + 1))
}

/** Node IDs that stay the same when the same AIMC is exported again. */
function idFor (key: string): string {
  return `${codeHash(key)}${codeHash(`node-red:${key}`)}`
}

/** A function node's code that finds the repository from the environment. */
const repositoryCode = [
  'const base = env.get("AAS_REPOSITORY_URL");',
  'if (!base) {',
  '  node.error("Set the environment variable AAS_REPOSITORY_URL to the Submodel Repository\'s URL.", msg);',
  '  return null;',
  '}',
  'msg.headers = { "Content-Type": "application/json" };',
  'const token = env.get("AAS_TOKEN");',
  'if (token) msg.headers.Authorization = "Bearer " + token;',
]

/** JavaScript that turns `msg.payload` into the JSON the sink's value type takes. */
function valueOnlyCode (valueType: string | undefined): string {
  const type = (valueType ?? '').replace(/^xs:/, '')
  if (type === 'boolean') {
    return 'msg.payload = JSON.stringify(msg.payload === true || msg.payload === "true" || msg.payload === 1);'
  }
  if (/^(?:decimal|double|float|integer|int|long|short|byte|unsigned\w+|positiveInteger|negativeInteger|nonNegativeInteger|nonPositiveInteger)$/.test(type)) {
    return 'msg.payload = JSON.stringify(Number(msg.payload));'
  }
  return 'msg.payload = JSON.stringify(typeof msg.payload === "string" ? msg.payload : JSON.stringify(msg.payload));'
}

/** JavaScript that decodes Modbus registers into the AID's payload type. */
function modbusDecodeCode (form: AidForm | undefined, item: AidInterface): string[] {
  // `xsd:float32` and `uint16` read as `float` and `unsignedShort`, as the register list import writes them.
  const type = payloadTypeOf((form ? termValue(form.terms, 'modv_type') : undefined) ?? '').type
  const word = termValue(form?.terms ?? [], 'modv_mostSignificantWord') ?? termValue(item.endpointTerms, 'modv_mostSignificantWord')
  const lines = [
    'const registers = Array.isArray(msg.payload) ? msg.payload : [msg.payload];',
  ]
  const multiRegister = ['float', 'double', 'int', 'unsignedInt', 'integer', 'long', 'unsignedLong']
  if (multiRegister.includes(type)) {
    lines.push(
      `const words = ${word === 'false' ? 'registers.slice().reverse()' : 'registers'};`,
      'const buffer = Buffer.alloc(words.length * 2);',
      'words.forEach((word, index) => buffer.writeUInt16BE(word & 0xFFFF, index * 2));',
    )
    switch (type) {
      case 'float': {
        lines.push('let value = buffer.readFloatBE(0);')

        break
      }
      case 'double': {
        lines.push('let value = buffer.readDoubleBE(0);')

        break
      }
      case 'unsignedInt': {
        lines.push('let value = buffer.readUInt32BE(0);')

        break
      }
      case 'unsignedLong': {
        lines.push('let value = Number(buffer.readBigUInt64BE(0));')

        break
      }
      default: {
        // long: four registers; int and integer: two; a single register: 16 bits.
        lines.push('let value = words.length >= 4 ? Number(buffer.readBigInt64BE(0)) : words.length >= 2 ? buffer.readInt32BE(0) : buffer.readInt16BE(0);')
      }
    }
  } else {
    switch (type) {
      case 'boolean': {
        lines.push('let value = Boolean(registers[0]);')

        break
      }
      case 'short': {
        lines.push('let value = registers[0] > 0x7FFF ? registers[0] - 0x10000 : registers[0];')

        break
      }
      case 'byte': {
        lines.push('let value = (registers[0] & 0xFF) > 0x7F ? (registers[0] & 0xFF) - 0x100 : registers[0] & 0xFF;')

        break
      }
      default: {
        lines.push('let value = registers[0];')
      }
    }
  }
  return lines
}

interface Placed {
  /** The node whose output is the source's value, with its SourceId as the topic. */
  last: JsonObject
}

class FlowBuilder {
  readonly nodes: JsonObject[] = []
  readonly requirements = new Set<string>()
  readonly notes: NodeRedNote[] = []
  readonly configs = new Map<string, JsonObject>()

  add (node: JsonObject): JsonObject {
    this.nodes.push(node)
    return node
  }

  /** A config node (an MQTT broker, a Modbus client), shared by the tabs that use the same one. */
  config (key: string, create: (id: string) => JsonObject): string {
    let found = this.configs.get(key)
    if (!found) {
      found = create(idFor(`config:${key}`))
      this.configs.set(key, found)
      this.nodes.push(found)
    }
    return String(found.id)
  }
}

function wire (from: JsonObject, to: JsonObject, output = 0) {
  const wires = from.wires as string[][]
  while (wires.length <= output) {
    wires.push([])
  }
  wires[output]!.push(String(to.id))
}

interface SourceContext {
  builder: FlowBuilder
  tab: string
  key: string
  mapping: number
  sourceId: string
  pollingSeconds: number | undefined
  y: number
}

function inject (context: SourceContext, seconds: number): JsonObject {
  return context.builder.add({
    id: idFor(`${context.key}:inject`),
    type: 'inject',
    z: context.tab,
    name: `every ${seconds} s`,
    props: [{ p: 'payload' }],
    repeat: String(seconds),
    crontab: '',
    once: true,
    onceDelay: '1',
    topic: '',
    payload: '',
    payloadType: 'date',
    x: 140,
    y: context.y,
    wires: [[]],
  })
}

function pollingOf (context: SourceContext): number {
  if (context.pollingSeconds !== undefined && context.pollingSeconds > 0) {
    return context.pollingSeconds
  }
  context.builder.notes.push({ code: 'pollingAssumed', mapping: context.mapping, params: { id: context.sourceId, seconds: assumedPollingSeconds } })
  return assumedPollingSeconds
}

function functionNode (context: { builder: FlowBuilder, tab: string }, key: string, name: string, code: string[], x: number, y: number, outputs = 1): JsonObject {
  return context.builder.add({
    id: idFor(key),
    type: 'function',
    z: context.tab,
    name,
    func: code.join('\n'),
    outputs,
    timeout: 0,
    noerr: 0,
    initialize: '',
    finalize: '',
    libs: [],
    x,
    y,
    wires: Array.from({ length: outputs }, () => []),
  })
}

function httpRequest (context: { builder: FlowBuilder, tab: string }, key: string, name: string, method: string, url: string, x: number, y: number): JsonObject {
  return context.builder.add({
    id: idFor(key),
    type: 'http request',
    z: context.tab,
    name,
    method,
    ret: 'obj',
    paytoqs: 'ignore',
    url,
    tls: '',
    persist: false,
    proxy: '',
    insecureHTTPParser: false,
    authType: '',
    senderr: false,
    headers: [],
    x,
    y,
    wires: [[]],
  })
}

/** What every protocol's reader shares: the node that gives the value with the SourceId as its topic. */
interface Reader {
  context: SourceContext
  extract: (code: string[]) => JsonObject
  fromPayload: (property: AidProperty) => string[]
}

function reader (context: SourceContext): Reader {
  return {
    context,
    extract: code => functionNode(context, `${context.key}:value`, context.sourceId, [...code, `msg.topic = ${JSON.stringify(context.sourceId)};`, 'msg.payload = value;', 'return msg;'], 660, context.y),
    fromPayload: property => {
      const field = property.key ?? property.idShort
      return [
        `// The value, or its field ${JSON.stringify(field)} where the payload is an object.`,
        'const payload = msg.payload;',
        `let value = payload !== null && typeof payload === "object" && ${JSON.stringify(field)} in payload ? payload[${JSON.stringify(field)}] : payload;`,
      ]
    },
  }
}

/** An element of a submodel: its value read from the repository. */
function readElement ({ context, extract }: Reader, resolved: Resolved): Placed {
  const { builder, key, y } = context
  const name = context.sourceId
  const location = resolved.location
  if (!location) {
    builder.notes.push({ code: 'sourceUnresolved', mapping: context.mapping, params: { id: context.sourceId } })
    const placeholder = functionNode(context, `${key}:missing`, `${name}: not found`, [`node.warn(${JSON.stringify(`The source ${context.sourceId} could not be resolved when the flow was exported.`)});`, 'return null;'], 660, y)
    return { last: placeholder }
  }
  // An element of a submodel: read its value from the repository.
  const start = inject(context, pollingOf(context))
  const prepare = functionNode(context, `${key}:prepare`, `read ${location.idShortPath}`, [...repositoryCode, 'msg.method = "GET";', String.raw`msg.url = base.replace(/\/$/, "") + ${JSON.stringify(valuePath(location.submodelId, location.idShortPath))};`, 'return msg;'], 300, y)
  const request = httpRequest(context, `${key}:request`, '', 'use', '', 480, y)
  const value = extract(['let value = msg.payload;'])
  wire(start, prepare)
  wire(prepare, request)
  wire(request, value)
  return { last: value }
}

type AidSource = NonNullable<Resolved['aid']>

function readHttp ({ context, extract, fromPayload }: Reader, { item, property }: AidSource): Placed {
  const { key, y } = context
  const form = property.form
  const address = resolveHref(item.base, form?.href)
  const start = inject(context, pollingOf(context))
  const method = (form ? termValue(form.terms, 'htv_methodName') : undefined) ?? 'GET'
  const request = httpRequest(context, `${key}:request`, '', method, address ?? '', 400, y)
  const value = extract(fromPayload(property))
  wire(start, request)
  wire(request, value)
  return { last: value }
}

function readMqtt ({ context, extract, fromPayload }: Reader, { item, property }: AidSource): Placed {
  const { builder, tab, key, y } = context
  const form = property.form
  let broker = { host: '', port: '1883', tls: false }
  try {
    const url = new URL(item.base ?? '')
    broker = { host: url.hostname, port: url.port || (url.protocol === 'mqtts:' ? '8883' : '1883'), tls: url.protocol === 'mqtts:' }
  } catch {
    // Without a usable base the broker stays empty for the user to fill in.
  }
  const brokerId = builder.config(`mqtt:${broker.host}:${broker.port}`, id => ({
    id,
    type: 'mqtt-broker',
    name: `${broker.host}:${broker.port}`,
    broker: broker.host,
    port: broker.port,
    clientid: '',
    autoConnect: true,
    usetls: broker.tls,
    protocolVersion: '4',
    keepalive: '60',
    cleansession: true,
    autoUnsubscribe: true,
    birthTopic: '',
    closeTopic: '',
    willTopic: '',
  }))
  const subscribe = builder.add({
    id: idFor(`${key}:mqtt`),
    type: 'mqtt in',
    z: tab,
    name: '',
    topic: form?.href?.replace(/^\//, '') ?? '',
    qos: (form ? termValue(form.terms, 'mqv_qos') : undefined) ?? '0',
    datatype: 'auto-detect',
    broker: brokerId,
    nl: false,
    rap: true,
    rh: 0,
    inputs: 0,
    x: 300,
    y,
    wires: [[]],
  })
  const value = extract(fromPayload(property))
  wire(subscribe, value)
  return { last: value }
}

function readModbus ({ context, extract }: Reader, { item, property }: AidSource): Placed {
  const { builder, tab, key, y } = context
  const form = property.form
  const address = resolveHref(item.base, form?.href)
  builder.requirements.add(contrib.modbus)
  let target = { host: '', port: '502', unit: '1', address: '0', quantity: '1' }
  try {
    const url = new URL(address ?? '')
    const segments = url.pathname.split('/').filter(Boolean)
    target = {
      host: url.hostname,
      port: url.port || '502',
      unit: segments.length >= 2 ? segments.at(-2)! : '1',
      address: segments.at(-1) ?? '0',
      quantity: url.searchParams.get('quantity') ?? '1',
    }
  } catch {
    // Left for the user to fill in.
  }
  const clientId = builder.config(`modbus:${target.host}:${target.port}:${target.unit}`, id => ({
    id,
    type: 'modbus-client',
    name: `${target.host}:${target.port}`,
    clienttype: 'tcp',
    bufferCommands: true,
    stateLogEnabled: false,
    queueLogEnabled: false,
    failureLogEnabled: true,
    tcpHost: target.host,
    tcpPort: target.port,
    tcpType: 'DEFAULT',
    unit_id: target.unit,
    commandDelay: '1',
    clientTimeout: '1000',
    reconnectOnTimeout: true,
    reconnectTimeout: '2000',
    parallelUnitIdsAllowed: true,
  }))
  const fn = form ? termValue(form.terms, 'modv_function') : undefined
  const entity = (form ? termValue(form.terms, 'modv_entity') : undefined)
    ?? { readCoil: 'Coil', readDiscreteInput: 'Input', readInputRegisters: 'InputRegister' }[fn ?? '']
    ?? 'HoldingRegister'
  const read = builder.add({
    id: idFor(`${key}:modbus`),
    type: 'modbus-read',
    z: tab,
    name: '',
    topic: '',
    showStatusActivities: false,
    logIOActivities: false,
    showErrors: true,
    showWarnings: true,
    unitid: target.unit,
    dataType: entity === 'DiscreteInput' ? 'Input' : entity,
    adr: target.address,
    quantity: target.quantity,
    rate: String(pollingOf(context)),
    rateUnit: 's',
    delayOnStart: false,
    startDelayTime: '',
    server: clientId,
    useIOFile: false,
    ioFile: '',
    useIOForPayload: false,
    emptyMsgOnFail: false,
    x: 300,
    y,
    wires: [[], []],
  })
  const value = extract(modbusDecodeCode(form, item))
  wire(read, value)
  return { last: value }
}

function readOpcua ({ context, extract }: Reader, { item, property }: AidSource): Placed {
  const { builder, tab, key, y } = context
  const form = property.form
  builder.requirements.add(contrib.opcua)
  const endpointId = builder.config(`opcua:${item.base ?? ''}`, id => ({
    id,
    type: 'OpcUa-Endpoint',
    endpoint: item.base ?? '',
    secpol: 'None',
    secmode: 'None',
    none: true,
    login: false,
    usercert: false,
    usercertificate: '',
    userprivatekey: '',
  }))
  const node = nodeIdOfHref(form?.href)
  const start = inject(context, pollingOf(context))
  const itemNode = builder.add({
    id: idFor(`${key}:opcua-item`),
    type: 'OpcUa-Item',
    z: tab,
    item: node ? formatNodeId(node) : '',
    datatype: '',
    value: '',
    name: '',
    x: 300,
    y,
    wires: [[]],
  })
  const client = builder.add({
    id: idFor(`${key}:opcua-client`),
    type: 'OpcUa-Client',
    z: tab,
    endpoint: endpointId,
    action: 'read',
    deadbandtype: 'a',
    deadbandvalue: 1,
    time: 10,
    timeUnit: 's',
    certificate: 'n',
    localfile: '',
    localkeyfile: '',
    securitymode: 'None',
    securitypolicy: 'None',
    useTransport: false,
    maxChunkCount: 1,
    maxMessageSize: 8192,
    receiveBufferSize: 8192,
    sendBufferSize: 8192,
    name: '',
    x: 480,
    y,
    wires: [[]],
  })
  const value = extract(['let value = msg.payload && typeof msg.payload === "object" && "value" in msg.payload ? msg.payload.value : msg.payload;'])
  wire(start, itemNode)
  wire(itemNode, client)
  wire(client, value)
  return { last: value }
}

/** The nodes that read one source and end in a node whose output is the value named by its SourceId. */
function readSource (context: SourceContext, resolved: Resolved): Placed {
  const read = reader(context)
  const aid = resolved.aid
  if (!aid) {
    return readElement(read, resolved)
  }
  // The generic MQTT nodes cannot decode a Sparkplug B metric.
  const sparkplug = aid.item.binding === 'mqtt' && isSparkplug(aid.property.form?.contentType || aid.item.contentType)
  switch (sparkplug ? undefined : aid.item.binding) {
    case 'http': {
      return readHttp(read, aid)
    }
    case 'mqtt': {
      return readMqtt(read, aid)
    }
    case 'modbus': {
      return readModbus(read, aid)
    }
    case 'opcua': {
      return readOpcua(read, aid)
    }
    default: {
      const { item, property } = aid
      const address = resolveHref(item.base, property.form?.href)
      const label = sparkplug ? 'Sparkplug B' : (item.binding ? bindingOf(item.binding).label : item.idShort)
      context.builder.notes.push({ code: 'bindingUnsupported', mapping: context.mapping, params: { id: context.sourceId, binding: label } })
      const placeholder = functionNode(context, `${context.key}:unsupported`, `${context.sourceId}: ${label}`, [`// Read ${commentText(address ?? '')} with a ${commentText(label)} node, then pass the value on.`, `msg.topic = ${JSON.stringify(context.sourceId)};`, 'return msg;'], 660, context.y)
      return { last: placeholder }
    }
  }
}

/** The nodes that write a value to a sink; `undefined` if the sink has no element. */
function writeSink (context: { builder: FlowBuilder, tab: string, key: string, mapping: number, y: number }, sinkId: string, resolved: Resolved): JsonObject | undefined {
  const location = resolved.location
  if (!location) {
    context.builder.notes.push({ code: 'sinkUnresolved', mapping: context.mapping, params: { id: sinkId } })
    return undefined
  }
  const valueType = typeof resolved.element?.valueType === 'string' ? resolved.element.valueType : undefined
  const prepare = functionNode(context, `${context.key}:prepare`, `${sinkId} → ${location.idShortPath}`, [
    ...repositoryCode,
    'msg.method = "PATCH";',
    String.raw`msg.url = base.replace(/\/$/, "") + ${JSON.stringify(valuePath(location.submodelId, location.idShortPath))};`,
    valueOnlyCode(valueType),
    'return msg;',
  ], 1280, context.y)
  const request = httpRequest(context, `${context.key}:request`, '', 'use', '', 1500, context.y)
  wire(prepare, request)
  return prepare
}

function exportConfiguration (builder: FlowBuilder, configuration: MappingConfiguration, resolve: (reference: Reference | null) => Resolved, label: string) {
  const mapping = configuration.index + 1
  const tab = idFor(`tab:${configuration.path}`)
  const lua = configuration.transformation
  const blocks = lua === undefined ? undefined : readFlow(lua)
  const rows = Math.max(configuration.sources.length, configuration.sinks.length, 1)
  builder.add({
    id: tab,
    type: 'tab',
    label: `${label} · ${mapping}`,
    disabled: false,
    info: `Mapping ${mapping} of ${label}, exported by BaSyx Studio. It writes to the Submodel Repository at the environment variable AAS_REPOSITORY_URL, with the bearer token AAS_TOKEN if it is set.`,
    env: [
      { name: 'AAS_REPOSITORY_URL', value: 'AAS_REPOSITORY_URL', type: 'env' },
      { name: 'AAS_TOKEN', value: 'AAS_TOKEN', type: 'env' },
    ],
  })

  const row = (index: number) => 60 + index * 80
  const sources = configuration.sources.map((source, index) => ({
    source,
    placed: readSource({
      builder,
      tab,
      key: `${configuration.path}:source:${index}`,
      mapping,
      sourceId: source.sourceId,
      pollingSeconds: source.pollingInterval ?? configuration.defaultPollingInterval,
      y: row(index),
    }, resolve(source.reference)),
  }))
  const sinks = configuration.sinks.map((sink, index) => ({
    sink,
    writer: writeSink({ builder, tab, key: `${configuration.path}:sink:${index}`, mapping, y: row(index) }, sink.sinkId, resolve(sink.reference)),
  }))

  if (lua === undefined) {
    // Pairs: each source straight to the sink with its ID.
    for (const { source, placed } of sources) {
      const writer = sinks.find(entry => entry.sink.sinkId === source.sourceId)?.writer
      if (writer) {
        wire(placed.last, writer)
      } else {
        builder.notes.push({ code: 'unpaired', mapping, params: { id: source.sourceId } })
      }
    }
    return
  }

  // A transformation: the values joined by SourceId, then one output per sink.
  const middle = row((rows - 1) / 2)
  const join = builder.add({
    id: idFor(`${configuration.path}:join`),
    type: 'join',
    z: tab,
    name: 'sources',
    mode: 'custom',
    build: 'object',
    property: 'payload',
    propertyType: 'msg',
    key: 'topic',
    joiner: String.raw`\n`,
    joinerType: 'str',
    useparts: false,
    accumulate: true,
    timeout: '',
    count: String(sources.length),
    reduceRight: false,
    reduceExp: '',
    reduceInit: '',
    reduceInitType: '',
    reduceFixup: '',
    x: 860,
    y: middle,
    wires: [[]],
  })
  for (const { placed } of sources) {
    wire(placed.last, join)
  }
  const sinkIds = configuration.sinks.map(sink => sink.sinkId)
  const outputs = sinkIds.map(id => `result[${JSON.stringify(id)}] === undefined ? null : { payload: result[${JSON.stringify(id)}] }`)
  let code: string[]
  // Changed by hand, the Lua is hand-written, whatever its blocks were.
  const hasLuaBlock = !!blocks && !blocks.edited && blocks.graph.nodes.some(node => node.block.op === 'lua')
  if (blocks && !blocks.edited && !hasLuaBlock) {
    code = [
      '// The transformation\'s blocks, as JavaScript (BaSyx Studio).',
      'const sources = msg.payload;',
      'const result = (function (sources) {',
      ...flowToJs(blocks.graph).split('\n').map(line => `  ${line}`),
      '})(sources);',
      `return [${outputs.join(', ')}];`,
    ]
  } else {
    builder.notes.push({ code: hasLuaBlock ? 'luaBlock' : 'luaKept', mapping, params: {} })
    code = [
      '// This mapping\'s transformation is Lua, which Node-RED does not run.',
      '// Write it in JavaScript here: `sources` has the values by SourceId,',
      '// `result` takes the values by SinkId. The Lua is in this tab\'s comment.',
      'const sources = msg.payload;',
      'const result = {};',
      'node.error("Replace this node\'s code with the transformation in JavaScript.", msg);',
      `return [${outputs.join(', ')}];`,
    ]
    builder.add({
      id: idFor(`${configuration.path}:lua`),
      type: 'comment',
      z: tab,
      name: 'Transformation (Lua)',
      info: `${fence(lua)}lua\n${lua}\n${fence(lua)}`,
      x: 1080,
      y: Math.max(20, middle - 60),
      wires: [],
    })
  }
  const transform = functionNode({ builder, tab }, `${configuration.path}:transform`, 'transformation', code, 1080, middle, Math.max(1, sinkIds.length))
  wire(join, transform)
  for (const [index, { writer }] of sinks.entries()) {
    if (writer) {
      wire(transform, writer, index)
    }
  }
}

/**
 * The flow for an AIMC: a tab per mapping configuration, named after the
 * submodel (`label`), except for mappings that write to assets. `resolve`
 * gives each source's AID property or element and each sink's element.
 */
export function exportNodeRed (model: AimcModel, resolve: (reference: Reference | null) => Resolved, label: string): NodeRedExport {
  const builder = new FlowBuilder()
  for (const configuration of model.configurations) {
    // A flow has no operator's allowance of writes (ADR 0064): mappings that write to assets are left out.
    if (writesToDevices(configuration, resolve)) {
      builder.notes.push({ code: 'deviceSinks', mapping: configuration.index + 1, params: {} })
    } else {
      exportConfiguration(builder, configuration, resolve, label)
    }
  }
  return { flow: builder.nodes, requirements: [...builder.requirements].toSorted(), notes: builder.notes }
}

/** The flow's file name, from the submodel's idShort. */
export function flowFileName (name: string): string {
  return `${name.replaceAll(/[^\w.-]+/g, '-') || 'mappings'}.node-red.json`
}

type Translate = (key: string, params?: Record<string, string | number>) => string

/** A note as the user reads it (`nodeRed.note.<code>`). */
export function noteText (note: NodeRedNote, t: Translate): string {
  return t(`nodeRed.note.${note.code}`, { mapping: note.mapping, ...note.params })
}
