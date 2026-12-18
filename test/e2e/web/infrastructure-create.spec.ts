// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { noCapabilities } from '../../../shared/contract/target'
import { signIn } from './support'

test('creates an infrastructure with a client certificate and an InfluxDB connection', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const url = 'https://aas.example.org'
  // Discovery cannot use the certificate that is supplied in the next step.
  await page.route('**/infrastructures/detect', route => route.fulfill({ json: {
    url, reachable: false, error: 'Client certificate required', latencyMs: null, services: [], template: null,
    endpoints: [], announced: { history: false, changeFeed: false, rebac: false }, privateNetwork: false, signIn: false,
  } }))
  await page.route('**/app-installations', route => route.fulfill({ json: { items: [{
    appId: 'org.example.metrics', title: { en: 'Metrics app' }, connections: [], settingValues: {},
    settings: [{ key: 'site', title: { en: 'Site name' }, type: 'string', scope: 'infrastructure', default: null }],
  }] } }))
  const submitted: unknown[] = []
  const release = Promise.withResolvers<undefined>()
  const created = {
    id: 'fixture-plant', name: 'Plant', kind: 'live', description: null, securityMode: 'unsecured',
    authenticationState: 'not_required', capabilities: noCapabilities, workspace: null, registrySync: null,
  }
  await page.route('**/studio/v1/targets', async route => {
    const response = await route.fetch()
    const { items } = await response.json()
    return route.fulfill({ json: { items: submitted.length === 2 ? [...items, created] : items } })
  })
  await page.route('**/infrastructures', async route => {
    if (route.request().method() !== 'POST') {
      return route.continue()
    }
    submitted.push(route.request().postDataJSON())
    if (submitted.length === 1) {
      return route.fulfill({ status: 400, json: {
        type: 'about:blank', title: 'Invalid request', status: 400, code: 'invalid_request', requestId: 'test',
        retryable: false, violations: [{ path: 'clientCertificate', message: 'wrong passphrase' }],
      } })
    }
    await release.promise
    return route.fulfill({ status: 201, json: { id: created.id, name: created.name } })
  })

  await page.getByText('Add infrastructure', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Where does it run?').fill(url)
  await dialog.getByRole('button', { name: 'Registry and identifier settings' }).click()
  await dialog.getByRole('button', { name: 'From the repository' }).click()
  const prefix = dialog.getByLabel('IRI prefix')
  await prefix.fill('')
  await dialog.getByRole('button', { name: 'Registry and identifier settings' }).click()
  await expect(prefix).toBeHidden()
  await dialog.getByRole('button', { name: 'Continue to access' }).click()
  await expect(prefix).toBeVisible()
  await expect(dialog.getByText('Required', { exact: true })).toBeVisible()
  await prefix.fill('https://plant.example.org/ids/')
  await dialog.getByRole('button', { name: 'Continue to access' }).click()
  await dialog.getByLabel('Certificate bundle reference', { exact: true }).fill('file:/run/secrets/plant.p12')
  await dialog.getByLabel('Passphrase reference', { exact: true }).fill('env:OLD_PASS')
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click()

  await dialog.getByLabel('Name', { exact: true }).fill('Plant')
  await dialog.getByRole('button', { name: /Metrics app/ }).click()
  await dialog.getByRole('textbox', { name: 'Site name', exact: true }).fill('Plant North')
  await dialog.getByRole('button', { name: 'Add connection' }).click()
  await dialog.getByRole('button', { name: /New connection/ }).click()
  await dialog.getByLabel('Key', { exact: true }).fill('metrics')
  await dialog.getByLabel('URL', { exact: true }).fill('https://metrics.example.org')
  await dialog.getByLabel('Organization', { exact: true }).fill('plant')
  await dialog.getByLabel('Token', { exact: true }).fill('env:METRICS_TOKEN')
  await expect(dialog.getByRole('button', { name: 'Test connection' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Add and check' }).click()
  await expect(dialog.getByText('clientCertificate: wrong passphrase')).toBeVisible()
  const createdLink = page.locator(`a[href="/targets/${created.id}"]`).filter({ hasText: created.name })
  await expect(createdLink).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Back' }).click()
  await dialog.getByLabel('Passphrase reference', { exact: true }).fill('env:PLANT_PASS')
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
  const save = dialog.getByRole('button', { name: 'Add and check' })
  try {
    await save.press('Enter')
    await expect.poll(() => submitted.length).toBe(2)
    await expect(save).toBeDisabled()
    await page.keyboard.press('Enter')
  } finally {
    release.resolve(undefined)
  }
  await expect(dialog).toBeHidden()
  await expect(createdLink).toBeVisible()
  expect(submitted).toHaveLength(2)
  expect(submitted[1]).toMatchObject({
    name: 'Plant',
    listSource: 'repository',
    sync: { idPrefix: 'https://plant.example.org/ids/' },
    apps: [{ app: 'org.example.metrics', settings: { site: 'Plant North' } }],
    endpoints: [{ type: 'aasEnvironment', url }],
    clientCertificate: { ref: 'file:/run/secrets/plant.p12', passphraseRef: 'env:PLANT_PASS' },
    connections: [{ key: 'metrics', type: 'influxdb2', url: 'https://metrics.example.org', settings: { organization: 'plant' }, auth: { scheme: 'token', token: { ref: 'env:METRICS_TOKEN' } } }],
  })
})
