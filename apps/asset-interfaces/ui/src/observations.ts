// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { MappingStatus, Output } from './datalink'

/** Diagnostics retain the full number, including counters longer than ten digits. */
export function readingText (value: unknown) {
  return value == null ? 'nil' : JSON.stringify(value)
}

export function sourceRows ({ sourceValues, sourceFreshness, sourceFailures }: MappingStatus) {
  const values = new Map(Object.entries(sourceValues ?? {}))
  const breaches = new Map(Object.entries(sourceFreshness ?? {}))
  const failures = new Map(Object.entries(sourceFailures ?? {}))
  const ids = new Set([...values.keys(), ...breaches.keys(), ...failures.keys()])
  return new Map([...ids].map(id => [id, {
    last: values.get(id),
    stale: breaches.get(id),
    failure: failures.get(id),
  }]))
}

// The runner's "at" can carry a local offset. Preserve nanoseconds when comparing UTC instants.
export function utcTime (time?: string, local = false) {
  if (typeof time !== 'string' || (!local && !time.endsWith('Z'))) {
    return
  }
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(?:Z|[+-]\d\d:\d\d)$/.exec(time)
  if (!match) {
    return
  }
  const [, whole, fraction = ''] = match
  const date = new Date(whole + 'Z')
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) === whole && Number.isFinite(Date.parse(time))) {
    return new Date(time).toISOString().slice(0, 19) + (fraction ? '.' + fraction : '') + 'Z'
  }
}

function instant (time?: string, local = false) {
  const utc = utcTime(time, local)
  return utc && utc.slice(0, 19) + utc.slice(20, -1).padEnd(9, '0')
}

/** DataLink supplies no live deadline here. Describe only the completed evaluation. */
export function freshAtEvaluation (sink: string, output: Output, sources: ReturnType<typeof sourceRows>, count?: number) {
  const { inputs, dependencies } = output
  const evaluated = instant(output.evaluatedAt)
  const receipt = instant(output.receivedAt)
  if (!evaluated || !receipt || receipt > evaluated || output.freshness !== 'fresh' || output.reason) {
    return false
  }
  if (!completeInputs(sink, inputs, dependencies, sources.size, count)) {
    return false
  }
  const times = inputs.map(id => sources.get(id)?.last?.sourceTimestamp)
  if (!matchesSourceTime(output.sourceTimestamp, times)) {
    return false
  }
  let earliest: string | undefined
  let quality = 'Good'
  for (const id of inputs) {
    const row = sources.get(id)
    const source = row?.last
    const received = instant(source?.receivedAt)
    const runner = instant(source?.at, true)
    if (!received || !runner || received > runner || runner > evaluated || source?.value == null || row?.stale || row?.failure) {
      return false
    }
    if (source.severity === undefined) {
      quality = 'Unknown'
    } else if (source.severity !== 'Good') {
      return false
    }
    const code = source.statusCode
    if (code !== undefined && (!Number.isInteger(code) || code < 0 || code >= 0x40_00_00_00)) {
      return false
    }
    if (!earliest || received < earliest) {
      earliest = received
    }
  }
  return earliest === receipt && output.quality === quality
}

// DataLink omits the aggregate if even one contributor lacks a native timestamp.
function matchesSourceTime (reported: string | undefined, times: (string | undefined)[]) {
  const known = times.filter(time => time !== undefined).map(time => instant(time))
  if (known.some(time => !time)) {
    return false
  }
  return known.length === times.length ? known.toSorted()[0] === instant(reported) : reported === undefined
}

function completeInputs (sink: string, inputs: string[] | undefined, dependencies: Output['dependencies'], reported: number, count?: number): inputs is string[] {
  if (!Array.isArray(inputs) || inputs.length === 0 || new Set(inputs).size !== inputs.length) {
    return false
  }
  if (dependencies === 'direct') {
    return inputs.length === 1 && inputs[0] === sink
  }
  // A filtered source or dependency list cannot establish coverage of the whole plan.
  if (dependencies === 'all') {
    return inputs.length === count && inputs.length === reported
  }
  return dependencies === 'verified'
}
