// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AppContext, JsonObject } from '@basyx/studio-sdk'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createTestStudio, memoryAas, testContext } from '@basyx/studio-sdk/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { matchesQuery, useAutoRefresh } from '../../apps/asset-interfaces/ui/src/context'
import { createCatalog } from '../../apps/asset-interfaces/ui/src/editor/catalog'
import { changedItems } from '../../apps/asset-interfaces/ui/src/editor/changes'
import { readAid } from '../../apps/asset-interfaces/ui/src/model/aid'
import { readAimc } from '../../apps/asset-interfaces/ui/src/model/aimc'
import { formatNodeId, hrefOfNodeId, nodeIdOfHref, nodeIdProblem, parseNodeId } from '../../apps/asset-interfaces/ui/src/model/opcua'
import { elementAt } from '../../apps/asset-interfaces/ui/src/model/references'
import { resolveReferences, valueSubmodels } from '../../apps/asset-interfaces/ui/src/model/resolve'
import { validateAid } from '../../apps/asset-interfaces/ui/src/model/validate'
import { containingPath } from '../../apps/asset-interfaces/ui/src/reveal'

// The OPC UA form's node IDs, and what keeps the app usable in every
// locale and without a mouse: the same texts in all seven languages, every
// text the templates ask for, icon buttons with a name, rows reachable with
// the keyboard.

const source = new URL('../../apps/asset-interfaces/ui/src/', import.meta.url).pathname

describe('OPC UA node IDs', () => {
  it('reads and writes the forms OPC UA uses', () => {
    expect(parseNodeId('ns=2;s=Device.Temperature')).toEqual({ namespace: '2', type: 's', identifier: 'Device.Temperature' })
    expect(parseNodeId('i=2258')).toEqual({ namespace: '', type: 'i', identifier: '2258' })
    expect(parseNodeId('nsu=http://example.com/UA/;s=A;B')).toEqual({ namespace: 'http://example.com/UA/', type: 's', identifier: 'A;B' })
    expect(parseNodeId(' ns=2;i=2258 ')).toEqual({ namespace: '2', type: 'i', identifier: '2258' })
    expect(parseNodeId('ns=2;s=Temperature ')?.identifier).toBe('Temperature ')
    expect(parseNodeId('ns=1;i=abc')).toBeUndefined()
    expect(parseNodeId('Temperature')).toBeUndefined()
    expect(formatNodeId({ namespace: '0', type: 'i', identifier: '85' })).toBe('i=85')
    expect(formatNodeId({ namespace: 'urn:x', type: 'g', identifier: '72962b91-fa75-4ae6-8d28-b404dc7daf63' })).toBe('nsu=urn:x;g=72962b91-fa75-4ae6-8d28-b404dc7daf63')
    expect(nodeIdProblem({ namespace: '', type: 'g', identifier: 'x' })).toBe('guid')
  })

  it('writes node IDs into hrefs so that they read back as they were', () => {
    for (const identifier of ['a&b%c d#e', 'Level%', '100%25', 'Temperature ', ' Pressure']) {
      const node = { namespace: '2', type: 's' as const, identifier }
      expect(nodeIdOfHref(hrefOfNodeId(node))).toEqual(node)
    }
    expect(hrefOfNodeId({ namespace: '2', type: 's', identifier: 'a&b' })).toBe('?id=ns=2;s=a%26b')
  })

  it('finds the node ID in an href and keeps the rest of the href', () => {
    expect(nodeIdOfHref('?id=ns=2;s=Temperature')).toEqual({ namespace: '2', type: 's', identifier: 'Temperature' })
    expect(nodeIdOfHref('/?id=ns%3D3%3Bi%3D1001')).toEqual({ namespace: '3', type: 'i', identifier: '1001' })
    expect(nodeIdOfHref('Temperature')).toBeUndefined()
    const node = { namespace: '4', type: 's' as const, identifier: 'Speed' }
    expect(hrefOfNodeId(node)).toBe('?id=ns=4;s=Speed')
    expect(hrefOfNodeId(node, '/?id=ns=2;s=Old&mode=read')).toBe('/?id=ns=4;s=Speed&mode=read')
  })

  it('warns about an OPC UA address that is no node ID', () => {
    const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
    const submodel = structuredClone(demo.submodels.find(item => item.idShort === 'AssetInterfacesDescription')!)
    expect(validateAid(readAid(submodel)).filter(finding => finding.code === 'opcuaNodeId')).toEqual([])
    // Turn the OPC UA property's href into a plain name.
    const text = JSON.stringify(submodel).replace(/"\?id=ns=[^"]*"/, '"Temperature"')
    expect(validateAid(readAid(JSON.parse(text) as JsonObject)).filter(finding => finding.code === 'opcuaNodeId')).toHaveLength(1)
  })
})

