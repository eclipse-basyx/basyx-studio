// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Output } from '../../apps/asset-interfaces/ui/src/datalink'
import { expect, it } from 'vitest'
import { freshAtEvaluation, sourceRows, utcTime } from '../../apps/asset-interfaces/ui/src/observations'

const at = '2026-01-01T12:00:07Z'
const output: Output = {
  freshness: 'fresh', quality: 'Unknown', dependencies: 'direct', inputs: ['A'], receivedAt: at, evaluatedAt: at,
}

function evaluated (receivedAt: string, evaluatedAt: string, runner = receivedAt) {
  const sources = sourceRows({
    id: 'meter#0', state: 'running', sourceValues: { A: { value: 0, at: runner, receivedAt } },
  })
  return freshAtEvaluation('A', { ...output, receivedAt, evaluatedAt }, sources)
}

it('compares evaluation, runner and receipt at nanosecond precision', () => {
  expect(utcTime('2026-01-01T13:00:07.123456789+01:00', true)).toBe('2026-01-01T12:00:07.123456789Z')
  const later = '2026-01-01T12:00:07.000000001Z'
  expect(evaluated(at, later, '2026-01-01T13:00:07+01:00')).toBe(true)
  expect(evaluated(later, at)).toBe(false)
  expect(evaluated(at, at, later)).toBe(false)
  expect(evaluated(later, later, at)).toBe(false)
  const invalid = '2026-02-30T12:00:00Z'
  expect(evaluated(invalid, invalid)).toBe(false)
})

it('requires distinct and complete contributors for all-source outputs', () => {
  const reading = { value: 22, at, receivedAt: at }
  const rows = sourceRows({ id: 'meter#0', state: 'running', sourceValues: { A: reading, B: reading } })
  const all = { ...output, dependencies: 'all' as const, inputs: ['A', 'B'] }
  expect(freshAtEvaluation('out', all, rows, 2)).toBe(true)
  expect(freshAtEvaluation('out', all, rows, 3)).toBe(false)
  expect(freshAtEvaluation('out', { ...all, inputs: ['A', 'A'] }, rows, 2)).toBe(false)
  expect(freshAtEvaluation('out', { ...all, inputs: ['A'] }, rows, 1)).toBe(false)
})

it('matches the earliest native time only when all contributors have one', () => {
  const earlier = '2026-01-01T12:00:06Z'
  const reading = { value: 22, at, receivedAt: at }
  const rows = sourceRows({
    id: 'meter#0', state: 'running',
    sourceValues: { A: { ...reading, sourceTimestamp: at }, B: { ...reading, sourceTimestamp: earlier }, C: reading },
  })
  expect(freshAtEvaluation('A', { ...output, sourceTimestamp: earlier }, rows)).toBe(false)
  expect(freshAtEvaluation('A', output, rows)).toBe(false)
  const both = { ...output, dependencies: 'verified' as const, inputs: ['A', 'B'] }
  expect(freshAtEvaluation('out', { ...both, sourceTimestamp: earlier }, rows)).toBe(true)
  expect(freshAtEvaluation('out', { ...both, sourceTimestamp: at }, rows)).toBe(false)
  const mixed = { ...both, inputs: ['A', 'C'] }
  expect(freshAtEvaluation('out', mixed, rows)).toBe(true)
  expect(freshAtEvaluation('out', { ...mixed, sourceTimestamp: at }, rows)).toBe(false)
})
