// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { jsonization, verification } from '@aas-core-works/aas-core3.1-typescript'
import { z } from 'zod'
import { resourceKey } from './aas'
import { ns, qualitySemanticId } from './observation'

// Provisional DataQuality 1.0. Follow basyx-datalink/docs/data-quality.md
// and internal/dataquality/reader.go. Only a snapshot describes its own value.
const namespace = qualitySemanticId.slice(0, -'Submodel'.length)
const collection = 'SubmodelElementCollection'
const list = 'SubmodelElementList'

interface Key { type: string, value: string }
interface Reference { type: string, keys: Key[] }
interface Element {
  modelType: string
  idShort: string
  valueType?: string
  valueId?: Reference
  semanticId?: Reference
  orderRelevant?: boolean
  typeValueListElement?: string
  semanticIdListElement?: Reference
  value?: Element[] | string | Reference
}

function check (condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('Invalid DataQuality evidence')
  }
}

function concept (ref: Reference | undefined, name: string) {
  return ref?.type === 'ExternalReference' && ref.keys.length === 1 && ref.keys[0]!.type === 'GlobalReference' && ref.keys[0]!.value === namespace + name
}

function model (raw: Record<string, unknown>, id: string, companion: boolean): Element[] {
  check(raw.id === id && raw.modelType === 'Submodel' && (raw.kind === undefined || raw.kind === 'Instance'))
  check(concept(raw.semanticId as Reference | undefined, 'Submodel') === companion)
  const sm = jsonization.submodelFromJsonable(raw as jsonization.JsonValue).mustValue()
  check(verification.verify(sm).next().done && Array.isArray(raw.submodelElements) && raw.submodelElements.length > 0)
  return raw.submodelElements
}

function children (element: Element) {
  check(Array.isArray(element.value))
  return element.value
}

interface Entry {
  binding: string
  id: string
  path: string
  keys: Key[]
  snapshot: Element
}

/** Use only independently listed submodels. A reference never selects a URL. */
export function qualityEntries (companions: Map<string, Record<string, unknown>>) {
  const entries = new Map<string, Entry>()
  for (const [companion, raw] of companions) {
    for (const entry of model(raw, companion, true)) {
      check(entry.idShort && entry.modelType === collection && concept(entry.semanticId, 'Entry'))
      const members = children(entry)
      const target = members.find(child => child.idShort === 'Target')
      const snapshot = members.find(child => child.idShort === 'Snapshot')
      check(members.length === 2 && target?.modelType === 'ReferenceElement' && concept(target.semanticId, 'Target'))
      check(snapshot?.modelType === collection && concept(snapshot.semanticId, 'Snapshot'))
      const ref = target.value as Reference
      check(ref.type === 'ModelReference' && ref.keys[0]?.type === 'Submodel' && ref.keys.at(-1)?.type === 'Property')
      const id = ref.keys[0].value
      check(!companions.has(id))
      const keys = ref.keys.slice(1)
      let path = ''
      for (const [i, key] of keys.entries()) {
        check(i === keys.length - 1 || key.type === collection || key.type === list)
        if (keys[i - 1]?.type === list) {
          check(/^(?:0|[1-9]\d*)$/.test(key.value))
          path += '[' + key.value + ']'
        } else {
          check(verification.matchesIdShort(key.value))
          path += (i ? '.' : '') + key.value
        }
      }
      const address = resourceKey(id) + '/' + resourceKey(path)
      check(!entries.has(address))
      entries.set(address, { binding: resourceKey(companion) + '/' + entry.idShort, id, path, keys, snapshot })
    }
  }
  return entries
}

const instant = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{0,8}[1-9])?Z$/).refine(time => time !== '0001-01-01T00:00:00Z' && Number.isFinite(Date.parse(time)) && new Date(time).toISOString().slice(0, 19) === time.slice(0, 19))
const limit = z.string().regex(/^[1-9]\d{0,18}$/).refine(value => BigInt(value) <= 9_223_372_036_854_775_807n)
const flag = z.enum(['true', 'false'])
const quality = z.enum(['Good', 'Unknown', 'Uncertain', 'Bad'])
const input = z.strictObject({
  Quality: quality, ReceivedAt: instant.optional(), SourceTime: instant.optional(), ServerTime: instant.optional(),
  MaxSilenceNs: limit.optional(), MaxSourceAgeNs: limit.optional(),
})
const observation = z.strictObject({
  Quality: quality, Freshness: z.enum(['fresh', 'unknown', 'stale']),
  ReceivedAt: instant.optional(), SourceTime: instant.optional(), EvaluatedAt: instant.optional(),
  ValidUntil: instant.optional(), Inputs: z.array(input).min(1).max(64).optional(),
})
const record = z.strictObject({
  TargetSubmodel: z.string(), TargetPath: z.string(), ValueType: z.string(), PropertyCount: z.string(),
  PublishedAt: instant, SameValue: flag, Reason: z.string().min(1).optional(),
  Policy: z.strictObject({ RequireGood: flag, MaxInputSkewNs: limit.optional() }),
  Current: observation, LastUsable: observation, Pending: observation.optional(), Active: observation.optional(), Failed: observation.optional(),
  Written: observation.extend({ WrittenAt: instant, Value: z.string() }),
})
type Observation = z.infer<typeof observation>
type Snapshot = z.infer<typeof record>

