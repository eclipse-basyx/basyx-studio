// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { filterProperties, ifcPropertiesTsv } from '../../../packages/file-viewer/src/model/properties'

const element = {
  expressId: 46,
  name: 'Wall',
  globalId: null,
  type: 'IfcWall',
  groups: [
    { name: 'Attributes', properties: [{ name: 'Tag', value: '=1+2\tA\nB' }] },
    {
      name: 'IfcBuildingStorey',
      expressId: 23,
      relation: 'ContainedInStructure',
      properties: [{ name: 'Name', value: 'Ground floor' }, { name: 'Elevation', value: '-3', dataType: 'IFCLENGTHMEASURE' }],
    },
  ],
}

describe('IFC properties', () => {
  it('matches groups, relations, names and values without changing the selection', () => {
    const groups = element.groups
    expect(filterProperties(groups, ' storey ')).toEqual([groups[1]])
    expect(filterProperties(groups, 'contained')).toEqual([groups[1]])
    expect(filterProperties(groups, 'ELEVATION')[0]?.properties).toHaveLength(1)
    expect(filterProperties(groups, 'ground')[0]?.properties).toEqual([{ name: 'Name', value: 'Ground floor' }])
    expect(filterProperties(groups, 'roof')).toEqual([])
    expect(filterProperties(groups, '')).toBe(groups)
  })

  it('keeps identity and related IDs in filtered TSV and escapes spreadsheet formulas and separators', () => {
    const tsv = ifcPropertiesTsv(element, filterProperties(element.groups, 'elevation'))
    expect(tsv).toContain('46\t\tAttributes\tName\tWall')
    expect(tsv).toContain('23\tContainedInStructure\tIfcBuildingStorey\tElevation\t-3\tIFCLENGTHMEASURE')
    expect(tsv).not.toContain('Ground floor')
    expect(ifcPropertiesTsv(element)).toContain('Tag\t\'=1+2 A B\t')
  })
})
