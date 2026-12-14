// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { FormFields, PropertyFields } from './aid-edit'

// Lists of properties the editor imports into an interface: a Modbus register
// list (CSV, as device manuals and PLC tools export them) and MQTT topics,
// one per line. Each line becomes a property with its form; lines that cannot
// be read are reported by number.

export interface ImportedProperty {
  name: string
  fields: PropertyFields
  form: FormFields
}

export interface ImportError {
  /** 1-based line number. */
  line: number
  code: string
  params?: Record<string, string | number>
}

export interface ImportResult {
  properties: ImportedProperty[]
  errors: ImportError[]
}

function lines (input: string): Array<{ line: number, text: string }> {
  return input.split(/\r?\n/).map((text, index) => ({ line: index + 1, text: text.trim() })).filter(entry => entry.text !== '' && !entry.text.startsWith('#'))
}

/** Splits a CSV line by `,`, `;` or tab, honouring double quotes. */
export function splitCsv (line: string, delimiter: string): string[] {
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let index = 0; index < line.length; index++) {
    const character = line[index]!
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') {
        current += '"'
        index++
      } else if (character === '"') {
        quoted = false
      } else {
        current += character
      }
    } else if (character === '"') {
      quoted = true
    } else if (character === delimiter) {
      cells.push(current.trim())
      current = ''
    } else {
      current += character
    }
  }
  cells.push(current.trim())
  return cells
}

function delimiterOf (header: string): string {
  const counts = [';', '\t', ','].map(delimiter => [delimiter, header.split(delimiter).length] as const)
  return counts.reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0]
}

/**
 * The payload types of `modv:type` (XML Schema names) for the names register
 * lists use (`float32`, `uint16`, `DINT`), and how many registers each takes.
 * Other names are kept as written, in one register.
 */
const payloadTypes: Array<{ type: string, registers: number, names: string[] }> = [
  { type: 'boolean', registers: 1, names: ['boolean', 'bool', 'coil'] },
  { type: 'byte', registers: 1, names: ['byte', 'int8', 'sint'] },
  { type: 'unsignedByte', registers: 1, names: ['unsignedbyte', 'uint8', 'usint'] },
  { type: 'short', registers: 1, names: ['short', 'int16'] },
  { type: 'unsignedShort', registers: 1, names: ['unsignedshort', 'uint16', 'uint', 'word'] },
  { type: 'int', registers: 2, names: ['int', 'int32', 'dint'] },
  { type: 'unsignedInt', registers: 2, names: ['unsignedint', 'uint32', 'udint', 'dword'] },
  { type: 'integer', registers: 2, names: ['integer'] },
  { type: 'long', registers: 4, names: ['long', 'int64', 'lint'] },
  { type: 'unsignedLong', registers: 4, names: ['unsignedlong', 'uint64', 'ulint', 'lword'] },
  { type: 'float', registers: 2, names: ['float', 'float32', 'real'] },
  { type: 'double', registers: 4, names: ['double', 'float64', 'lreal'] },
  { type: 'string', registers: 1, names: ['string'] },
]

/** A register list's type as a payload type and its registers; `xsd:` and `xs:` prefixes are dropped. */
export function payloadTypeOf (given: string): { type: string, registers: number } {
  const name = given.replace(/^xsd?:/i, '')
  const known = payloadTypes.find(entry => entry.names.includes(name.toLowerCase()))
  return known ? { type: known.type, registers: known.registers } : { type: name, registers: 1 }
}

/** The JSON schema type of a payload type: `float` → `number`, `uint16` → `integer`. */
function jsonTypeOf (type: string): string {
  if (/bool|coil/i.test(type)) {
    return 'boolean'
  }
  if (/string|char/i.test(type)) {
    return 'string'
  }
  return /int|long|short|byte/i.test(type) ? 'integer' : 'number'
}

const columnNames: Record<string, string[]> = {
  name: ['name', 'idshort', 'property', 'signal', 'tag'],
  address: ['address', 'register', 'offset', 'addr'],
  quantity: ['quantity', 'count', 'length', 'registers', 'words'],
  type: ['type', 'datatype', 'data type', 'format'],
  unit: ['unit', 'units'],
  title: ['title', 'description', 'label'],
  function: ['function', 'functioncode', 'fc'],
}

/**
 * A Modbus register list: a header row naming at least `name` and `address`
 * (also `register`, `offset`), optionally `quantity`, `type`, `unit`,
 * `title` and `function`; `,`, `;` or tab separated.
 */
export function parseModbusCsv (input: string): ImportResult {
  const rows = lines(input)
  const result: ImportResult = { properties: [], errors: [] }
  if (rows.length === 0) {
    result.errors.push({ line: 1, code: 'empty' })
    return result
  }
  const delimiter = delimiterOf(rows[0]!.text)
  const header = splitCsv(rows[0]!.text, delimiter).map(cell => cell.toLowerCase())
  const column = (name: string) => header.findIndex(cell => columnNames[name]!.includes(cell))
  const columns = Object.fromEntries(Object.keys(columnNames).map(name => [name, column(name)])) as Record<string, number>
  if (columns.name === -1 || columns.address === -1) {
    result.errors.push({ line: rows[0]!.line, code: 'headerMissing', params: { columns: 'name, address' } })
    return result
  }
  for (const row of rows.slice(1)) {
    const cells = splitCsv(row.text, delimiter)
    const cell = (name: string) => (columns[name]! >= 0 ? cells[columns[name]!] ?? '' : '')
    const name = cell('name')
    const address = cell('address')
    if (!name) {
      result.errors.push({ line: row.line, code: 'nameMissing' })
      continue
    }
    if (!/^\d+$/.test(address)) {
      result.errors.push({ line: row.line, code: 'addressInvalid', params: { value: address } })
      continue
    }
    const type = cell('type')
    const payload = payloadTypeOf(type)
    const given = cell('quantity')
    if (given && !/^\d+$/.test(given)) {
      result.errors.push({ line: row.line, code: 'quantityInvalid', params: { value: given } })
      continue
    }
    const quantity = given ? Number(given) : payload.registers
    const unit = cell('unit')
    const title = cell('title')
    result.properties.push({
      name,
      fields: {
        title: title || name,
        ...(type ? { type: jsonTypeOf(type) } : {}),
        ...(unit ? { unit } : {}),
      },
      form: {
        href: quantity === 1 ? address : `${address}?quantity=${quantity}`,
        terms: {
          modv_function: cell('function') || 'readHoldingRegisters',
          ...(type ? { modv_type: `xsd:${payload.type}` } : {}),
        },
      },
    })
  }
  return result
}

/**
 * MQTT topics, one per line: `topic`, optionally followed by name, type and
 * unit (separated by `,`, `;` or tab). Without a name, the topic's last
 * level names the property.
 */
export function parseTopics (input: string): ImportResult {
  const result: ImportResult = { properties: [], errors: [] }
  for (const row of lines(input)) {
    const [topic = '', name, type, unit] = splitCsv(row.text, delimiterOf(row.text))
    if (!topic || /[+#]/.test(topic)) {
      result.errors.push({ line: row.line, code: 'topicInvalid', params: { value: topic } })
      continue
    }
    const fallback = topic.split('/').findLast(Boolean) ?? topic
    result.properties.push({
      name: name || fallback,
      fields: { title: name || fallback, observable: true, ...(type ? { type } : {}), ...(unit ? { unit } : {}) },
      form: { href: topic, terms: { mqv_controlPacket: 'subscribe' } },
    })
  }
  if (result.properties.length === 0 && result.errors.length === 0) {
    result.errors.push({ line: 1, code: 'empty' })
  }
  return result
}
