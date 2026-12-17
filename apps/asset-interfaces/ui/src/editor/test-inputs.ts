// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { LuaValue } from '../model/lua-run'
import { reactive } from 'vue'

// The test's inputs by mapping, kept while the editor's page is open, so
// closing and opening the test does not lose them, and the graph shows each
// block's value for them. Mappings are keyed by path, which another
// configuration repeats: the inputs belong to one.

export const testInputs = reactive(new Map<string, Record<string, string>>())

let owner: string | undefined

/** Keeps the inputs of this configuration, and drops those of another one. */
export function keepTestInputsOf (submodelId: string) {
  if (owner !== submodelId) {
    testInputs.clear()
    owner = submodelId
  }
}

/** An input as Lua gets it: empty or nil for no value, true or false, quoted or other text, or a number. */
export function parseInput (text: string | undefined): LuaValue {
  const trimmed = (text ?? '').trim()
  if (trimmed === '' || trimmed === 'nil') {
    return null
  }
  if (trimmed === 'true' || trimmed === 'false') {
    return trimmed === 'true'
  }
  if (/^".*"$/.test(trimmed)) {
    // Text as formatValue writes it, with escapes; else as typed.
    try {
      return JSON.parse(trimmed) as string
    } catch {
      return trimmed.slice(1, -1)
    }
  }
  return Number.isFinite(Number(trimmed)) ? Number(trimmed) : trimmed
}

/** Text quoted, numbers to ten significant digits. */
export function formatValue (value: LuaValue): string {
  if (typeof value === 'number') {
    return String(Number(value.toPrecision(10)))
  }
  return typeof value === 'string' ? JSON.stringify(value) : String(value)
}

/**
 * A value of the test or of DataLink as a block shows it: `nil` where there
 * is none, and JSON for a table or list DataLink read.
 */
export function traceText (value: unknown): string {
  if (value === undefined || value === null) {
    return 'nil'
  }
  return typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean' ? formatValue(value) : JSON.stringify(value)
}
