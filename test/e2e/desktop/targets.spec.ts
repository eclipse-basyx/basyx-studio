// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AddressInfo } from 'node:net'
import { createServer } from 'node:http'
import { expect, test } from '@playwright/test'
import { closeStudio, launchStudio } from './support'

let url: string
const server = createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ result: [], paging_metadata: {} }))
})

test.beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise(resolve => server.close(resolve))
})

test('detects local services after opt-in and saves only the selected URLs', async () => {
  const { app, window } = await launchStudio()
  try {
    await window.getByText('Add infrastructure', { exact: true }).click()
    const dialog = window.getByRole('dialog')
    const address = dialog.getByLabel('Where does it run?')
    await address.fill(`${url}/initial`)
    await address.press('Enter')
    await expect(dialog.getByText('No answer', { exact: true })).toBeVisible()
    const permission = dialog.getByRole('checkbox', { name: 'Allow loopback and private-network addresses' })
    await permission.check()
    await expect(dialog.getByText('Found an AAS environment')).toBeVisible()
    await address.fill(url)
    await expect(permission).not.toBeChecked()
    await expect(dialog.getByText('No answer', { exact: true })).toBeVisible()
    await permission.check()
    await expect(dialog.getByText('Found an AAS environment')).toBeVisible()
    await dialog.getByText('Separate services', { exact: true }).click()
    const discovery = dialog.getByLabel('Discovery URL', { exact: true })
    await expect(discovery).toHaveValue(url)
    await discovery.fill('')
    await dialog.getByRole('button', { name: 'Continue to access' }).click()
    await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
    await dialog.getByLabel('Name', { exact: true }).fill('Local plant')
    const creation = window.waitForResponse(response => response.url().endsWith('/infrastructures') && response.request().method() === 'POST')
    await dialog.getByRole('button', { name: 'Add and check' }).click()
    const response = await creation
    expect(response.status()).toBe(201)
    const saved = await response.json()
    expect(saved.allowPrivateNetwork).toBe(true)
    expect(saved.endpoints).not.toContainEqual(expect.objectContaining({ type: 'aasDiscovery' }))
    await expect(window.getByRole('link', { name: 'Local plant', exact: true })).toBeVisible()
  } finally {
    await closeStudio(app)
  }
})

test('opens the full configuration of a managed infrastructure read-only', async () => {
  const { app, window } = await launchStudio({
    STUDIO_INFRASTRUCTURES: JSON.stringify({ version: 1, infrastructures: [{
      key: 'plant', name: 'Managed plant', template: 'mono-all', endpoints: [{ type: 'aasEnvironment', url }],
      security: { mode: 'unsecured' }, allowPrivateNetwork: true,
    }] }),
  })
  try {
    await window.getByRole('button', { name: 'Manage Managed plant' }).click()
    const view = window.getByText('View', { exact: true })
    await expect(view).toBeVisible()
    await view.click()
    const dialog = window.getByRole('dialog')
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Managed plant')
    await expect(dialog.getByLabel('Name', { exact: true })).not.toBeEditable()
    await expect(dialog.getByRole('button', { name: 'Save' })).toHaveCount(0)
  } finally {
    await closeStudio(app)
  }
})
