// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { resourceKey } from '../../app/utils/aas'
import { qualityEntries, readEvidence } from '../../app/utils/data-quality'
import { snapshotExpiry } from '../../app/utils/observation'
import example from './fixtures/data-quality.json'

// DataLink b42b6b26, examples/dataquality/instance.json, unchanged.
const [companion, meter] = example.submodels
const address = resourceKey(meter!.id) + '/' + resourceKey('Channels[0].Reading')
const start = Date.parse('2026-01-01T12:00:00Z')

function entries (model = companion!) {
  return qualityEntries(new Map([[companion!.id, model]]))
}

function read (model = companion!, target = meter!) {
  return readEvidence(entries(model), meter!.id, target).get(address)
}

function replace (from: string, to: string) {
  return JSON.parse(JSON.stringify(companion).replace(from, to))
}

describe('DataQuality 1.0', () => {
  it('resolves a concrete AASd-128 list position and expires without another read', () => {
    const value = read()
    expect(value).toMatchObject({ value: '22', observation: { Quality: 'Unknown', Inputs: [{ MaxSilenceNs: '5000000000' }] } })
    if (typeof value !== 'object') {
      throw new TypeError('expected a snapshot')
    }
    expect(snapshotExpiry(value, start + 4999)).toBeUndefined()
    expect(snapshotExpiry(value, start + 5000)).toBe('expiredSnapshot')
    expect(value).not.toHaveProperty('fresh')
  })

  it.each([true, false])('uses a later evaluation for the written value only with SameValue=true (received %s)', same => {
    const later = JSON.parse(JSON.stringify(companion), (_, item) => {
      if (item?.idShort === 'SameValue') {
        item.value = String(same)
      }
      if (['PublishedAt', 'Current', 'LastUsable'].includes(item?.idShort)) {
        return JSON.parse(JSON.stringify(item).replaceAll('12:00:00Z', '12:00:04Z').replaceAll('12:00:05Z', '12:00:09Z'))
      }
      return item
    })
    const value = read(later)
    if (typeof value !== 'object') {
      throw new TypeError('expected a snapshot')
    }
    expect(snapshotExpiry(value, start + 5000)).toBe(same ? undefined : 'expiredSnapshot')
    expect(snapshotExpiry(value, start + 9000)).toBe('expiredSnapshot')
  })

  it('distinguishes a reported expiry when the local clock is still before the deadline', () => {
    const stale = JSON.parse(JSON.stringify(companion), (_, item) => {
      if (item?.idShort === 'PublishedAt') {
        item.value = '2026-01-01T12:00:06Z'
      }
      if (item?.idShort === 'Current') {
        return JSON.parse(JSON.stringify(item).replace('"fresh"', '"stale"'))
      }
      if (item?.idShort === 'PropertyCount') {
        item.value = '33'
      }
      if (item?.idShort === 'Record') {
        const reason = JSON.parse(JSON.stringify(item.value[0]).replaceAll('TargetSubmodel', 'Reason'))
        reason.value = 'stale'
        item.value.push(reason)
      }
      return item
    })
    const value = read(stale)
    if (typeof value !== 'object') {
      throw new TypeError('expected a snapshot')
    }
    expect(snapshotExpiry(value, start + 4000)).toBe('reportedStaleSnapshot')
  })

  it('checks both contributors, including a later deadline on the second one', () => {
    const two = JSON.parse(JSON.stringify(companion), (name, value) => {
      if (name === 'value' && value === '32') {
        return '41'
      }
      if (name === 'value' && Array.isArray(value) && value[0]?.semanticId?.keys[0]?.value.endsWith('/Input')) {
        return [...value, JSON.parse(JSON.stringify(value[0]).replace('5000000000', '6000000000'))]
      }
      return value
    })
    expect(read(two)).toMatchObject({ observation: { Inputs: [{ MaxSilenceNs: '5000000000' }, { MaxSilenceNs: '6000000000' }] } })
    expect(read(JSON.parse(JSON.stringify(two).replaceAll('6000000000', '4000000000')))).toBe('unknown')
  })

  it('compares lexical values without transferring the snapshot to the scalar', () => {
    const other = JSON.parse(JSON.stringify(meter).replace('"22"', '"22.0"'))
    expect(read(companion, other)).toBe('inconsistent')
    expect(read(companion, JSON.parse(JSON.stringify(meter).replace('Reading', 'reading')))).toBe('unknown')
    expect(() => read(companion, { ...meter!, id: 'different' })).toThrow()
  })

  it('rejects duplicate targets across companions and noncanonical positions', () => {
    const other = { ...companion, id: 'urn:other' }
    expect(() => qualityEntries(new Map([[companion!.id, companion!], [other.id, other]]))).toThrow()
    expect(() => entries(replace('"0"', '"00"'))).toThrow()
    expect(() => entries(replace('ModelReference', 'ExternalReference'))).toThrow()
  })

  it.each([
    ['"32"', '"31"'],
    ['Channels[0].Reading', 'Channels[1].Reading'],
    ['"5000000000"', '"5000000001"'],
    ['"Unknown"', '"Good"'],
    ['"fresh"', '"stale"'],
    ['"false"', '"true"'],
    ['12:00:05Z', '12:00:05.000000001Z'],
    ['12:00:05Z', '12:00:05.0Z'],
    ['"value":"22"', '"valueId":{"type":"ExternalReference","keys":[{"type":"GlobalReference","value":"urn:masked"}]}'],
  ])('withholds partial or contradictory evidence (%s)', (from, to) => {
    expect(read(replace(from, to))).toBe('unknown')
  })
})
