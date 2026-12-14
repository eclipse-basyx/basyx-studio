// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { IfcModel } from '../../../packages/file-viewer/src/model/parsers/ifc'
import { readStep } from '../../../packages/file-viewer/src/model/parsers/step'
import { filterProperties, ifcPropertiesTsv } from '../../../packages/file-viewer/src/model/properties'

// The IFC (web-ifc) and STEP (OpenCascade) parsers of the 3D view, run in
// Node on the fixtures of test-setup/fixtures/generate-models3d.mjs.

const require = createRequire(new URL('../../../packages/file-viewer/package.json', import.meta.url))
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../../test-setup/fixtures/models3d/${name}`, import.meta.url)))

function bounds (positions: Float32Array) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const [i, value] of positions.entries()) {
    min[i % 3] = Math.min(min[i % 3]!, value)
    max[i % 3] = Math.max(max[i % 3]!, value)
  }
  return max.map((value, axis) => Number((value - min[axis]!).toFixed(3)))
}

describe('IFC', () => {
  const wasm = require.resolve('web-ifc/web-ifc-node.wasm')

  it('reads the geometry of every element, merged per color', async () => {
    const model = await IfcModel.open(fixture('workshop.ifc'), wasm)
    try {
      const progress: Array<number | null> = []
      const meshes = model.meshes(value => progress.push(value))
      // Plaster (two walls), concrete (slab) and glass (panel).
      expect(meshes).toHaveLength(3)
      const glass = meshes.find(mesh => mesh.color![3] < 1)!
      expect(glass.color![3]).toBeCloseTo(0.4)
      const plaster = meshes.find(mesh => mesh.color![0] > 0.8)!
      expect(new Set(plaster.ids)).toHaveLength(2)
      for (const mesh of meshes) {
        expect(mesh.positions.length).toBe(mesh.normals!.length)
        expect(mesh.ids).toHaveLength(mesh.positions.length / 3)
        expect(Math.max(...mesh.indices)).toBeLessThan(mesh.positions.length / 3)
      }
      expect(progress.at(-1)).toBe(1)
    } finally {
      model.close()
    }
  })

  it('reads the attributes, properties and quantities of an element', async () => {
    const model = await IfcModel.open(fixture('workshop.ifc'), wasm)
    try {
      const plaster = model.meshes().find(mesh => mesh.color![0] > 0.8)!
      const wallIds = [...new Set(plaster.ids)]
      const walls = await Promise.all(wallIds.map(id => model.element(id)))
      const wall = walls.find(item => item.name === 'Wall 01')!
      expect(wall.type).toBe('IfcWall')
      expect(wall.globalId).toMatch(/^1BaSyxStudio\d{10}$/)
      expect(wall.groups).toEqual([
        { name: 'Attributes', properties: [{ name: 'Description', value: 'Exterior wall', dataType: 'IFCTEXT' }, { name: 'Tag', value: 'W-01', dataType: 'IFCIDENTIFIER' }, { name: 'PredefinedType', value: 'STANDARD' }] },
        { name: 'Pset_WallCommon', properties: [{ name: 'IsExternal', value: 'true', dataType: 'IFCBOOLEAN' }, { name: 'FireRating', value: 'F90', dataType: 'IFCLABEL' }, { name: 'ThermalTransmittance', value: '0.24', dataType: 'IFCTHERMALTRANSMITTANCEMEASURE' }] },
        { name: 'Qto_WallBaseQuantities', properties: [{ name: 'Length', value: '5', dataType: 'IFCLENGTHMEASURE', unit: 'metre' }, { name: 'NetVolume', value: '3', dataType: 'IFCVOLUMEMEASURE', unit: 'cubic metre' }] },
        {
          name: 'IfcBuildingStorey',
          expressId: 23,
          relation: 'ContainedInStructure',
          properties: expect.arrayContaining([
            { name: 'Name', value: 'Ground floor', dataType: 'IFCLABEL' },
            { name: 'Elevation', value: '0', dataType: 'IFCLENGTHMEASURE', unit: 'metre' },
          ]),
        },
      ])
    } finally {
      model.close()
    }
  })

  it('resolves the member type and only the immediate spatial relationships', async () => {
    const source = new TextDecoder().decode(fixture('workshop.ifc'))
    const typed = source.replace('.LENGTHUNIT.,$', '.LENGTHUNIT.,.MILLI.')
      .replace('\'Length\',$,$,5.', '\'Length\',$,#97,5.')
      .replace('#80=', `#93=IFCWALLTYPE('1BaSyxStudio0000000019',#5,'Wall type',$,$,(#95),$,'T01','T',.STANDARD.);
