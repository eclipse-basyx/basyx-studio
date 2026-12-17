// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { formatValue, parseInput } from '../../apps/asset-interfaces/ui/src/editor/test-inputs'

describe('test inputs', () => {
  it('reads back text as formatValue writes it', () => {
    expect(parseInput(formatValue(String.raw`say "hi"\now`))).toBe(String.raw`say "hi"\now`)
    expect(parseInput('"230"')).toBe('230')
    expect(parseInput('230')).toBe(230)
    // Quotes as typed, which JSON can not read, stay as they are.
    expect(parseInput(String.raw`"a\q"`)).toBe(String.raw`a\q`)
  })
})
