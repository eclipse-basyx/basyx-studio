// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { IfcElementInfo, IfcProperty, IfcPropertyGroup, MeshBatch, OpenModel, ProgressCallback } from '../types.ts'
import { IfcAPI, IFCMONETARYUNIT, IFCPROJECT, IFCSIUNIT } from 'web-ifc'

// Reads IFC with web-ifc (MPL-2.0) in a worker: the triangles of every
// element, merged per color, and the properties of one element on request.

interface Chunk {
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
  ids: Uint32Array
}

interface ColorGroup {
  color: [number, number, number, number]
  chunks: Chunk[]
  vertices: number
  triangles: number
}

function unitName (unit: Record<string, any> | null): string | undefined {
  const name = unit?.type === IFCMONETARYUNIT ? unit.Currency?.value : unit?.Name?.value
  if (typeof name !== 'string') {
    return undefined
  }
  if (unit?.type !== IFCSIUNIT) {
    return name
  }
  const prefix = unit.Prefix?.value ?? ''
  return name.replace(/^(SQUARE_|CUBIC_)?/, (match: string) => match + prefix).toLowerCase().replaceAll('_', ' ')
}

/** An open IFC model; `close` frees its memory in the WebAssembly module. */
export class IfcModel {
  private readonly units = new Map<string, string>()

  private constructor (private readonly api: IfcAPI, private readonly modelId: number) {
    // Scalar lengths such as storey elevation are in project units, unlike the mesh.
    const projects = api.GetLineIDsWithType(modelId, IFCPROJECT)
    if (projects.size() > 0) {
      const project = api.GetLine(modelId, projects.get(0))
      const units = this.resolve(project?.UnitsInContext)?.Units ?? []
      for (const reference of units) {
        const unit = this.resolve(reference)
        const name = unitName(unit)
        const kind = unit?.type === IFCMONETARYUNIT ? 'MONETARYUNIT' : unit?.UnitType?.value
        if (name && typeof kind === 'string' && kind.endsWith('UNIT')) {
          this.units.set(`IFC${kind.slice(0, -4)}MEASURE`, name)
        }
      }
    }
  }

