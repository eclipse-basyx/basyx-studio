// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { edgeCasesShell, key, registerOpenEnvironment, signIn } from './support'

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
