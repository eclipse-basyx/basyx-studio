// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { registerOpenEnvironment, signIn, studioApi, waitUntilSettled } from './support'

test('opens setup from the keyboard and changes deployment with the arrow keys', async ({ page }) => {
  await page.route('**/studio/v1/targets', route => route.fulfill({ json: { items: [] } }))
  await signIn(page, 'studio-admin')
  await page.goto('/about')
  await page.getByRole('link', { name: 'Studio home' }).click()
  const add = page.getByRole('button', { name: /Connect an infrastructure/ })
  const yaml = page.getByRole('button', { name: 'Import its infrastructures from YAML' })
  await yaml.press('Shift+Tab')
  await expect(add).toBeFocused()
  await add.press('Space')
  const dialog = page.getByRole('dialog')
  const address = dialog.getByLabel('Where does it run?')
  await address.fill('plant.example')
  await dialog.getByRole('button', { name: 'Continue to access' }).click()
  await expect(dialog.getByText('An http(s) URL is required')).toBeVisible()
  const environment = dialog.getByRole('radio', { name: 'AAS environment' })
  await environment.focus()
  await page.keyboard.press('ArrowRight')
  const registries = dialog.getByRole('radio', { name: 'Environment and registries' })
  await expect(registries).toBeFocused()
  await expect(registries).toBeChecked()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(add).toBeFocused()
  await add.press('Enter')
  await expect(address).toBeVisible()
  await dialog.getByRole('button', { name: 'Import from YAML instead' }).click()
  await expect(dialog.getByText('Import infrastructures', { exact: true })).toBeVisible()
  await expect(dialog).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(add).toBeFocused()
  await yaml.press('Enter')
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter')
  await expect(yaml).toBeFocused()
})

test('keeps Manage inside a card and opens actions from List with mouse and keyboard', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const name = 'northproductionlinewithaverylongunbrokenhostnametotestwrapping.plant.example.org'
  const id = await registerOpenEnvironment(page, name)
  const api = await studioApi(page)
  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    const group = page.locator('.v-btn-group').filter({ hasText: 'Add infrastructure' })
    await expect.poll(() => group.getByRole('button').evaluateAll(buttons => {
      const colors = buttons.map(button => getComputedStyle(button).backgroundColor)
      return colors.length === 2 && colors[0] === colors[1] && colors[0] !== 'rgba(0, 0, 0, 0)'
    })).toBe(true)
    const manage = page.getByRole('button', { name: `Manage ${name}` })
    await expect.poll(() => manage.evaluate(button => {
      const card = button.closest('article')!.getBoundingClientRect()
      const bounds = button.getBoundingClientRect()
      return bounds.left >= card.left && bounds.right <= card.right && bounds.width > 0
    })).toBe(true)
    await page.getByRole('button', { name: 'List', exact: true }).click()
    const row = page.locator(`a[href="/targets/${id}"]`).filter({ hasText: name })
    await row.hover()
    await manage.click()
    await page.getByText('Edit infrastructure', { exact: true }).click()
    await expect(page.getByRole('dialog').getByLabel('Name', { exact: true })).toHaveValue(name)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await row.focus()
    await manage.press('Enter')
    const settings = page.locator('.v-list-item').filter({ hasText: 'View settings' })
    await waitUntilSettled(settings)
    await settings.press('Enter')
    await expect(page.getByText('How it is deployed')).toBeVisible()
    const drawer = page.locator('.v-navigation-drawer').filter({ hasText: name })
    const close = drawer.getByRole('button', { name: 'Close', exact: true })
    await expect(close).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    const remove = drawer.getByRole('button', { name: 'Delete', exact: true })
    await expect(remove).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(remove).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(close).toBeFocused()
    const change = drawer.getByRole('button', { name: 'Change', exact: true }).first()
    await change.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('dialog').getByLabel('Name', { exact: true })).toHaveValue(name)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(change).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(manage).toBeFocused()
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

test('returns to Manage after direct Edit and Delete in Cards and List', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const api = await studioApi(page)
  const name = 'Keyboard plant'
  const id = await registerOpenEnvironment(page, name)
  try {
    await page.goto('/')
    const manage = page.getByRole('button', { name: `Manage ${name}` })
    for (const view of ['Cards', 'List']) {
      await page.getByRole('button', { name: view, exact: true }).click()
      if (view === 'List') {
        await page.locator(`a[href="/targets/${id}"]`).filter({ hasText: name }).focus()
      }
      for (const action of ['Edit infrastructure', 'Delete']) {
        await manage.press('Enter')
        const item = page.locator('.v-list-item').filter({ hasText: action })
        await waitUntilSettled(item)
        await item.press('Enter')
        const dialog = page.getByRole('dialog')
        await waitUntilSettled(dialog)
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(manage).toBeFocused()
      }
    }
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

for (const via of ['drawer', 'direct edit']) {
  test(`returns to search after a filtered rename from ${via}`, async ({ page }) => {
    await signIn(page, 'studio-admin')
    const api = await studioApi(page)
    const name = 'Rename North'
    const id = await registerOpenEnvironment(page, name)
    const release = Promise.withResolvers<undefined>()
    try {
      await page.goto('/')
      await page.getByRole('button', { name: 'Cards', exact: true }).click()
      const search = page.getByPlaceholder('Search by name or address')
      await search.fill(name)
      // The infrastructure name updates before the delayed target list.
      const manage = page.getByRole('button', { name: /^Manage Rename (North|South)$/ })
      await manage.click()
      if (via === 'drawer') {
        await page.getByText('View settings', { exact: true }).click()
        await page.getByRole('button', { name: 'Change', exact: true }).first().click()
      } else {
        await page.getByText('Edit infrastructure', { exact: true }).click()
        await page.route('**/studio/v1/targets', async route => {
          await release.promise
          await route.continue()
        })
      }
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Name', { exact: true }).fill('Rename South')
      await dialog.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(dialog).toBeHidden()
      if (via === 'direct edit') {
        await expect(manage).toBeFocused()
        release.resolve(undefined)
      }
      await expect(manage).toHaveCount(0)
      if (via === 'drawer') {
        await page.keyboard.press('Escape')
      }
      await expect(search).toBeFocused()
    } finally {
      release.resolve(undefined)
      await api.delete(`/infrastructures/${id}`)
    }
  })
}
