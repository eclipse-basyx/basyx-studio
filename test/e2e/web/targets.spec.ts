// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { edgeCasesShell, edgeCasesSubmodel, key, registerOpenEnvironment, registerSecuredUserTarget, signIn, studioApi } from './support'

test('reopens a recent submodel in the view used last', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const id = await registerOpenEnvironment(page, 'Recent submodel')
  const api = await studioApi(page)
  const shell = key(edgeCasesShell)
  const submodel = key(edgeCasesSubmodel)
  const recent = async () => {
    const preferences = await (await api.get('/me/preferences')).json()
    return preferences.recent?.[id]?.find((item: { key: string }) => item.key === submodel)?.shellKey
  }
  try {
    await page.goto(`/targets/${id}/shells/${shell}?submodel=${submodel}`)
    await expect.poll(recent).toBe(shell)
    const standalone = `/targets/${id}/submodels?submodel=${submodel}`
    await page.goto(standalone)
    await expect.poll(recent).toBeNull()
    await page.goto('/')
    await expect(page.locator(`a[href="${standalone}"]`)).toBeVisible()
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

test('keeps a missing shell reference out of recent submodels', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const id = await registerOpenEnvironment(page, 'Missing reference')
  const api = await studioApi(page)
  const shell = key(edgeCasesShell)
  const missing = 'urn:studio:test:sm:missing'
  try {
    await page.goto(`/targets/${id}/shells/${shell}?submodel=${key(missing)}`)
    await expect(page.getByText(missing, { exact: true }).first()).toBeVisible()
    await expect.poll(async () => {
      const preferences = await (await api.get('/me/preferences')).json()
      return preferences.recent?.[id]
    }).toMatchObject([{ kind: 'shell', key: shell }])
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

test('keeps selected filters removable and restores focus as the final targets are deleted', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const api = await studioApi(page)
  const ids = new Set<string>()
  try {
    ids.add(await registerOpenEnvironment(page, 'Site A'))
    ids.add(await registerSecuredUserTarget(page, 'Site B'))
    // Only show this test's targets so that the last match really disappears.
    await page.route('**/studio/v1/targets', async route => {
      const result = await route.fetch()
      const { items } = await result.json()
      await route.fulfill({ json: { items: items.filter((item: { id: string }) => ids.has(item.id)) } })
    })
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    const filters = [
      ['Deployment', 'AAS environment', 'Separate services'],
      ['Access', 'Unsecured', 'Your account'],
    ] as const
    const option = (title: string) => page.locator('.v-menu.v-overlay--active').getByText(title, { exact: true })
    for (const [label, first, second] of filters) {
      await page.getByText(label, { exact: true }).click()
      await option(first).click()
      await option(second).click()
      await page.keyboard.press('Escape')
    }
    async function remove (name: string) {
      const manage = page.getByRole('button', { name: `Manage ${name}` })
      await manage.click()
      await option('Delete').click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
      await expect(dialog).toBeHidden()
      await expect(manage).toHaveCount(0)
    }
    await remove('Site A')
    await expect(page.getByPlaceholder('Search by name or address')).toBeFocused()
    for (const [label, first] of filters) {
      await page.getByText(`${label} · 2`, { exact: true }).click()
      await option(first).click()
      await page.keyboard.press('Escape')
      await expect(page.getByText(`${label} · 1`, { exact: true })).toBeVisible()
    }
    await remove('Site B')
    await expect(page.getByRole('button', { name: /Connect an infrastructure/ })).toBeFocused()
  } finally {
    for (const id of ids) {
      await api.delete(`/infrastructures/${id}`)
    }
  }
})
