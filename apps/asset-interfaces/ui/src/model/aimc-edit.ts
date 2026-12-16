// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Reference } from './references'
import type { JsonObject } from '@basyx/studio-sdk'
import { aimcSemanticIds, aimcSubmodelSemanticIds, blobText, configurationElement, configurationsElement, convertAimcToV2, readAimc, sinkElement, sourceElement, uniqueId } from './aimc'
import { childNamed, children, clone, encodeBase64, globalReference, semanticId } from './elements'
import { renameInFlow } from './flow'
import { compileFlow, readFlow } from './flow-lua'
import { setChildren } from './templates'

// Changes to an AIMC 2.0 draft, for the mapping editor. Like the AID
// changes, each function changes what it is about in place and keeps every
// other element. A source and a sink pair when they have the same ID and
// the configuration has no transformation (IDTA 02027 2.0, 1.4).

/** The MappingConfigurations list, created where it is missing. */
function configurationsList (submodel: JsonObject): JsonObject {
  let list = childNamed(submodel, 'MappingConfigurations')
  if (!list) {
    list = configurationsElement([])
    setChildren(submodel, [...children(submodel), list])
  }
  return list
}

function configuration (submodel: JsonObject, index: number): JsonObject {
  const found = children(childNamed(submodel, 'MappingConfigurations'))[index]
  if (!found) {
    throw new Error(`No mapping configuration ${index}`)
  }
  return found
}

function list (element: JsonObject, idShort: 'Sources' | 'Sinks'): JsonObject {
  let found = childNamed(element, idShort)
  if (!found) {
    found = childNamed(configurationElement({ defaultPollingInterval: undefined, transformation: undefined, sources: [], sinks: [] }), idShort)!
    setChildren(element, [...children(element), found])
  }
  return found
}

function property (element: JsonObject, idShort: string): JsonObject | undefined {
  return childNamed(element, idShort)
}

function ids (element: JsonObject, kind: 'Sources' | 'Sinks'): Set<string> {
  const key = kind === 'Sources' ? 'SourceId' : 'SinkId'
  return new Set(children(childNamed(element, kind)).map(item => String(property(item, key)?.value ?? '')))
}

/** Whether a submodel is AIMC 1.0, which the editor converts before changing it. */
export function isAimcV1 (submodel: JsonObject): boolean {
  return semanticId(submodel) === aimcSubmodelSemanticIds['1.0'] || readAimc(submodel).version === '1.0'
}

/** Converts an AIMC 1.0 draft to 2.0 in place (`convertAimcToV2`). */
export function convertInPlace (submodel: JsonObject): void {
  const converted = convertAimcToV2(submodel)
  for (const key of Object.keys(submodel)) {
    Reflect.deleteProperty(submodel, key)
  }
  Object.assign(submodel, converted)
}

/** Adds an empty mapping configuration; returns its index. */
export function addConfiguration (submodel: JsonObject): number {
  const mappings = configurationsList(submodel)
  const element = configurationElement({ defaultPollingInterval: undefined, transformation: undefined, sources: [], sinks: [] })
  setChildren(mappings, [...children(mappings), element])
  return children(mappings).length - 1
}

/** Copies a mapping configuration next to it; returns the copy's index. */
export function duplicateConfiguration (submodel: JsonObject, index: number): number {
  const mappings = configurationsList(submodel)
  const items = children(mappings)
  setChildren(mappings, [...items.slice(0, index + 1), clone(items[index]!), ...items.slice(index + 1)])
  return index + 1
}

export function removeConfiguration (submodel: JsonObject, index: number): void {
  const mappings = configurationsList(submodel)
  setChildren(mappings, children(mappings).filter((_, position) => position !== index))
}

