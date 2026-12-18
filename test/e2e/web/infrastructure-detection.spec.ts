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
