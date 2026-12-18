// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { openTargetUrl, registerOpenEnvironment, signIn, studioApi, waitUntilSettled } from './support'

for (const first of ['North', 'South']) {
  test(`keeps both connection errors when ${first} fails first`, async ({ page }) => {
    await signIn(page, 'studio-admin')
    const api = await studioApi(page)
    const north = await registerOpenEnvironment(page, 'North')
    const south = await registerOpenEnvironment(page, 'South')
    const pending = [north, south].map(id => ({
      path: `/infrastructures/${id}/probe`,
      started: Promise.withResolvers<undefined>(),
      release: Promise.withResolvers<undefined>(),
    }))
    try {
      await page.goto('/')
      await page.getByRole('button', { name: 'Cards', exact: true }).click()
      for (const [index, name] of ['North', 'South'].entries()) {
        const request = pending[index]!
        await page.route(`**${request.path}`, async route => {
          request.started.resolve(undefined)
          await request.release.promise
          await route.fulfill({ status: 503, json: {} })
        })
        await page.getByRole('button', { name: `Manage ${name}` }).click()
        await page.getByText('View settings', { exact: true }).click()
        const drawer = page.locator('.v-navigation-drawer').filter({ hasText: name })
        await drawer.getByRole('button', { name: 'Check connection' }).click()
        await request.started.promise
        if (name === 'North') {
          await drawer.getByRole('button', { name: 'Close', exact: true }).click()
        }
      }
      const drawer = page.locator('.v-navigation-drawer').filter({ hasText: 'South' })
      for (const request of first === 'North' ? pending : pending.toReversed()) {
        const response = page.waitForResponse(response => response.url().endsWith(request.path))
        request.release.resolve(undefined)
        await response
        if (request === pending[1]) {
          await expect(drawer.getByText('Studio could not be reached.')).toBeVisible()
        }
      }
      await expect(drawer.getByText('Studio could not be reached.')).toBeVisible()
      await drawer.getByRole('button', { name: 'Close', exact: true }).click()
      const alert = page.getByRole('alert').filter({ hasText: 'Studio could not be reached.' })
      await expect(alert).toHaveCount(1)
      await expect(alert).toContainText('North')
      await alert.getByRole('button').click()
      await expect(alert).toHaveCount(0)
    } finally {
      for (const request of pending) {
        request.release.resolve(undefined)
      }
      await api.delete(`/infrastructures/${north}`)
      await api.delete(`/infrastructures/${south}`)
    }
  })
}

test('shows other action errors after a refresh removes the open drawer’s target', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const api = await studioApi(page)
  const north = await registerOpenEnvironment(page, 'North')
  const south = await registerOpenEnvironment(page, 'South')
  try {
    await page.route(`**/infrastructures/${north}/probe`, async route => {
      const response = await route.fetch()
      // Another administrator removes North before its check reaches the page.
      expect((await api.delete(`/infrastructures/${north}`)).status()).toBe(204)
      await route.fulfill({ response })
    })
    await page.route(`**/infrastructures/${south}/probe`, route => route.fulfill({ status: 503, json: {} }))
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    await page.getByRole('button', { name: 'Manage North' }).click()
    await page.getByText('View settings', { exact: true }).click()
    const drawer = page.locator('.v-navigation-drawer').filter({ hasText: 'North' })
    await drawer.getByRole('button', { name: 'Check connection' }).click()
    await expect(drawer).toHaveCount(0)
    await expect(page.getByPlaceholder('Search by name or address')).toBeFocused()
    await page.getByRole('button', { name: 'Manage South' }).click()
    await page.getByText('Check connection', { exact: true }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'South' })).toContainText('Studio could not be reached.')
  } finally {
    await api.delete(`/infrastructures/${north}`)
    await api.delete(`/infrastructures/${south}`)
  }
})

test('shows who updates registry and Discovery entries independently', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const api = await studioApi(page)
  const name = 'Mixed registry sync'
  const result = await api.post('/infrastructures', {
    name, template: 'mono-all', endpoints: [{ type: 'aasEnvironment', url: openTargetUrl }],
    security: { mode: 'unsecured' }, allowPrivateNetwork: true,
    sync: { serverSyncsRegistry: true, serverSyncsDiscovery: false, studioDefault: 'autoCreate' },
  })
  expect(result.status()).toBe(201)
  const { id } = await result.json()
  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    await page.getByRole('button', { name: `Manage ${name}` }).click()
    await page.getByText('View settings', { exact: true }).click()
    const value = (label: string) => page.getByRole('term').filter({ hasText: label }).locator('+ dd')
    await expect(value('Registry entries')).toHaveText('Maintained by the server')
    await expect(value('Discovery')).toHaveText('Studio creates and removes the entries')
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

test('submits Delete only once when Enter is repeated during the request', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const name = 'Retiring environment'
  const id = await registerOpenEnvironment(page, name)
  const release = Promise.withResolvers<undefined>()
  let requests = 0
  await page.route(`**/studio/v1/infrastructures/${id}`, async route => {
    if (route.request().method() !== 'DELETE') {
      return route.continue()
    }
    requests++
    await release.promise
    await route.continue()
  })
  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    const manage = page.getByRole('button', { name: `Manage ${name}` })
    await manage.click()
    await page.getByText('Delete', { exact: true }).click()
    const dialog = page.getByRole('dialog')
    await waitUntilSettled(dialog)
    const remove = dialog.getByRole('button', { name: 'Delete', exact: true })
    await remove.focus()
    await expect(remove).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => requests).toBe(1)
    await expect(remove).toBeDisabled()
    await page.keyboard.press('Enter')
    release.resolve(undefined)
    await expect(dialog).toBeHidden()
    await expect(manage).toHaveCount(0)
    expect(requests).toBe(1)
  } finally {
    release.resolve(undefined)
    if (requests === 0) {
      await (await studioApi(page)).delete(`/infrastructures/${id}`)
    }
  }
})