/** Sets a Property child of an element in the AIMC 2.0 order, or removes it for `undefined`. */
function setNumber (element: JsonObject, idShort: string, id: string, value: number | undefined, before: string[]): void {
  const items = children(element)
  const existing = items.find(item => item.idShort === idShort)
  if (value === undefined) {
    setChildren(element, items.filter(item => item !== existing))
    return
  }
  if (existing) {
    existing.value = String(value)
    return
  }
  const created = { modelType: 'Property', idShort, semanticId: globalReference(id), valueType: 'xs:double', value: String(value) }
  const index = items.findIndex(item => before.includes(String(item.idShort)))
  setChildren(element, index === -1 ? [...items, created] : [...items.slice(0, index), created, ...items.slice(index)])
}

/** The default polling interval in seconds; `undefined` removes it. */
export function setDefaultPolling (submodel: JsonObject, index: number, seconds: number | undefined): void {
  setNumber(configuration(submodel, index), 'DefaultPollingInterval', aimcSemanticIds.defaultPollingInterval, seconds, ['Transformation', 'Sources', 'Sinks'])
}

/** The Lua script of the transformation; `undefined` removes it, and sources and sinks pair by ID again. */
export function setTransformation (submodel: JsonObject, index: number, script: string | undefined): void {
  const element = configuration(submodel, index)
  const items = children(element)
  const existing = items.find(item => item.idShort === 'Transformation')
  if (script === undefined) {
    setChildren(element, items.filter(item => item !== existing))
    return
  }
  if (existing) {
    existing.value = encodeBase64(script)
    existing.contentType = 'text/plain'
    return
  }
  const created = { modelType: 'Blob', idShort: 'Transformation', semanticId: globalReference(aimcSemanticIds.transformation), contentType: 'text/plain', value: encodeBase64(script) }
  const position = items.findIndex(item => ['Sources', 'Sinks'].includes(String(item.idShort)))
  setChildren(element, position === -1 ? [...items, created] : [...items.slice(0, position), created, ...items.slice(position)])
}

/** Adds a source with an ID from `name`, unique in the configuration; returns the ID. */
export function addSource (submodel: JsonObject, index: number, reference: Reference, name: string): string {
  const element = configuration(submodel, index)
  const sources = list(element, 'Sources')
  const id = uniqueId(name, ids(element, 'Sources'))
  setChildren(sources, [...children(sources), sourceElement({ sourceId: id, reference, pollingInterval: undefined })])
  return id
}

/** Adds a sink with an ID from `name`, unique in the configuration; returns the ID. */
export function addSink (submodel: JsonObject, index: number, reference: Reference, name: string): string {
  const element = configuration(submodel, index)
  const sinks = list(element, 'Sinks')
  const id = uniqueId(name, ids(element, 'Sinks'))
  setChildren(sinks, [...children(sinks), sinkElement({ sinkId: id, reference })])
  return id
}

export function removeSource (submodel: JsonObject, index: number, position: number): void {
  const sources = list(configuration(submodel, index), 'Sources')
  setChildren(sources, children(sources).filter((_, item) => item !== position))
}

export function removeSink (submodel: JsonObject, index: number, position: number): void {
  const sinks = list(configuration(submodel, index), 'Sinks')
  setChildren(sinks, children(sinks).filter((_, item) => item !== position))
}

/**
 * Sets `orderRelevant` of a mapping's Sinks list: with it, DataLink writes
 * device sinks in the list's order (ADR 0064). Other lists keep theirs.
 */
export function setOrdered (submodel: JsonObject, index: number, ordered: boolean): void {
  list(configuration(submodel, index), 'Sinks').orderRelevant = ordered
}

/** Moves a sink to another position in its list, for ordered writes. */
export function moveSink (submodel: JsonObject, index: number, from: number, to: number): void {
  const sinks = list(configuration(submodel, index), 'Sinks')
  const items = children(sinks)
  const [moved] = items.splice(from, 1)
  if (moved) {
    items.splice(to, 0, moved)
    setChildren(sinks, items)
  }
}

