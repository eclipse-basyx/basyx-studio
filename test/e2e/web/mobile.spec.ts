// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { edgeCasesShell, key, registerOpenEnvironment, signIn, studioApi } from './support'

// Phone-sized layout (plan D10): the bottom bar, no horizontal scrolling,
// and the shell list and details as overlays.

test('works on a phone-sized screen', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const targetId = await registerOpenEnvironment(page, 'E2E mobile environment')
  await page.goto(`/targets/${targetId}/shells/${key(edgeCasesShell)}`)

  // Five slots: Shells raised in the middle, Submodels beside it.
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(navigation).toBeVisible()
  await expect(navigation.getByRole('link', { name: 'Shells' })).toBeVisible()
  await expect(navigation.getByRole('link', { name: 'Submodels' })).toBeVisible()
  await expect(page.locator('.v-navigation-drawer--rail')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  // Submodels start closed.
  await page.getByRole('button', { name: 'Expand all' }).click()
  await page.getByRole('tree').locator('.v-list-item-title').getByText('SimpleString', { exact: true }).click()
  await expect(page.getByText('hello studio').first()).toBeVisible()

  await page.getByRole('button', { name: 'Show or hide the shell list' }).click()
  await expect(page.getByPlaceholder('Search shells')).toBeVisible()
})

test('keeps YAML import visible and blocks swiping past an empty address', async ({ page }) => {
  await signIn(page, 'studio-admin')
  await page.getByText('Add infrastructure', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  const yaml = dialog.getByRole('button', { name: 'Import from YAML instead' })
  await expect(yaml).toBeInViewport({ ratio: 1 })
  const window = dialog.locator('.v-window')
  await window.dispatchEvent('touchstart', { changedTouches: [{ identifier: 1, clientX: 310, clientY: 200 }] })
  await window.dispatchEvent('touchend', { changedTouches: [{ identifier: 1, clientX: 25, clientY: 200 }] })
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(dialog.getByText('Required', { exact: true })).toBeVisible()
})

test('shows a failed Studio probe inside the active drawer and clears it on close', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const id = await registerOpenEnvironment(page, 'Phone test')
  const api = await studioApi(page)
  try {
    await page.route(`**/infrastructures/${id}/probe`, route => route.fulfill({ status: 503, json: {} }))
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    await page.getByRole('button', { name: 'Manage Phone test' }).click()
    await page.getByText('View settings', { exact: true }).click()
    const drawer = page.locator('.v-navigation-drawer').filter({ hasText: 'Phone test' })
    await drawer.getByRole('button', { name: 'Check connection' }).click()
    const error = drawer.getByText('Studio could not be reached.')
    await expect(error).toBeInViewport({ ratio: 1 })
    await expect.poll(() => drawer.getByRole('alert').evaluate(alert => alert.scrollHeight <= alert.clientHeight)).toBe(true)
    await drawer.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByText('Studio could not be reached.')).toHaveCount(0)
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

test('keeps all Dutch setup actions in view at 320 px', async ({ page }) => {
  await signIn(page, 'studio-admin')
  await page.context().addCookies([{ name: 'i18n_redirected', value: 'nl', url: new URL(page.url()).origin }])
  await page.route('**/infrastructures/detect', route => route.fulfill({ json: {
    url: 'https://plant.example.org', reachable: true, services: [], template: null,
    endpoints: [], announced: {}, privateNetwork: false, signIn: false,
  } }))
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/')
  await page.getByText('Infrastructuur toevoegen', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Waar draait de service?').fill('https://plant.example.org')
  const next = dialog.getByRole('button', { name: 'Doorgaan', exact: true })
  await next.click()
  const back = dialog.getByRole('button', { name: 'Terug', exact: true })
  await expect(back).toBeInViewport({ ratio: 1 })
  await next.click()
  for (const name of ['Terug', 'Annuleren', 'Toevoegen en controleren']) {
    await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  }
  await back.click()
  await expect(next).toBeVisible()
})

test('keeps German List names, status and actions visible on a narrow phone', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const id = await registerOpenEnvironment(page, 'Plant North')
  const api = await studioApi(page)
  try {
    await page.context().addCookies([{ name: 'i18n_redirected', value: 'de', url: new URL(page.url()).origin }])
    await page.setViewportSize({ width: 320, height: 720 })
    await page.goto('/')
    await page.getByRole('button', { name: 'Liste', exact: true }).click()
    const row = page.locator(`a[href="/targets/${id}"]`)
    await expect(row.getByText('Erreichbar', { exact: true })).toBeVisible()
    await row.scrollIntoViewIfNeeded()
    await expect.poll(() => row.evaluate(element => {
      const content = element.querySelector<HTMLElement>('.v-list-item__content')!
      const title = element.querySelector<HTMLElement>('.v-list-item-title')!
      return title.scrollWidth <= title.clientWidth && content.scrollWidth <= content.clientWidth
    })).toBe(true)
    await expect(row.getByRole('button', { name: 'Plant North verwalten' })).toBeInViewport({ ratio: 1 })
    const open = row.getByRole('button', { name: 'Verwaltungsschalen öffnen' })
    await expect(open).toBeInViewport({ ratio: 1 })
    await open.click()
    await expect(page).toHaveURL(new RegExp(`/targets/${id}/shells`))
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})