function decode (snapshot: Element, valueType: string) {
  const encoder = new TextEncoder()
  check(encoder.encode(JSON.stringify(snapshot)).length <= 256 * 1024)
  let count = 0
  function group (parent: Element): Record<string, unknown> {
    check(parent.modelType === collection)
    const result: Record<string, unknown> = Object.create(null)
    for (const child of children(parent)) {
      const name = child.idShort
      check(name && !Object.hasOwn(result, name) && concept(child.semanticId, name))
      if (name === 'Inputs') {
        check(child.modelType === list && child.orderRelevant !== false && child.typeValueListElement === collection && concept(child.semanticIdListElement, 'Input'))
        result[name] = children(child).map(item => {
          check(item.idShort === undefined && concept(item.semanticId, 'Input'))
          return group(item)
        })
      } else if (child.modelType === collection) {
        result[name] = group(child)
      } else {
        check(child.modelType === 'Property' && child.valueId === undefined && typeof child.value === 'string')
        check(child.valueType === fieldType(name, valueType))
        result[name] = child.value
        count++
      }
    }
    return result
  }
  const root = group(snapshot)
  check(Object.keys(root).length === 1)
  const data = record.parse(root.Record)
  check(encoder.encode(data.Written.Value).length <= 65_536)
  check(data.PropertyCount === String(count - 1))
  return data
}

function fieldType (name: string, target: string) {
  if (name === 'Value') {
    return target
  }
  if (name === 'PropertyCount') {
    return 'xs:int'
  }
  if (name === 'RequireGood' || name === 'SameValue') {
    return 'xs:boolean'
  }
  if (name.endsWith('Ns')) {
    return 'xs:long'
  }
  return /(?:At|Time|Until)$/.test(name) ? 'xs:dateTime' : 'xs:string'
}

function observationClocks (o: Observation, s: Snapshot) {
  const inputs = o.Inputs ?? []
  const published = ns(s.PublishedAt)
  const decision = o.EvaluatedAt ? ns(o.EvaluatedAt) : published
  check(decision <= published)
  const rank = ['Good', 'Unknown', 'Uncertain', 'Bad']
  const worst = Math.max(...inputs.map(item => rank.indexOf(item.Quality)))
  check(o.Quality === (rank[worst] ?? 'Unknown'))
  const receipts = inputs.flatMap(item => item.ReceivedAt ? [ns(item.ReceivedAt)] : [])
  const times = inputs.flatMap(item => item.SourceTime ? [ns(item.SourceTime)] : [])
  function oldest (values: bigint[]) {
    if (values.length !== inputs.length) {
      return undefined
    }
    let first = values[0]
    for (const value of values) {
      if (first === undefined || value < first) {
        first = value
      }
    }
    return first
  }
  check(receipts.every(time => time <= decision))
  check(oldest(receipts) === (o.ReceivedAt && ns(o.ReceivedAt)) && oldest(times) === (o.SourceTime && ns(o.SourceTime)))

  return { published, decision, times, oldestSource: oldest(times), ...inputLimits(inputs) }
}

function inputLimits (inputs: NonNullable<Observation['Inputs']>) {
  let deadline: bigint | undefined
  let invalidClock = false
  let badSourceTime = false
  let covered = inputs.length > 0
  function constrain (at: bigint, duration: string) {
    const until = at + BigInt(duration)
    if (deadline === undefined || until < deadline) {
      deadline = until
    }
  }
  for (const item of inputs) {
    const receipt = item.ReceivedAt ? ns(item.ReceivedAt) : undefined
    const source = item.SourceTime ? ns(item.SourceTime) : undefined
    if (item.MaxSilenceNs && receipt !== undefined) {
      constrain(receipt, item.MaxSilenceNs)
    }
    if (item.MaxSourceAgeNs) {
      if (source !== undefined) {
        constrain(source, item.MaxSourceAgeNs)
      }
      badSourceTime ||= source === undefined || (receipt !== undefined && source > receipt)
      invalidClock ||= badSourceTime || receipt === undefined || receipt >= source! + BigInt(item.MaxSourceAgeNs)
    }
    invalidClock ||= Boolean(item.MaxSilenceNs && receipt === undefined)
    covered &&= Boolean(item.MaxSilenceNs || item.MaxSourceAgeNs)
  }
  return { deadline, invalidClock, badSourceTime, covered }
}