function item (submodel: JsonObject, index: number, kind: 'Sources' | 'Sinks', position: number): JsonObject {
  const found = children(list(configuration(submodel, index), kind))[position]
  if (!found) {
    throw new Error(`No ${kind} ${position} in mapping ${index}`)
  }
  return found
}

/** A source's polling interval in seconds; `undefined` uses the default. */
export function setSourcePolling (submodel: JsonObject, index: number, position: number, seconds: number | undefined): void {
  setNumber(item(submodel, index, 'Sources', position), 'PollingInterval', aimcSemanticIds.pollingInterval, seconds, ['SourceId'])
}

/** Points a source or sink to another element. */
export function setReference (submodel: JsonObject, index: number, kind: 'Sources' | 'Sinks', position: number, reference: Reference): void {
  const element = childNamed(item(submodel, index, kind, position), kind === 'Sources' ? 'Source' : 'Sink')
  if (element) {
    element.value = clone(reference)
  }
}

/**
 * Renames a source's or sink's ID; returns the ID it got (unique among its
 * kind). Without a transformation, a paired partner is renamed too, so the
 * pair stays a pair.
 */
export function renameId (submodel: JsonObject, index: number, kind: 'Sources' | 'Sinks', position: number, name: string): string {
  const element = configuration(submodel, index)
  const key = kind === 'Sources' ? 'SourceId' : 'SinkId'
  const target = property(item(submodel, index, kind, position), key)!
  const old = String(target.value ?? '')
  const taken = ids(element, kind)
  taken.delete(old)
  const id = uniqueId(name, taken)
  target.value = id
  const transformation = childNamed(element, 'Transformation')
  if (transformation) {
    // Blocks follow the new ID; Lua changed by hand is left to the user (validation names the old ID).
    const blocks = readFlow(blobText(transformation) ?? '')
    if (blocks && !blocks.edited && old !== id) {
      setTransformation(submodel, index, compileFlow(renameInFlow(blocks.graph, kind === 'Sources' ? 'source' : 'sink', old, id)))
    }
  } else {
    const otherKind = kind === 'Sources' ? 'Sinks' : 'Sources'
    const otherKey = kind === 'Sources' ? 'SinkId' : 'SourceId'
    const partner = children(childNamed(element, otherKind)).map(entry => property(entry, otherKey)).find(entry => entry?.value === old)
    if (partner && !ids(element, otherKind).has(id)) {
      partner.value = id
    }
  }
  return id
}

/**
 * Pairs a sink with a source, without a transformation: the sink takes the
 * source's ID. A sink that had that ID before is unpaired (a new ID), so
 * each source keeps one sink.
 */
export function connect (submodel: JsonObject, index: number, sourcePosition: number, sinkPosition: number): void {
  const element = configuration(submodel, index)
  const id = String(property(item(submodel, index, 'Sources', sourcePosition), 'SourceId')?.value ?? '')
  const sinks = children(list(element, 'Sinks'))
  const taken = ids(element, 'Sinks')
  for (const [position, sink] of sinks.entries()) {
    const sinkId = property(sink, 'SinkId')!
    if (position !== sinkPosition && sinkId.value === id) {
      taken.delete(id)
      sinkId.value = uniqueId(`${id}_target`, new Set([...taken, ...ids(element, 'Sources')]))
      taken.add(String(sinkId.value))
    }
  }
  property(sinks[sinkPosition]!, 'SinkId')!.value = id
}

/** Unpairs a sink from its source: it gets an ID no source has. */
export function disconnect (submodel: JsonObject, index: number, sinkPosition: number): void {
  const element = configuration(submodel, index)
  const sinkId = property(item(submodel, index, 'Sinks', sinkPosition), 'SinkId')!
  const taken = new Set([...ids(element, 'Sinks'), ...ids(element, 'Sources')])
  sinkId.value = uniqueId(`${String(sinkId.value)}_target`, taken)
}
