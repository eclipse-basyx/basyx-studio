// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { readable } from '../../apps/asset-interfaces/ui/src/datalink'
import { readAid, termValue } from '../../apps/asset-interfaces/ui/src/model/aid'
import { addInterface, addProperty, setFormFields, setInterfaceField } from '../../apps/asset-interfaces/ui/src/model/aid-edit'
import { sparkplugContentType } from '../../apps/asset-interfaces/ui/src/model/bindings'
import { importThingDescription, toThingDescription } from '../../apps/asset-interfaces/ui/src/model/td'
import { newAidSubmodel } from '../../apps/asset-interfaces/ui/src/model/templates'
import { deviceSinkProblems, validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'

function device (operation = 'subscribe', topic = 'spBv1.0/plant/DDATA/edge/boiler') {
  const aid = newAidSubmodel('urn:test:aid')
  const item = addInterface(aid, 'mqtt', 'Heating', 'mqtt://broker')
  const path = addProperty(aid, item, 'RoomTemperature', { type: 'number' }, {
    contentType: sparkplugContentType, href: topic, terms: { mqv_controlPacket: operation, sparkplug_metric: 'Room/Temp' },
  })
  return { aid, item, path, read: () => readAid(aid).interfaces[0]! }
}

describe('Sparkplug B MQTT forms', () => {
  it('round-trips an extension on the form and accepts the endpoint content type', () => {
    const { aid, item, path, read } = device()
    expect(termValue(read().properties[0]!.form!.terms, 'sparkplug_metric')).toBe('Room/Temp')
    expect(readable(read(), path)).toBe(true)
    setInterfaceField(aid, item, 'contentType', sparkplugContentType)
    setFormFields(aid, path, { contentType: undefined })
    expect(readable(read(), path)).toBe(true)
    expect(validateAid(readAid(aid))).toEqual([])
    setFormFields(aid, path, { terms: { sparkplug_metric: undefined } })
    expect(validateAid(readAid(aid)).map(entry => entry.code)).toContain('sparkplugMetric')
    expect(readable(read(), path)).toBe(false)
  })

  it('recognizes a tcp broker without explicit MQTT terms', () => {
    const { aid, item, path, read } = device()
    setInterfaceField(aid, item, 'base', 'tcp://broker')
    addProperty(aid, item, 'Ambient', { type: 'number' }, { href: 'ambient', contentType: 'application/json' })
    setFormFields(aid, path, { terms: { mqv_controlPacket: undefined } })
    const imported = newAidSubmodel('urn:test:import')
    importThingDescription(imported, toThingDescription(read()))
    const { interfaces } = readAid(imported)
    expect(interfaces).toHaveLength(1)
    const copy = interfaces[0]!
    expect(copy.binding).toBe('mqtt')
    expect(copy.base).toBe('tcp://broker')
    expect(copy.properties).toHaveLength(2)
    const metric = copy.properties.find(property => property.idShort === 'RoomTemperature')!
    expect(termValue(metric.form!.terms, 'sparkplug_metric')).toBe('Room/Temp')
    expect(readable(copy, metric.path)).toBe(true)
  })

  it.each(['form', 'endpoint'])('preserves the metric and %s content type through a Thing Description', at => {
    const { aid, item, path, read } = device()
    if (at === 'endpoint') {
      setInterfaceField(aid, item, 'contentType', sparkplugContentType)
      setFormFields(aid, path, { contentType: undefined })
    }
    const imported = newAidSubmodel('urn:test:import')
    importThingDescription(imported, toThingDescription(read()))
    const copy = readAid(imported).interfaces[0]!
    const property = copy.properties[0]!
    expect(property.form!.contentType).toBe(sparkplugContentType)
    expect(termValue(property.form!.terms, 'sparkplug_metric')).toBe('Room/Temp')
    expect(readable(copy, property.path)).toBe(true)
  })

  it('accepts a broker with TLS, whose absolute hrefs keep TLS', () => {
    const problems = (base: string, operation: string, topic: string) => {
      const { aid, item, path, read } = device(operation, topic)
      setInterfaceField(aid, item, 'base', base)
      if (operation === 'publish') {
        return deviceSinkProblems(read(), read().properties[0]!)
      }
      return readable(read(), path) ? [] : ['sparkplugTopic']
    }
    expect(problems('mqtts://broker', 'subscribe', 'spBv1.0/plant/DDATA/edge/boiler')).toEqual([])
    expect(problems('mqtts://broker', 'subscribe', 'mqtts://broker:8883/spBv1.0/plant/DDATA/edge/boiler')).toEqual([])
    expect(problems('mqtts://broker', 'publish', 'spBv1.0/plant/DCMD/edge/boiler')).toEqual([])
    expect(problems('mqtts://broker', 'subscribe', 'mqtt://broker:8883/spBv1.0/plant/DDATA/edge/boiler')).toEqual(['sparkplugTopic'])
    expect(problems('mqtt://broker:8883', 'subscribe', 'mqtts://broker/spBv1.0/plant/DDATA/edge/boiler')).toEqual(['sparkplugTopic'])
  })

  it('keeps literal dot levels in absolute MQTT topics', () => {
    const { read, path } = device('subscribe', 'mqtt://broker/spBv1.0/plant/DDATA/./boiler')
    expect(readable(read(), path)).toBe(true)
  })

  it.each(['mqtt://broker/spBv1.0/plant/DDATA/edge/./boiler', 'mqtt://broker/spBv1.0/plant/DDATA/edge/boiler%00', 'spBv1.0/plant/DCMD/edge/boiler', 'spBv1.0/plant/DDATA/edge', 'spBv1.0/+/DDATA/edge/boiler', 'mqtt://other/spBv1.0/g/DDATA/n/d'])('rejects source %s', topic => {
    const { read, path } = device('subscribe', topic)
    expect(readable(read(), path)).toBe(false)
  })

  it('accepts a DCMD publish only as a target with QoS 0 and retain off', () => {
    const { aid, path, read } = device('publish', 'tcp://broker:1883/spBv1.0/plant/DCMD/edge/boiler')
    const problems = () => deviceSinkProblems(read(), read().properties[0]!)
    expect(problems()).toEqual([])
    expect(readable(read(), path)).toBe(false)
    setFormFields(aid, path, { terms: { mqv_qos: '1' } })
    expect(problems()).toContain('sparkplugTopic')
    setFormFields(aid, path, { terms: { mqv_qos: '0', mqv_retain: 'true' } })
    expect(problems()).toContain('sparkplugTopic')
  })
})
