// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Reference } from './references'
import type { JsonObject } from '@basyx/studio-sdk'
import { childNamed, children, childText, clone, decodeBase64, encodeBase64, globalReference, itemPath, joinPath, numberOf, semanticId } from './elements'
import { lastIdShort, referenceOf } from './references'

// An Asset Interfaces Mapping Configuration (IDTA 02027) read into a model.
// 2.0 has N sources, an optional stateless Lua transformation
// `aimc_main(sources)` and M sinks per mapping configuration; without a
// transformation, sources and sinks pair by equal IDs. 1.0 had pairs of
// RelationshipElements (first: the AID property, second: the target) and a
// reference to the interface; it is read as 2.0 without a transformation and
// can be converted.

export type AimcVersion = '1.0' | '2.0'

const base = 'https://admin-shell.io/idta/AssetInterfacesMappingConfiguration'

export const aimcSubmodelSemanticIds: Record<AimcVersion, string> = {
  '1.0': `${base}/1/0/Submodel`,
  '2.0': `${base}/2/0/Submodel`,
}

/** The semantic IDs of the AIMC 2.0 elements (the list keeps 1.0's ID in the 2.0 template). */
export const aimcSemanticIds = {
  mappingConfigurations: `${base}/1/0/MappingConfigurations`,
  mappingConfiguration: `${base}/2/0/MappingConfiguration`,
  defaultPollingInterval: `${base}/2/0/MappingConfiguration/DefaultPollingInterval`,
  transformation: `${base}/2/0/MappingConfiguration/Transformation`,
  sources: `${base}/2/0/MappingConfiguration/Sources`,
  source: `${base}/2/0/MappingConfiguration/Source`,
  sourceReference: `${base}/2/0/MappingConfiguration/Source/Source`,
  pollingInterval: `${base}/2/0/MappingConfiguration/Source/PollingInterval`,
  sourceId: `${base}/2/0/MappingConfiguration/Source/SourceId`,
  sinks: `${base}/2/0/MappingConfiguration/Sinks`,
  sink: `${base}/2/0/MappingConfiguration/Sink`,
  sinkReference: `${base}/2/0/MappingConfiguration/Sink/Sink`,
  sinkId: `${base}/2/0/MappingConfiguration/Sink/SinkId`,
} as const

export interface MappingSource {
  /** The Source collection's path; `undefined` for a pair read from AIMC 1.0. */
  path: string | undefined
  sourceId: string
  reference: Reference | null
  /** Seconds; overrides the configuration's default for synchronous protocols. */
  pollingInterval: number | undefined
}

export interface MappingSink {
  path: string | undefined
  sinkId: string
  reference: Reference | null
}

export interface MappingConfiguration {
  path: string
  index: number
  /** Seconds. */
  defaultPollingInterval: number | undefined
  /** The Lua script; `undefined` without a transformation. */
  transformation: string | undefined
  sources: MappingSource[]
  sinks: MappingSink[]
  /** `orderRelevant` of the Sinks list: write device sinks in its order (ADR 0064). */
  ordered: boolean
  /** AIMC 1.0 only: the interface the configuration reads. */
  interfaceReference: Reference | null
}

export interface AimcModel {
  version: AimcVersion | undefined
  configurations: MappingConfiguration[]
}

/** The AIMC version of a submodel semantic ID; `undefined` for another submodel. */
export function aimcVersionOf (id: string): AimcVersion | undefined {
  return (Object.keys(aimcSubmodelSemanticIds) as AimcVersion[]).find(version => aimcSubmodelSemanticIds[version] === id)
}

/** The text of a Blob holding a Lua script; `undefined` if it is empty or not text. */
export function blobText (element: JsonObject | undefined): string | undefined {
  if (element?.modelType !== 'Blob' || typeof element.value !== 'string' || element.value === '') {
    return undefined
  }
  try {
    return decodeBase64(element.value)
  } catch {
    return undefined
  }
}

