// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { signIn } from './support'

test('retries detection for the same address after an error and after reopening Add', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const url = 'https://aas.example.org'
  let attempts = 0
  await page.route('**/infrastructures/detect', route => {
    attempts++
    if (attempts === 1 || route.request().postDataJSON().url !== url) {
      return route.fulfill({ status: 503, json: { detail: 'Detection temporarily unavailable' } })
    }
    if (attempts === 2) {
      return route.fulfill({ json: {
        url, reachable: false, services: [], template: null, endpoints: [], error: 'Connection refused',
        announced: { history: false, changeFeed: false, rebac: false }, latencyMs: null, privateNetwork: false, signIn: false,
      } })
    }
    return route.fulfill({ json: {
      url, reachable: true, services: ['aasRepository'], template: 'identifiable', endpoints: [{ type: 'aasRepository', url }],
      announced: { history: false, changeFeed: false, rebac: false }, latencyMs: 1, error: null, privateNetwork: false, signIn: false,
    } })
  })

  const add = page.getByText('Add infrastructure', { exact: true })
  const dialog = page.getByRole('dialog')
  const address = dialog.getByLabel('Where does it run?')
  const answers = dialog.getByText('Answers', { exact: true })
  await add.click()
  await address.fill(url)
  await expect(dialog.getByText('Studio could not be reached.', { exact: true })).toBeVisible()
  await address.press('Enter')
  await expect(dialog.getByText('No answer', { exact: true })).toBeVisible()
  await address.press('Enter')
  await expect(answers).toBeVisible()

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await add.click()
  await address.fill(url)
  await expect(answers).toBeVisible()
  expect(attempts).toBe(4)

  // Manual setup still uses the new address if its detection request fails.
  const second = 'https://second.example.org'
  await address.fill(second)
  await expect(dialog.getByText('Studio could not be reached.', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Continue to access' }).click()
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(dialog.getByText(second, { exact: true })).toBeVisible()
})

test('keeps an explicit click on the default environment while detection is pending', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const url = 'https://plant.example.org'
  const release = Promise.withResolvers<undefined>()
  await page.route('**/infrastructures/detect', async route => {
    await release.promise
    await route.fulfill({ json: {
      url, reachable: true, services: ['aasRepository'], template: 'identifiable', endpoints: [{ type: 'aasRepository', url }],
      announced: { history: false, changeFeed: false, rebac: false }, latencyMs: 1, error: null, privateNetwork: false, signIn: false,
    } })
  })
  await page.route('**/infrastructures', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 201, json: { id: 'fixture', name: 'Plant' } })
    : route.continue())
  await page.getByText('Add infrastructure', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  const environment = dialog.getByRole('radio', { name: 'AAS environment', exact: true })
  const detecting = page.waitForRequest('**/infrastructures/detect')
  await dialog.getByLabel('Where does it run?').fill(url)
  await detecting
  try {
    await expect(environment).toBeChecked()
    await environment.click()
  } finally {
    release.resolve(undefined)
  }
  await expect(dialog.getByText('Answers', { exact: true })).toBeVisible()
  await expect(environment).toBeChecked()
  await dialog.getByRole('button', { name: 'Continue to access' }).click()
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
  const submission = page.waitForRequest(request => request.url().endsWith('/infrastructures') && request.method() === 'POST')
  await dialog.getByRole('button', { name: 'Add and check' }).click()
  expect((await submission).postDataJSON()).toMatchObject({ template: 'mono-all', endpoints: [{ type: 'aasEnvironment', url }] })
})

for (const choice of ['confirm the selected option', 'edit the suggested account']) {
  test(`keeps the access mode after an address correction when I ${choice}`, async ({ page }) => {
    await signIn(page, 'studio-admin')
    const original = 'https://plant.example.org'
    const corrected = 'https://corrected.example.org'
    await page.route('**/infrastructures/detect', route => {
      const { url } = route.request().postDataJSON()
      return route.fulfill({ json: {
        url, reachable: true, services: [], template: null, endpoints: [], signIn: url === original,
        announced: { history: false, changeFeed: false, rebac: false }, latencyMs: 1, error: null, privateNetwork: false,
      } })
    })
    await page.route('**/infrastructures', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 201, json: { id: 'fixture', name: 'Plant' } })
      : route.continue())
    await page.getByText('Add infrastructure', { exact: true }).click()
    const dialog = page.getByRole('dialog')
    const address = dialog.getByLabel('Where does it run?')
    const next = dialog.getByRole('button', { name: 'Continue to access' })
    const issuer = dialog.getByLabel('Issuer URL', { exact: true })
    const clientId = dialog.getByLabel('Client ID', { exact: true })
    await address.fill(original)
    await next.click()
    await expect(issuer).toBeVisible()
    if (choice === 'confirm the selected option') {
      await dialog.getByText('Your account', { exact: true }).click()
      await page.getByRole('option', { name: 'Your account' }).click()
    } else {
      await issuer.fill('https://issuer.example.org')
      await clientId.fill('plant')
    }
    await dialog.getByRole('button', { name: 'Back' }).click()
    await address.fill(corrected)
    await next.click()
    await expect(issuer).toBeVisible()
    if (choice === 'confirm the selected option') {
      await issuer.fill('https://issuer.example.org')
      await clientId.fill('plant')
    }
    await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
    const submission = page.waitForRequest(request => request.url().endsWith('/infrastructures') && request.method() === 'POST')
    await dialog.getByRole('button', { name: 'Add and check' }).click()
    expect((await submission).postDataJSON()).toMatchObject({
      security: { mode: 'delegated_user', issuer: 'https://issuer.example.org', clientId: 'plant' },
      endpoints: [{ type: 'aasEnvironment', url: corrected }],
    })
  })
}
