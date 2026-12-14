// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { IfcElementInfo, IfcPropertyGroup } from './types.ts'

export function groupTitle (group: IfcPropertyGroup): string {
  return group.relation ? `${group.relation} · ${group.name} #${group.expressId}` : group.name
}

export function filterProperties (groups: IfcPropertyGroup[], query: string): IfcPropertyGroup[] {
  const term = query.trim().toLowerCase()
  if (!term) {
    return groups
  }
  return groups.flatMap(group => {
    if (groupTitle(group).toLowerCase().includes(term)) {
      return [group]
    }
    const properties = group.properties.filter(({ name, value }) =>
      name.toLowerCase().includes(term) || value.toLowerCase().includes(term))
    return properties.length > 0 ? [{ ...group, properties }] : []
  })
}

// Keep each field in one spreadsheet cell and model text out of formulas.
function cell (value: string): string {
  const clean = value.replaceAll(/[\t\n\r]/g, ' ')
  const safe = /^\s*[=+@-]/.test(clean) && !Number.isFinite(Number(clean)) ? `'${clean}` : clean
  return safe.includes('"') ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function ifcPropertiesTsv (element: IfcElementInfo, groups = element.groups): string {
  const rows = [['ExpressID', 'Relation', 'Group', 'Name', 'Value', 'DataType', 'Unit']]
  for (const [name, value] of [['Type', element.type], ['GlobalId', element.globalId], ['Name', element.name]] as const) {
    if (value) {
      rows.push([String(element.expressId), '', 'Attributes', name, value, name === 'Name' ? 'IFCLABEL' : '', ''])
    }
  }
  for (const group of groups) {
    for (const property of group.properties) {
      rows.push([String(group.expressId ?? element.expressId), group.relation ?? '', group.name, property.name, property.value, property.dataType ?? '', property.unit ?? ''])
    }
  }
  return rows.map(row => row.map(value => cell(value)).join('\t')).join('\n')
}