function readV2 (element: JsonObject, path: string, index: number): MappingConfiguration {
  const sourcesPath = joinPath(path, 'Sources')
  const sinksPath = joinPath(path, 'Sinks')
  return {
    path,
    index,
    defaultPollingInterval: numberOf(childText(element, 'DefaultPollingInterval')),
    transformation: blobText(childNamed(element, 'Transformation')),
    sources: children(childNamed(element, 'Sources')).map((source, position) => ({
      path: itemPath(sourcesPath, position),
      sourceId: childText(source, 'SourceId') ?? '',
      reference: referenceOf(childNamed(source, 'Source')?.value),
      pollingInterval: numberOf(childText(source, 'PollingInterval')),
    })),
    sinks: children(childNamed(element, 'Sinks')).map((sink, position) => ({
      path: itemPath(sinksPath, position),
      sinkId: childText(sink, 'SinkId') ?? '',
      reference: referenceOf(childNamed(sink, 'Sink')?.value),
    })),
    // Missing, orderRelevant is true in the metamodel, as DataLink reads it.
    ordered: childNamed(element, 'Sinks')?.orderRelevant !== false,
    interfaceReference: null,
  }
}

/** An ID from a name, unique among `taken`: `Voltage_L1_N`, `Voltage_L1_N_2`. */
export function uniqueId (name: string, taken: Set<string>): string {
  const stem = name.replaceAll(/\W+/g, '_').replace(/^_+|_+$/g, '') || 'value'
  let id = stem
  for (let counter = 2; taken.has(id); counter++) {
    id = `${stem}_${counter}`
  }
  taken.add(id)
  return id
}

function readV1 (element: JsonObject, path: string, index: number): MappingConfiguration {
  const taken = new Set<string>()
  const pairs = children(childNamed(element, 'MappingSourceSinkRelations')).map(relation => {
    const first = referenceOf(relation.first)
    const second = referenceOf(relation.second)
    return { id: uniqueId(lastIdShort(first) || lastIdShort(second), taken), first, second }
  })
  return {
    path,
    index,
    defaultPollingInterval: undefined,
    transformation: undefined,
    sources: pairs.map(pair => ({ path: undefined, sourceId: pair.id, reference: pair.first, pollingInterval: undefined })),
    sinks: pairs.map(pair => ({ path: undefined, sinkId: pair.id, reference: pair.second })),
    ordered: false,
    interfaceReference: referenceOf(childNamed(element, 'InterfaceReference')?.value),
  }
}

/** The model of an AIMC submodel. */
export function readAimc (submodel: JsonObject): AimcModel {
  const version = aimcVersionOf(semanticId(submodel))
  const list = childNamed(submodel, 'MappingConfigurations')
  const configurations = children(list).map((element, index) => {
    const path = itemPath('MappingConfigurations', index)
    const isV1 = version === '1.0' || (version === undefined && childNamed(element, 'MappingSourceSinkRelations') !== undefined)
    return isV1 ? readV1(element, path, index) : readV2(element, path, index)
  })
  return { version, configurations }
}

function property (idShort: string, id: string, valueType: string, value: string): JsonObject {
  return { modelType: 'Property', idShort, semanticId: globalReference(id), valueType, value }
}

function referenceElement (idShort: string, id: string, reference: Reference | null): JsonObject {
  return { modelType: 'ReferenceElement', idShort, semanticId: globalReference(id), ...(reference ? { value: clone(reference) } : {}) }
}

function list (idShort: string, id: string, itemId: string, items: JsonObject[]): JsonObject {
  return {
    modelType: 'SubmodelElementList',
    idShort,
    semanticId: globalReference(id),
    orderRelevant: false,
    semanticIdListElement: globalReference(itemId),
    typeValueListElement: 'SubmodelElementCollection',
    // AAS leaves an empty list out.
    ...(items.length > 0 ? { value: items } : {}),
  }
}

/** A Source collection of AIMC 2.0. */
export function sourceElement (source: Pick<MappingSource, 'sourceId' | 'reference' | 'pollingInterval'>): JsonObject {
  return {
    modelType: 'SubmodelElementCollection',
    semanticId: globalReference(aimcSemanticIds.source),
    value: [
      referenceElement('Source', aimcSemanticIds.sourceReference, source.reference),
      ...(source.pollingInterval === undefined ? [] : [property('PollingInterval', aimcSemanticIds.pollingInterval, 'xs:double', String(source.pollingInterval))]),
      property('SourceId', aimcSemanticIds.sourceId, 'xs:string', source.sourceId),
    ],
  }
}

