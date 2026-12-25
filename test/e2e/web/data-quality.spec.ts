// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AddressInfo } from 'node:net'
import { createServer } from 'node:http'
import { expect, test } from '@playwright/test'
import demo from '../../../test-setup/fixtures/open/studio-asset-interfaces.json' with { type: 'json' }
import example from '../../ui/fixtures/data-quality.json' with { type: 'json' }
import { clickInFrame, key, signIn, studioApi } from './support'

test('keeps readings, source failures, output decisions and snapshot expiry separate', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const api = await studioApi(page)
  const before = await (await api.get('/me/preferences')).json()
  const shell = demo.assetAdministrationShells[0]!
  const aimc = 'urn:studio:test:sm:asset-interfaces:aimc'
  const target = example.submodels[1]!
  const neighbors = ['Left', 'Right'].map(idShort => ({ ...target, id: 'urn:example:' + idShort, idShort }))
  const submodels = [...example.submodels, ...neighbors]
  const meter = {
    ...shell, id: 'urn:example:meter', idShort: 'Meter',
    submodels: submodels.map(sm => ({ type: 'ModelReference', keys: [{ type: 'Submodel', value: sm.id }] })),
  }
  const pages = new Map<string, unknown>()
  for (const aas of [shell, meter]) {
    const path = '/shells/' + key(aas.id)
    pages.set(path, aas)
    pages.set(path + '/submodel-refs', { result: aas.submodels, paging_metadata: {} })
  }
  pages.set('/shells', { result: [shell, meter], paging_metadata: {} })
  pages.set('/concept-descriptions', { result: [], paging_metadata: {} })
  for (const sm of [...submodels, ...demo.submodels]) {
    const path = '/submodels/' + key(sm.id)
    pages.set(path, sm)
    const { submodelElements: _, ...metadata } = sm
    pages.set(path + '/$metadata', metadata)
  }
  for (const neighbor of neighbors) {
    pages.set('/submodels/' + key(neighbor.id) + '/submodel-elements/Channels%5B0%5D.Reading', {
      modelType: 'Property', idShort: 'Reading', valueType: 'xs:double', value: '22',
    })
  }
  const at = '2026-01-01T12:00:00Z'
  const reading = { value: 1830.5, at, receivedAt: at }
  const output = { quality: 'Unknown', dependencies: 'direct', inputs: ['power_total'], receivedAt: at }
  const plan = { state: 'running', id: aimc + '#0', sourceValues: { power_total: reading } }
  function report (mapping: unknown) {
    pages.set('/mappings', { mappings: [mapping] })
  }
  report({
    ...plan,
    sourceFreshness: { power_total: { age: '7s', limit: '5s', reason: 'silence', since: '2026-01-01T12:00:05Z' } },
    outputs: { power_total: { ...output, freshness: 'stale', reason: 'stale', writtenAt: at } },
  })
  const server = createServer((request, response) => {
    const body = pages.get(request.url!.split('?', 1)[0]!)
    response.writeHead(typeof body === 'number' ? body : (body ? 200 : 404), { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body ?? {}))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  let id: string | undefined
  try {
    const created = await api.post('/infrastructures', {
      name: 'Data quality ' + (server.address() as AddressInfo).port,
      template: 'mono-all', endpoints: [{ type: 'aasEnvironment', url }], listSource: 'repository',
      security: { mode: 'unsecured' }, allowPrivateNetwork: true,
      connections: [{
        key: 'datalink', type: 'http', url, auth: { scheme: 'none' }, allowPrivateNetwork: true,
        apps: [{ app: 'org.eclipse.basyx.studio.asset-interfaces', connection: 'datalink' }],
      }],
    })
    expect(created.status(), await created.text()).toBe(201)
    id = (await created.json()).id
    expect((await api.put('/me/preferences', { ...before, autoRefresh: true, refreshIntervalSeconds: 1 })).ok()).toBe(true)
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:07Z'))
    await page.goto(`/targets/${id}/shells/${key(shell.id)}?submodel=${key(aimc)}&mode=visualization`)
    const frame = page.locator('iframe[title="App: Asset Interfaces Mapping"]').first()
    const app = frame.contentFrame()
    await clickInFrame(frame, app.locator('[data-test="mapping"] button.v-expansion-panel-title').first())
    const source = app.locator('[data-test="source-observation"]')
    const decision = app.locator('[data-test="output-observation"]')
    await expect(app.locator('[data-test="status-state"]')).toContainText('running')
    await expect(source).toContainText('silence')
    await expect(source).toContainText('Limit · 5s')
    await expect(decision).toContainText('Blocked · stale')

    report({ ...plan, sourceFailures: { power_total: { at, error: 'late sample', severity: 'Bad', statusCode: 2_147_483_648, sourceTimestamp: '2025-12-31T23:00:00Z', serverTimestamp: at } } })
    await expect(app.locator('[data-test="source-failure"]')).toContainText('Bad · 0x80000000')
    await expect(source).toContainText('1830.5')
    await expect(source).not.toContainText('2025-12-31')

    const later = '2026-01-01T12:00:07Z'
    report({ ...plan, sourceValues: { power_total: { ...reading, at: later, receivedAt: later } }, outputs: { power_total: { ...output, receivedAt: later, freshness: 'fresh', evaluatedAt: later } } })
    await expect(decision).toContainText('Fresh at evaluation')
    await expect(source).toContainText('1830.5')
    await expect(app.locator('[data-test="source-failure"]')).toHaveCount(0)
    report({
      ...plan, sources: 2,
      sourceFreshness: { energy: { age: '7s', limit: '5s', reason: 'silence', since: '2026-01-01T12:00:05Z' } },
      outputs: { power_total: { ...output, dependencies: 'all', freshness: 'fresh', evaluatedAt: later } },
    })
    await expect(decision).toContainText('all')
    await expect(decision).not.toContainText('Fresh at evaluation')
    const sent = {
      outputs: { power_total: { ...output, receivedAt: later, freshness: 'fresh', evaluatedAt: later, writtenAt: later } },
      sinkValues: { power_total: reading },
      deviceSinks: { power_total: { binding: 'mqtt', target: 'mqtt://meter.example', result: 'sent' } },
    }
    report({ ...plan, ...sent, sourceValues: { power_total: { ...reading, severity: 'Bad' } } })
    await expect(app.locator('[data-test="status-sink"]')).toContainText('Sent')
    await expect(decision).not.toContainText('Written')
    await expect(decision).not.toContainText('Fresh at evaluation')
    const counter = { ...reading, at: '2026-01-01T13:00:00+01:00', value: 42_949_672_952 }
    report({
      ...plan, sources: 3,
      sourceValues: { constructor: counter },
      sourceFreshness: { B: { age: '7s', limit: '5s', reason: 'silence', since: '2026-01-01T12:00:05Z' } },
      sourceFailures: { C: { at, error: 'sensor offline' } },
      outputs: { constructor: { ...output, inputs: ['constructor'], freshness: 'fresh', evaluatedAt: at, writtenAt: at } },
      sinkValues: { constructor: counter },
    })
    const named = source.filter({ hasText: 'constructor' })
    await expect(named).toContainText('42949672952')
    await expect(named).toContainText('Runner · ' + at)
    await expect(named).not.toContainText('Stale')
    await expect(app.locator('[data-test="source-failure"]')).toContainText('sensor offline')
    await expect(decision).toContainText('Fresh at evaluation')
    await expect(decision).toContainText('42949672952')
    pages.delete('/mappings')
    await expect(app.locator('[data-test="status-problem"]')).toBeVisible()
    await expect(decision).toHaveCount(0)
    report({ id: plan.id, state: 'running' })
    await expect(app.getByText('No freshness or quality data reported')).toBeVisible()

    await page.clock.setFixedTime(new Date(at))
    await page.goto(`/targets/${id}/shells/${key(meter.id)}?tab=overview`)
    const evidence = page.locator('[data-test="overview-observation"]')
    await expect(evidence).toContainText('Snapshot validity unverified')
    await expect(evidence).toContainText('Reading freshness unknown')
    await page.clock.setFixedTime(new Date('2026-01-01T12:00:05Z'))
    await expect(evidence).toContainText('Stale snapshot (local clock)')
    const companion = example.submodels[0]!
    const path = '/submodels/' + key(companion.id)
    pages.set(path, JSON.parse(JSON.stringify(companion).replace('"32"', '"31"')))
    await expect(evidence).toContainText('Snapshot unknown')
    await expect(evidence).not.toContainText('MaxSilence')
    pages.set(path, companion)
    await expect(evidence).toContainText('Stale snapshot')
    pages.set(path, { ...companion, submodelElements: companion.submodelElements.slice(0, 1) })
    await expect(evidence).toContainText('Snapshot unknown')
    const card = page.locator('[data-test="overview-widget-live"]')
    await expect(card).toContainText('22')
    pages.set(path, companion)
    await expect(evidence).toContainText('Stale snapshot')
    const scalar = '/submodels/' + key(example.submodels[1]!.id)
    pages.set(scalar, 503)
    await expect(evidence).toContainText('Snapshot unknown')
    await expect(card).toContainText('22')
    pages.set(scalar, example.submodels[1])
    await expect(evidence).toContainText('Stale snapshot')
    // A failed target between two healthy ones must not suppress either expiry warning.
    const extra = neighbors.map(sm => ({
      ...JSON.parse(JSON.stringify(companion.submodelElements[1]).replaceAll(target.id, sm.id)), idShort: sm.idShort,
    }))
    pages.set(path, { ...companion, submodelElements: [extra[0], ...companion.submodelElements, extra[1]] })
    const stale = evidence.filter({ hasText: 'Stale snapshot' })
    await expect(stale).toHaveCount(3)
    pages.set(scalar, 503)
    await expect(evidence.filter({ hasText: 'Snapshot unknown' })).toHaveCount(1)
    await expect(stale).toHaveCount(2)
    pages.set(scalar, 403)
    await expect(evidence).toHaveCount(2)
    await expect(stale).toHaveCount(2)

    await card.getByRole('button', { name: 'Pin to Overview' }).first().click()
    const pin = page.locator('[data-test="overview-widget-pin"]')
    await expect(pin).toContainText('Stale snapshot')
    pages.set(path, 503)
    await expect(pin).toContainText('Snapshot unknown')
    await page.getByRole('button', { name: /Search shells, elements, targets/ }).click()
    await page.getByText('Turn auto-refresh on or off').click()
    await expect(card).toHaveCount(0)
    await expect(pin).toContainText('Reading freshness unknown')
    await expect(pin).toContainText('Snapshot unknown')
    await expect(pin.locator('[data-test="overview-pin-value"]')).toHaveText('22')
  } finally {
    await page.goto('/')
    await api.put('/me/preferences', before)
    if (id) {
      await api.delete('/infrastructures/' + id)
    }
    server.close()
  }
})