  static async open (bytes: Uint8Array, wasmUrl: string): Promise<IfcModel> {
    const api = new IfcAPI()
    // Single-threaded: the multithreaded build needs cross-origin isolation.
    await api.Init(() => wasmUrl, true)
    const modelId = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: true })
    if (modelId < 0) {
      api.Dispose()
      throw new Error('The IFC file could not be read.')
    }
    return new IfcModel(api, modelId)
  }

  /** All geometry, merged into one batch per color. */
  meshes (onProgress?: ProgressCallback): MeshBatch[] {
    const groups = new Map<string, ColorGroup>()
    this.api.StreamAllMeshes(this.modelId, (mesh, index, total) => {
      const placed = mesh.geometries
      for (let i = 0; i < placed.size(); i++) {
        const item = placed.get(i)
        const geometry = this.api.GetGeometry(this.modelId, item.geometryExpressID)
        const vertexData = this.api.GetVertexArray(geometry.GetVertexData(), geometry.GetVertexDataSize())
        const indexData = this.api.GetIndexArray(geometry.GetIndexData(), geometry.GetIndexDataSize())
        const m = item.flatTransformation
        const count = vertexData.length / 6
        const chunk: Chunk = {
          positions: new Float32Array(count * 3),
          normals: new Float32Array(count * 3),
          indices: Uint32Array.from(indexData),
          ids: new Uint32Array(count).fill(mesh.expressID),
        }
        // Vertices are interleaved (x, y, z, nx, ny, nz); the placement is a
        // column-major 4×4 matrix without scaling, so it also turns normals.
        for (let v = 0; v < count; v++) {
          const o = v * 6
          const x = vertexData[o]!
          const y = vertexData[o + 1]!
          const z = vertexData[o + 2]!
          const nx = vertexData[o + 3]!
          const ny = vertexData[o + 4]!
          const nz = vertexData[o + 5]!
          chunk.positions[v * 3] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!
          chunk.positions[v * 3 + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!
          chunk.positions[v * 3 + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!
          chunk.normals[v * 3] = m[0]! * nx + m[4]! * ny + m[8]! * nz
          chunk.normals[v * 3 + 1] = m[1]! * nx + m[5]! * ny + m[9]! * nz
          chunk.normals[v * 3 + 2] = m[2]! * nx + m[6]! * ny + m[10]! * nz
        }
        geometry.delete()
        const { x, y, z, w } = item.color
        const key = [x, y, z, w].map(value => value.toFixed(3)).join(',')
        let group = groups.get(key)
        if (!group) {
          group = { color: [x, y, z, w], chunks: [], vertices: 0, triangles: 0 }
          groups.set(key, group)
        }
        group.chunks.push(chunk)
        group.vertices += count
        group.triangles += chunk.indices.length
      }
      onProgress?.(total > 0 ? (index + 1) / total : null)
    })
    return [...groups.values()].map(group => merge(group))
  }

  /** The attributes, property sets and quantity sets of an element. */
  async element (expressId: number): Promise<IfcElementInfo> {
    const line = this.api.GetLine(this.modelId, expressId, false, true) as Record<string, any>
    const attributes = scalarAttributes(line, false, this.units)
    const groups: IfcPropertyGroup[] = attributes.length > 0 ? [{ name: 'Attributes', properties: attributes }] : []
    // Not recursive: web-ifc 0.0.78 returns no sets at all when asked to
    // resolve them together with the type's; references are resolved here.
    const sets = await this.api.properties.getPropertySets(this.modelId, expressId, false) as Array<Record<string, any>>
    const types = await this.api.properties.getTypeProperties(this.modelId, expressId, false) as Array<Record<string, any>>
    const addSet = (set: Record<string, any> | null, typeId?: number) => {
      if (!set) {
        return
      }
      const properties: IfcProperty[] = []
      for (const reference of set.HasProperties ?? set.Quantities ?? []) {
        const item = this.resolve(reference)
        const name = text(item?.Name)
        if (item && name) {
          if (item.DefiningValues || item.DefinedValues) {
            // An index keeps the two sides paired even when search hides one.
            for (const side of ['Defining', 'Defined']) {
              const unit = unitName(this.resolve(item[`${side}Unit`]))
              const fields = item[`${side}Values`] ?? []
              for (const [index, field] of fields.entries()) {
                properties.push(typedProperty(`${name}[${index + 1}].${side}Values`, text(field) ?? '', field?.name, this.units, unit))
              }
            }
          } else {
            const unit = item.Unit ?? this.resolve(item.EnumerationReference)?.Unit
            for (const property of propertyValues(name, item, this.units, unitName(this.resolve(unit)))) {
              properties.push(property)
            }
          }
        }
      }
      if (properties.length > 0) {
        const group: IfcPropertyGroup = { name: text(set.Name) ?? this.api.GetNameFromTypeCode(set.type), properties }
        if (typeId !== undefined) {
          group.relation = 'IsTypedBy'
          group.expressId = typeId
        }
        groups.push(group)
      }
    }
    for (const set of sets) {
      addSet(set)
    }
    // Follow one hop only. Objects refer back to their parents and siblings.
    const addRelated = (relation: string, item: Record<string, any> | null) => {
      if (item) {
        groups.push({
          relation,
          expressId: item.expressID,
          name: this.api.GetNameFromTypeCode(item.type),
          properties: scalarAttributes(item, true, this.units),
        })
      }
    }
    for (const type of types) {
      addRelated('IsTypedBy', type)
      for (const reference of type.HasPropertySets ?? []) {
        addSet(this.resolve(reference), type.expressID)
      }
    }
    for (const [relation, key] of Object.entries({
      ContainedInStructure: 'RelatingStructure',
      ContainsElements: 'RelatedElements',
      Decomposes: 'RelatingObject',
      IsDecomposedBy: 'RelatedObjects',
    })) {
      for (const ref of line[relation] ?? []) {
        const target = this.resolve(ref)?.[key]
        for (const item of Array.isArray(target) ? target : [target]) {
          addRelated(relation, this.resolve(item))
        }
      }
    }
    return {
      expressId,
      type: this.api.GetNameFromTypeCode(line.type),
      name: text(line.Name),
      globalId: text(line.GlobalId),
      groups,
    }
  }

  close (): void {
    this.api.CloseModel(this.modelId)
    this.api.Dispose()
  }

  /** The line a reference (`{ type: 5, value: id }`) points to, or the value itself. */
  private resolve (reference: unknown): Record<string, any> | null {
    if (!reference || typeof reference !== 'object') {
      return null
    }
    const { type, value } = reference as { type?: number, value?: unknown }
    if (type === 5 && typeof value === 'number') {
      return this.api.GetLine(this.modelId, value, false) as Record<string, any>
    }
    return reference as Record<string, any>
  }
}

/** Opens an IFC file for the viewer: its triangles, and its elements' properties on request. */
export const openIfc: OpenModel = async (bytes, wasmUrl, onProgress) => {
  const model = await IfcModel.open(bytes, wasmUrl)
  return { meshes: model.meshes(onProgress), element: expressId => model.element(expressId), close: () => model.close() }
}

function merge (group: ColorGroup): MeshBatch {
  const positions = new Float32Array(group.vertices * 3)
  const normals = new Float32Array(group.vertices * 3)
  const ids = new Uint32Array(group.vertices)
  const indices = new Uint32Array(group.triangles)
  let vertex = 0
  let index = 0
  for (const chunk of group.chunks) {
    positions.set(chunk.positions, vertex * 3)
    normals.set(chunk.normals, vertex * 3)
    ids.set(chunk.ids, vertex)
    for (let i = 0; i < chunk.indices.length; i++) {
      indices[index + i] = chunk.indices[i]! + vertex
    }
    vertex += chunk.ids.length
    index += chunk.indices.length
  }
  return { name: null, positions, normals, indices, color: group.color, vertexColors: null, ids }
}

/** Scalar attributes only. Leave geometry, placements and other handles in the model. */
function scalarAttributes (line: Record<string, any>, includeIdentity: boolean, units: Map<string, string>): IfcProperty[] {
  const properties: IfcProperty[] = []
  for (const [name, field] of Object.entries(line)) {
    if (!includeIdentity && (name === 'Name' || name === 'GlobalId')) {
      continue
    }
    if (!field || typeof field !== 'object' || field.type === 5 || !('value' in field)) {
      continue
    }
    const value = text(field)
    if (value !== null) {
      properties.push(typedProperty(name, value, field.name, units))
    }
  }
  return properties
}

/** The text of an IFC value (`{ type, value }`), or `null`. */
function text (value: unknown): string | null {
  const raw = value && typeof value === 'object' && 'value' in value ? (value as { value: unknown }).value : value
  const type = value && typeof value === 'object' && 'name' in value ? value.name : undefined
  // web-ifc exposes .U. as a typed logical with an undefined value.
  if (type === 'IFCLOGICAL' && (raw === undefined || raw === 'U')) {
    return 'unknown'
  }
  if ([null, undefined, ''].includes(raw as string | null | undefined)) {
    return null
  }
  // A label can also be the literal letter T or F.
  if ((type === 'IFCBOOLEAN' || type === 'IFCLOGICAL') && (raw === 'T' || raw === 'F')) {
    return String(raw === 'T')
  }
  return String(raw)
}

const valueKeys = ['NominalValue', 'LengthValue', 'AreaValue', 'VolumeValue', 'CountValue', 'WeightValue', 'TimeValue']
const bounds = ['LowerBoundValue', 'UpperBoundValue', 'SetPointValue']

function typedProperty (name: string, value: string, dataType: string | undefined, units: Map<string, string>, explicitUnit?: string): IfcProperty {
  const property: IfcProperty = { name, value }
  if (dataType) {
    property.dataType = dataType
  }
  // A constraint on the value does not change the project's unit.
  const measure = dataType?.replace(/^IFC(POSITIVE|NONNEGATIVE)/, 'IFC')
  const unit = explicitUnit ?? (measure && units.get(measure))
  if (unit) {
    property.unit = unit
  }
  return property
}

function propertyValues (name: string, item: Record<string, any>, units: Map<string, string>, unit?: string): IfcProperty[] {
  const limits: IfcProperty[] = []
  for (const key of bounds) {
    const field = item[key]
    const value = text(field)
    if (value !== null) {
      limits.push(typedProperty(`${name}.${key}`, value, field.name, units, unit))
    }
  }
  if (limits.length > 0) {
    return limits
  }
  for (const key of valueKeys) {
    const field = item[key]
    const value = text(field)
    if (value !== null) {
      return [typedProperty(name, value, field.name, units, unit)]
    }
  }
  for (const key of ['EnumerationValues', 'ListValues']) {
    const fields = item[key]
    if (Array.isArray(fields) && fields.length > 0) {
      return fields.map(field => typedProperty(name, text(field) ?? '', field?.name, units, unit))
    }
  }
  return [{ name, value: '' }]
}