/** A Sink collection of AIMC 2.0. */
export function sinkElement (sink: Pick<MappingSink, 'sinkId' | 'reference'>): JsonObject {
  return {
    modelType: 'SubmodelElementCollection',
    semanticId: globalReference(aimcSemanticIds.sink),
    value: [
      referenceElement('Sink', aimcSemanticIds.sinkReference, sink.reference),
      property('SinkId', aimcSemanticIds.sinkId, 'xs:string', sink.sinkId),
    ],
  }
}

/** A MappingConfiguration collection of AIMC 2.0. */
export function configurationElement (configuration: Pick<MappingConfiguration, 'defaultPollingInterval' | 'transformation' | 'sources' | 'sinks'>): JsonObject {
  return {
    modelType: 'SubmodelElementCollection',
    semanticId: globalReference(aimcSemanticIds.mappingConfiguration),
    value: [
      ...(configuration.defaultPollingInterval === undefined ? [] : [property('DefaultPollingInterval', aimcSemanticIds.defaultPollingInterval, 'xs:double', String(configuration.defaultPollingInterval))]),
      ...(configuration.transformation === undefined
        ? []
        : [{ modelType: 'Blob', idShort: 'Transformation', semanticId: globalReference(aimcSemanticIds.transformation), contentType: 'text/plain', value: encodeBase64(configuration.transformation) }]),
      list('Sources', aimcSemanticIds.sources, aimcSemanticIds.source, configuration.sources.map(source => sourceElement(source))),
      list('Sinks', aimcSemanticIds.sinks, aimcSemanticIds.sink, configuration.sinks.map(sink => sinkElement(sink))),
    ],
  }
}

/** The MappingConfigurations list of AIMC 2.0. */
export function configurationsElement (configurations: JsonObject[]): JsonObject {
  return list('MappingConfigurations', aimcSemanticIds.mappingConfigurations, aimcSemanticIds.mappingConfiguration, configurations)
}

/**
 * The submodel converted from AIMC 1.0 to 2.0: the same ID and other
 * elements, the 2.0 semantic ID, and each configuration's relationships as
 * sources and sinks with one ID per pair. The 1.0 interface reference has no
 * place in 2.0: the interface follows from each source.
 */
export function convertAimcToV2 (submodel: JsonObject): JsonObject {
  const model = readAimc(submodel)
  const converted = clone(submodel)
  converted.semanticId = globalReference(aimcSubmodelSemanticIds['2.0'])
  converted.submodelElements = children(submodel).map(element => element.idShort === 'MappingConfigurations'
    ? configurationsElement(model.configurations.map(configuration => configurationElement(configuration)))
    : clone(element))
  return converted
}

/** Reads an element as the AAS API's element read returns it, with its Blob value. */
export type ElementGetter = (idShortPath: string) => Promise<JsonObject | null>

/**
 * Fills in the values of Blobs that a submodel read left out. The AAS API
 * leaves Blob values out of a submodel unless asked for, and Studio reads
 * submodels without them; an element read includes them. Without this, a
 * mapping's Lua transformation would look empty. Returns how many it filled.
 */
export async function fillBlobValues (submodel: JsonObject, getElement: ElementGetter): Promise<number> {
  const missing: Array<{ element: JsonObject, path: string }> = []
  const walk = (element: JsonObject, path: string) => {
    for (const [index, child] of children(element).entries()) {
      const childPath = element.modelType === 'SubmodelElementList' ? itemPath(path, index) : joinPath(path, String(child.idShort ?? ''))
      if (child.modelType === 'Blob' && child.value === undefined) {
        missing.push({ element: child, path: childPath })
      }
      walk(child, childPath)
    }
  }
  walk(submodel, '')
  let filled = 0
  await Promise.all(missing.map(async ({ element, path }) => {
    const read = await getElement(path).catch(() => null)
    if (read && typeof read.value === 'string') {
      element.value = read.value
      filled++
    }
  }))
  return filled
}