describe('translations', () => {
  const locales = ['en', 'de', 'fr', 'es', 'nl', 'ja', 'zh-Hans']
  const texts = Object.fromEntries(locales.map(locale => [locale, JSON.parse(readFileSync(join(source, 'locales', `${locale}.json`), 'utf8')) as JsonObject]))
  const flat = (value: JsonObject, prefix = ''): Map<string, string> => new Map(Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'object' && child !== null ? [...flat(child as JsonObject, `${prefix}${key}.`)] : [[`${prefix}${key}`, String(child)]]))
  const english = flat(texts.en!)

  it('has every text in every locale, with the same placeholders', () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).toSorted()
    for (const locale of locales) {
      const translated = flat(texts[locale]!)
      expect([...translated.keys()].toSorted(), locale).toEqual([...english.keys()].toSorted())
      for (const [key, text] of english) {
        expect(placeholders(translated.get(key)!), `${locale} ${key}`).toEqual(placeholders(text))
      }
    }
  })

  const files = (directory: string): string[] => readdirSync(directory).flatMap(name => {
    const path = join(directory, name)
    return statSync(path).isDirectory() ? files(path) : (/\.(?:vue|ts)$/.test(name) ? [path] : [])
  })

  it('has the texts the templates and scripts ask for', () => {
    const missing = files(source).flatMap(file => [...readFileSync(file, 'utf8').matchAll(/\bt\('([\w.]+)'/g)]
      .map(match => match[1]!)
      .filter(key => !english.has(key))
      .map(key => `${file.slice(source.length)}: ${key}`))
    expect(missing).toEqual([])
  })

  it('has no text that nothing asks for', () => {
    const code = files(source).map(file => readFileSync(file, 'utf8')).join('\n')
    // Keys put together in code (`blocks.op.${op}`) are used by their prefix.
    const prefixes = [...code.matchAll(/`([\w.]+\.)\$\{/g)].map(match => match[1]!)
    const unused = [...english.keys()].filter(key => !new RegExp(`['"\`]${key.replaceAll('.', String.raw`\.`)}['"\`]`).test(code) && !prefixes.some(prefix => key.startsWith(prefix)))
    expect(unused).toEqual([])
  })
})

describe('accessibility', () => {
  const templates = readdirSync(source, { recursive: true, encoding: 'utf8' })
    .filter(name => name.endsWith('.vue'))
    .map(name => {
      const text = readFileSync(join(source, name), 'utf8')
      return { name, template: text.slice(0, text.indexOf('<script')) }
    })

  it('names every button that shows only an icon', () => {
    const unnamed = templates.flatMap(({ name, template }) => [...template.matchAll(/<v-btn[\w-]*\b([^>]*?)\/?>/g)]
      .map(match => match[1]!)
      .filter(attributes => /\s:?icon=/.test(attributes) && !/aria-label|\s:?text=/.test(attributes))
      .map(attributes => `${name}: ${attributes.replaceAll(/\s+/g, ' ').trim()}`))
    expect(unnamed).toEqual([])
  })

  it('lets screen readers see every icon that carries a label', () => {
    // Vuetify hides an icon that is not clickable from them, its label too.
    const hidden = templates.flatMap(({ name, template }) => [...template.matchAll(/<v-icon\b([^>]*?)\/?>/g)]
      .map(match => match[1]!)
      .filter(attributes => /\s:?aria-label=/.test(attributes) && !(attributes.includes('aria-hidden="false"') && attributes.includes('role="img"')))
      .map(attributes => `${name}: ${attributes.replaceAll(/\s+/g, ' ').trim()}`))
    expect(hidden).toEqual([])
  })

  it('lets the keyboard reach every row that a click selects', () => {
    const rows = templates.flatMap(({ name, template }) => [...template.matchAll(/<tr\b([^>]*)>/g)]
      .map(match => match[1]!)
      .filter(attributes => attributes.includes('@click') && !(attributes.includes('tabindex="0"') && attributes.includes('@keydown.enter')))
      .map(() => name))
    expect(rows).toEqual([])
  })
})

describe('the list\'s search', () => {
  it('matches any of an item\'s texts, and everything without a search', () => {
    expect(matchesQuery('', 'PM-200 REST API')).toBe(true)
    expect(matchesQuery('rest', 'PM-200 REST API', 'http')).toBe(true)
    expect(matchesQuery('modbus', 'PM-200 MQTT', undefined, 'MQTT')).toBe(false)
  })
})

describe('unsaved changes by item', () => {
  it('lists what was added, changed and removed, matched by key', () => {
    const saved = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }]
    const draft = [{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'd', v: 1 }]
    expect(changedItems(saved, draft, item => item.id, item => item.id.toUpperCase())).toEqual([
      { key: 'b', title: 'B', state: 'changed' },
      { key: 'd', title: 'D', state: 'added' },
      { key: 'c', title: 'C', state: 'removed' },
    ])
    expect(changedItems(saved, saved, item => item.id, item => item.id)).toEqual([])
  })
})