#94=IFCRELDEFINESBYTYPE('1BaSyxStudio0000000020',#5,$,$,(#46),#93);
#95=IFCPROPERTYSET('1BaSyxStudio0000000021',#5,'Pset_WallCommon',$,(#96));
#96=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('F60'),$);
#97=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#80=`)
    const model = await IfcModel.open(new TextEncoder().encode(typed), wasm)
    try {
      const wall = await model.element(46)
      expect(wall.groups.find(group => group.relation === 'IsTypedBy')).toMatchObject({
        expressId: 93,
        name: 'IfcWallType',
        properties: expect.arrayContaining([expect.objectContaining({ name: 'ElementType', value: 'T' })]),
      })
      expect(wall.groups.find(group => group.relation === 'ContainedInStructure')?.properties).toContainEqual(
        expect.objectContaining({ name: 'Elevation', unit: 'millimetre' }),
      )
      const tsv = ifcPropertiesTsv(wall)
      expect(tsv).toContain('46\t\tPset_WallCommon\tFireRating\tF90\tIFCLABEL')
      expect(tsv).toContain('93\tIsTypedBy\tPset_WallCommon\tFireRating\tF60\tIFCLABEL')
      expect(tsv).toContain('46\t\tQto_WallBaseQuantities\tLength\t5\tIFCLENGTHMEASURE\tmetre')
      const storey = await model.element(23)
      expect(storey.groups.filter(group => group.relation === 'ContainsElements').map(group => group.expressId)).toEqual([46, 57, 68, 79])
      expect(storey.groups.find(group => group.relation === 'Decomposes')?.expressId).toBe(21)
    } finally {
      model.close()
    }
  })

  it('keeps door dimensions, property bounds and set points in project units', async () => {
    const source = new TextDecoder().decode(fixture('workshop.ifc'))
    const door = source.replace('.LENGTHUNIT.,$', '.LENGTHUNIT.,.MILLI.')
      .replace('(#46,#57,#68,#79)', '(#46,#57,#68,#79,#93)')
      .replace('#80=', `#93=IFCDOOR('1BaSyxStudio0000000019',#5,'Door',$,$,#45,$,$,2100.,900.,.DOOR.,.SINGLE_SWING_LEFT.,$);
#94=IFCPROPERTYBOUNDEDVALUE('Clearance',$,IFCLENGTHMEASURE(20.),IFCLENGTHMEASURE(2.),$,IFCLENGTHMEASURE(5.));
#95=IFCPROPERTYSET('1BaSyxStudio0000000020',#5,'Door dimensions',$,(#94));
#96=IFCRELDEFINESBYPROPERTIES('1BaSyxStudio0000000021',#5,$,$,(#93),#95);
#80=`)
    const model = await IfcModel.open(new TextEncoder().encode(door), wasm)
    try {
      const tsv = ifcPropertiesTsv(await model.element(93))
      expect(tsv).toContain('OverallWidth\t900\tIFCPOSITIVELENGTHMEASURE\tmillimetre')
      expect(ifcPropertiesTsv(await model.element(23))).toContain('OverallHeight\t2100\tIFCPOSITIVELENGTHMEASURE\tmillimetre')
      expect(tsv).toContain('Clearance.LowerBoundValue\t2\tIFCLENGTHMEASURE\tmillimetre')
      expect(tsv).toContain('Clearance.UpperBoundValue\t20\tIFCLENGTHMEASURE\tmillimetre')
      expect(tsv).toContain('Clearance.SetPointValue\t5\tIFCLENGTHMEASURE\tmillimetre')
    } finally {
      model.close()
    }
  })

  it('keeps enumeration units, individual list entries and unknown logicals in TSV', async () => {
    const source = new TextDecoder().decode(fixture('workshop.ifc'))
    const properties = source.replace('(#81,#82,#83)', '(#81,#82,#83,#95,#96,#97,#98)')
      .replace('#80=', `#93=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#94=IFCPROPERTYENUMERATION('Widths',(IFCLENGTHMEASURE(450.),IFCLENGTHMEASURE(600.)),#93);
#95=IFCPROPERTYENUMERATEDVALUE('Width',$,(IFCLENGTHMEASURE(450.)),#94);
#96=IFCPROPERTYLISTVALUE('Rooms',$,(IFCLABEL('Store, east'),IFCLABEL('Office')),$);
#97=IFCPROPERTYSINGLEVALUE('Approved',$,IFCLOGICAL(.U.),$);
#98=IFCPROPERTYSINGLEVALUE('Omitted',$,$,$);
#80=`)
    const model = await IfcModel.open(new TextEncoder().encode(properties), wasm)
    try {
      const wall = await model.element(46)
      const tsv = ifcPropertiesTsv(wall)
      expect(tsv).toContain('Width\t450\tIFCLENGTHMEASURE\tmillimetre')
      expect(tsv).toContain('Approved\tunknown\tIFCLOGICAL')
      expect(tsv).toContain('Omitted\t\t\t')
      expect(tsv).toContain('Rooms\tStore, east\tIFCLABEL')
      const filtered = ifcPropertiesTsv(wall, filterProperties(wall.groups, 'office'))
      expect(filtered).toContain('Rooms\tOffice\tIFCLABEL')
      expect(filtered).not.toContain('Store, east')
    } finally {
      model.close()
    }
  })

  it('preserves case-sensitive units, currencies and indexed table pairs on a type', async () => {
    const source = new TextDecoder().decode(fixture('workshop.ifc'))
    const typed = source.replace('(#12,#13,#14,#15)', '(#12,#13,#14,#15,#95)')
      .replace('#80=', `#93=IFCWALLTYPE('1BaSyxStudio0000000019',#5,'Wall type',$,$,(#99),$,$,$,.STANDARD.);
#94=IFCRELDEFINESBYTYPE('1BaSyxStudio0000000020',#5,$,$,(#46),#93);
#95=IFCMONETARYUNIT('EUR');
#96=IFCMONETARYUNIT('USD');
#97=IFCPROPERTYSINGLEVALUE('Local',$,IFCMONETARYMEASURE(20.),$);
#98=IFCPROPERTYSINGLEVALUE('Other',$,IFCMONETARYMEASURE(20.),#96);
#99=IFCPROPERTYSET('1BaSyxStudio0000000021',#5,'Data',$,(#97,#98,#103));
#100=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);
#101=IFCCONTEXTDEPENDENTUNIT(#100,.LENGTHUNIT.,'Mm');
#102=IFCCONTEXTDEPENDENTUNIT(#100,.LENGTHUNIT.,'mm');
#103=IFCPROPERTYTABLEVALUE('Pairs',$,(IFCLENGTHMEASURE(2.),IFCLENGTHMEASURE(3.)),(IFCLENGTHMEASURE(2.),IFCLENGTHMEASURE(800.)),$,#101,#102,$);
#80=`)
    const model = await IfcModel.open(new TextEncoder().encode(typed), wasm)
    try {
      const wall = await model.element(46)
      const tsv = ifcPropertiesTsv(wall)
      expect(tsv).toContain('Local\t20\tIFCMONETARYMEASURE\tEUR')
      expect(tsv).toContain('Other\t20\tIFCMONETARYMEASURE\tUSD')
      expect(tsv).toContain('Pairs[1].DefiningValues\t2\tIFCLENGTHMEASURE\tMm')
      expect(tsv).toContain('Pairs[1].DefinedValues\t2\tIFCLENGTHMEASURE\tmm')
      const filtered = ifcPropertiesTsv(wall, filterProperties(wall.groups, '800'))
      expect(filtered).toContain('93\tIsTypedBy\tData\tPairs[2].DefinedValues\t800\tIFCLENGTHMEASURE\tmm')
      expect(filtered).not.toContain('Pairs[1]')
    } finally {
      model.close()
    }
  })
})

describe('STEP', () => {
  const wasm = require.resolve('occt-import-js/dist/occt-import-js.wasm')

  it('reads the solid with its color, in millimetres', async () => {
    const meshes = await readStep(fixture('bracket.step'), wasm)
    expect(meshes).toHaveLength(1)
    const [bracket] = meshes
    expect(bounds(bracket!.positions)).toEqual([60, 30, 40])
    expect(bracket!.color?.slice(0, 3).map(value => Number(value.toFixed(2)))).toEqual([0.85, 0.45, 0.1])
    expect(bracket!.indices.length % 3).toBe(0)
    expect(bracket!.ids).toBeNull()
  })

  it('fails on a file that is not STEP', async () => {
    await expect(readStep(new TextEncoder().encode('not a step file'), wasm)).rejects.toThrow('could not be read')
  })
})