function validateObservation (o: Observation, s: Snapshot, reason?: string) {
  const { deadline, invalidClock, badSourceTime, covered, published, decision, times, oldestSource } = observationClocks(o, s)
  check(!o.ValidUntil || ns(o.ValidUntil) === deadline)
  if (o.Freshness === 'fresh') {
    check(covered && !invalidClock && deadline !== undefined && decision < deadline)
  }
  if (o.Freshness === 'stale') {
    check(reason && (badSourceTime || (deadline !== undefined && published >= deadline)))
  }
  if (o.Quality === 'Bad' || o.Quality === 'Uncertain') {
    return check(reason === 'rejectedQuality')
  }
  if (o.Freshness === 'stale') {
    return check(reason === 'stale')
  }
  if (reason === 'sourceFailure' || reason === 'missingInput') {
    return check(!o.ValidUntil && (reason === 'sourceFailure' || (!o.ReceivedAt && o.Freshness === 'unknown')))
  }
  check(!invalidClock && o.Freshness === (covered ? 'fresh' : 'unknown'))
  check((o.ValidUntil ? ns(o.ValidUntil) : undefined) === deadline && (deadline === undefined || !o.EvaluatedAt || decision < deadline))
  if (s.Policy.RequireGood === 'true' && o.Quality === 'Unknown') {
    return check(reason === 'missingQuality')
  }
  if (s.Policy.MaxInputSkewNs) {
    const first = oldestSource
    if (first === undefined) {
      return check(reason === 'missingTimestamp')
    }
    if (times.some(time => time > first + BigInt(s.Policy.MaxInputSkewNs!))) {
      return check(reason === 'inputSkew')
    }
  }
  check(reason ? ['waiting', 'noResult', 'evaluationError', 'sequenceBlocked'].includes(reason) : o.EvaluatedAt)
}

function validateHistory (s: Snapshot) {
  const last = s.LastUsable
  check(last.EvaluatedAt && (!s.Current.EvaluatedAt || ns(s.Current.EvaluatedAt) >= ns(last.EvaluatedAt)))
  // Schema order normalizes unordered collection members.
  check(s.Reason || JSON.stringify(s.Current) === JSON.stringify(last))
  validateObservation(s.Current, s, s.Reason)
  for (const item of [last, s.Written, s.Pending, s.Active, s.Failed]) {
    if (!item) {
      continue
    }
    check(item.EvaluatedAt && ns(item.EvaluatedAt) <= ns(last.EvaluatedAt))
    check(item.Inputs?.length === s.Current.Inputs?.length)
    for (const [i, value] of (item.Inputs ?? []).entries()) {
      const current = s.Current.Inputs![i]!
      check(value.MaxSilenceNs === current.MaxSilenceNs && value.MaxSourceAgeNs === current.MaxSourceAgeNs)
    }
    validateObservation(item, s)
  }
  check(ns(s.Written.WrittenAt) >= ns(s.Written.EvaluatedAt!) && ns(s.Written.WrittenAt) <= ns(s.PublishedAt))
}

export interface Evidence {
  value: string
  valueType: string
  observation: Observation
  writtenAt: string
  policy: Snapshot['Policy']
  reason?: string
  reportedStale: boolean
}

/** Resolve every concrete reference key, including positions below lists (AASd-128). */
export function readEvidence (entries: Map<string, Entry>, id: string, raw: Record<string, unknown>) {
  const roots = model(raw, id, false)
  const evidence = new Map<string, Evidence | 'inconsistent' | 'unknown'>()
  for (const [address, entry] of entries) {
    if (entry.id !== id) {
      continue
    }
    try {
      let parent: Element | undefined
      for (const key of entry.keys) {
        const members: Element[] = parent ? children(parent) : roots
        const child: Element | undefined = parent?.modelType === list ? members[Number(key.value)] : members.find(el => el.idShort === key.value)
        check(child?.modelType === key.type)
        parent = child
      }
      check(parent?.valueType && typeof parent.value === 'string')
      const s = decode(entry.snapshot, parent.valueType)
      check(s.TargetSubmodel === id && s.TargetPath === entry.path && s.ValueType === parent.valueType)
      validateHistory(s)
      const observation = s.SameValue === 'true' ? s.LastUsable : s.Written
      evidence.set(address, parent.value === s.Written.Value
        ? {
            value: s.Written.Value, valueType: s.ValueType, observation, writtenAt: s.Written.WrittenAt,
            reason: s.Reason, policy: s.Policy,
            reportedStale: s.Current.Freshness === 'stale' && !!observation.ValidUntil && ns(s.PublishedAt) >= ns(observation.ValidUntil),
          }
        : 'inconsistent')
    } catch {
      evidence.set(address, 'unknown')
    }
  }
  return evidence
}