describe('showing a finding', () => {
  it('finds the row or panel a finding\'s path is in', () => {
    const rows = ['HTTP', 'HTTP.InteractionMetadata.properties.Power', 'MappingConfigurations[0]', 'MappingConfigurations[0].Sources[1]', undefined]
    expect(containingPath('HTTP.InteractionMetadata.properties.Power.forms.href', rows)).toBe('HTTP.InteractionMetadata.properties.Power')
    expect(containingPath('HTTP.title', rows)).toBe('HTTP')
    expect(containingPath('HTTPS', rows)).toBeUndefined()
    expect(containingPath('MappingConfigurations[0].Sources[1].SourceId', rows)).toBe('MappingConfigurations[0].Sources[1]')
    expect(containingPath('MappingConfigurations[0].Sources[10]', rows)).toBe('MappingConfigurations[0]')
  })
})

describe('auto-refresh (ADR 0061)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reads again at Studio\'s interval while it is on, and stops when it is off or the scope ends', async () => {
    vi.useFakeTimers()
    const context = ref<AppContext>(testContext())
    const refresh = vi.fn(async () => undefined)
    const scope = effectScope()
    scope.run(() => useAutoRefresh(context, refresh))

    await vi.advanceTimersByTimeAsync(20_000)
    expect(refresh).not.toHaveBeenCalled()

    context.value = { ...context.value, refreshSeconds: 5 }
    await nextTick()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(refresh).toHaveBeenCalledTimes(2)

    // Covered by a full-screen dialog: no reads.
    context.value = { ...context.value, fullscreenOpen: true }
    await vi.advanceTimersByTimeAsync(10_000)
    expect(refresh).toHaveBeenCalledTimes(2)

    context.value = { ...context.value, fullscreenOpen: false, refreshSeconds: undefined }
    await nextTick()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(refresh).toHaveBeenCalledTimes(2)

    context.value = { ...context.value, refreshSeconds: 1 }
    await nextTick()
    await vi.advanceTimersByTimeAsync(1000)
    expect(refresh).toHaveBeenCalledTimes(3)
    scope.stop()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it('skips a turn while the last read still runs', async () => {
    vi.useFakeTimers()
    const context = ref<AppContext>(testContext({ refreshSeconds: 1 }))
    let finish = () => {}
    const refresh = vi.fn(() => new Promise<void>(resolve => (finish = resolve)))
    const scope = effectScope()
    scope.run(() => useAutoRefresh(context, refresh))
    await vi.advanceTimersByTimeAsync(3000)
    expect(refresh).toHaveBeenCalledTimes(1)
    finish()
    await vi.advanceTimersByTimeAsync(1000)
    expect(refresh).toHaveBeenCalledTimes(2)
    scope.stop()
  })

  it('reads the submodels of AAS sources and targets again, not the AID', async () => {
    const demo = JSON.parse(readFileSync(new URL('../../test-setup/fixtures/open/studio-asset-interfaces.json', import.meta.url), 'utf8')) as { submodels: JsonObject[] }
    const aimc = readAimc(demo.submodels.find(item => item.idShort === 'AssetInterfacesMappingConfiguration')!)
    const references = aimc.configurations.flatMap(configuration => [...configuration.sources, ...configuration.sinks].map(entry => entry.reference))
    const resolved = await resolveReferences(references, async id => demo.submodels.find(item => item.id === id) ?? null)
    const paths = valueSubmodels(resolved)
    expect([...paths.keys()]).toEqual(['urn:studio:test:sm:asset-interfaces:operational-data'])
    expect(paths.get('urn:studio:test:sm:asset-interfaces:operational-data')).toContain('Power.Total')
  })

  describe('reading values again', () => {
    const submodelId = 'urn:test:sm:values'
    const property = (idShort: string, value: string) => ({ modelType: 'Property', idShort, valueType: 'xs:double', value })
    function setup (failing = false) {
      const aas = memoryAas({ submodels: [{ modelType: 'Submodel', id: submodelId, idShort: 'Values', submodelElements: [property('A', '1'), property('B', '2'), { modelType: 'SubmodelElementCollection', idShort: 'C', value: [property('D', '3')] }] }] })
      const fail = { now: failing }
      const handlers = { ...aas.handlers }
      for (const method of ['studio.aas.getSubmodel', 'studio.aas.getElement'] as const) {
        const handler = aas.handlers[method]!
        handlers[method] = (async (params: never, studio: never) => {
          if (fail.now) {
            throw new Error('The repository did not answer.')
          }
          return (handler as (params: never, studio: never) => unknown)(params, studio)
        }) as never
      }
      const studio = createTestStudio({ handlers })
      const catalog = createCatalog(studio.client)
      const values = aas.submodels[0]!.submodelElements as JsonObject[]
      const valueOf = async (path: string) => {
        const submodel = await catalog.submodel(submodelId)
        return submodel ? elementAt(submodel, path)?.value : null
      }
      return { aas, studio, catalog, values, fail, valueOf }
    }

    it('reads a few elements one by one and many as the whole submodel', async () => {
      const { studio, catalog, values, valueOf } = setup()
      await catalog.submodel(submodelId)
      values[0]!.value = '10'
      ;(values[2]!.value as JsonObject[])[0]!.value = '30'
      const before = studio.calls.length
      await catalog.refresh(submodelId, ['A', 'C.D'])
      expect(studio.calls.slice(before).map(call => call.method)).toEqual(['studio.aas.getElement', 'studio.aas.getElement'])
      expect(await valueOf('A')).toBe('10')
      expect(await valueOf('C.D')).toBe('30')
      expect(await valueOf('B')).toBe('2')

      const many = studio.calls.length
      await catalog.refresh(submodelId, ['A', 'B', 'C', 'C.D', 'A', 'B'])
      expect(studio.calls.slice(many).map(call => call.method)).toEqual(['studio.aas.getSubmodel'])
    })

    it('keeps what was read when a read fails, and forgets an element or submodel that is gone', async () => {
      const { aas, catalog, values, fail, valueOf } = setup()
      await catalog.submodel(submodelId)
      values[0]!.value = '10'
      fail.now = true
      await catalog.refresh(submodelId, ['A'])
      expect(await valueOf('A')).toBe('1')

      fail.now = false
      values.splice(0, 1)
      await catalog.refresh(submodelId, ['A'])
      expect(await catalog.submodel(submodelId)).not.toBeNull()
      expect(await valueOf('A')).toBeUndefined()

      aas.submodels.splice(0, 1)
      await catalog.refresh(submodelId, ['B'])
      expect(await catalog.submodel(submodelId)).toBeNull()
    })
  })
})
