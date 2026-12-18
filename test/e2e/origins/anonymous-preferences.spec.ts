// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { waitForHydrationOnLoad } from '../web/support'

// Without login, preferences stay in the visitor's browser (ADR 0058). The
// Studios of origins.config.ts run without login; one of them is enough.

test.describe.configure({ mode: 'serial' })

test.beforeEach(({ page }, info) => {
  test.skip(info.project.name !== 'installation-origins', 'The preferences do not depend on the apps origin.')
  waitForHydrationOnLoad(page)
})

/** Local storage key of a Studio at the root path. */
const storageKey = 'studio.preferences:/'
const shellId = 'urn:studio:test:e2e:anonymous-preferences'
const longTitle = 'L'.repeat(501)
const key = (value: string) => Buffer.from(value, 'utf8').toString('base64url')

/** The test environment's open BaSyx, with a shell whose display name is longer than a stored title may be. */
async function createShell (page: Page): Promise<string> {
  await page.goto('/')
  const session = await (await page.request.get('/api/studio/v1/session')).json() as { csrfToken: string }
  const headers = { 'Origin': new URL(page.url()).origin, 'X-CSRF-Token': session.csrfToken }
  const infrastructures = await (await page.request.get('/api/studio/v1/infrastructures')).json() as { items: Array<{ id: string, name: string }> }
  let target = infrastructures.items.find(item => item.name === 'E2E anonymous preferences')?.id
  if (!target) {
    const created = await page.request.post('/api/studio/v1/infrastructures', {
      headers,
      data: {
        name: 'E2E anonymous preferences',
        template: 'full',
        endpoints: [{ type: 'aasRepository', url: 'http://localhost:18081' }, { type: 'submodelRepository', url: 'http://localhost:18081' }],
        listSource: 'repository',
        security: { mode: 'unsecured' },
        allowPrivateNetwork: true,
      },
    })
    expect(created.status(), await created.text()).toBe(201)
    target = (await created.json() as { id: string }).id
  }
  // Studio refuses such a display name; the shell comes straight from BaSyx, which does not.
  await page.request.delete(`http://localhost:18081/shells/${key(shellId)}`)
  const shell = await page.request.post('http://localhost:18081/shells', {
    data: { modelType: 'AssetAdministrationShell', id: shellId, idShort: 'AnonymousPreferences', displayName: [{ language: 'en', text: longTitle }], assetInformation: { assetKind: 'Instance', globalAssetId: `${shellId}:asset` } },
  })
  expect(shell.status(), await shell.text()).toBe(201)
  return target
}

async function stored (page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Record<string, unknown>, storageKey)
}

test('keeps saved preferences when a shell opened by its URL remembers itself', async ({ page }) => {
  const target = await createShell(page)
  await page.evaluate(([storageKey, target]) => localStorage.setItem(storageKey!, JSON.stringify({
    theme: 'dark',
    targetsView: 'list',
    recent: { [target!]: [{ key: 'b3RoZXI', title: 'Other shell' }] },
  })), [storageKey, target])

  await page.goto(`/targets/${target}/shells/${key(shellId)}`)
  await expect.poll(async () => ((await stored(page)).recent as Record<string, unknown[]> | undefined)?.[target]?.length).toBe(2)

  const preferences = await stored(page)
  expect(preferences).toMatchObject({ theme: 'dark', targetsView: 'list' })
  // The title is cut to what the schema allows, so the record stays valid.
  const recent = (preferences.recent as Record<string, Array<{ key: string, title: string }>>)[target]!
  expect(recent[0]).toEqual({ key: key(shellId), title: longTitle.slice(0, 500), kind: 'shell', shellKey: null, openedAt: expect.any(String) })
  expect(recent[1]).toEqual({ key: 'b3RoZXI', title: 'Other shell', kind: 'shell', shellKey: null, openedAt: null })
  await expect(page.locator('.v-application.v-theme--dark')).toBeVisible()
})

test('keeps a change made in another tab', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(storageKey => localStorage.removeItem(storageKey), storageKey)
  await page.reload()
  const other = await context.newPage()
  waitForHydrationOnLoad(other)
  await other.goto('/')

  await page.goto('/?panel=settings')
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await expect.poll(async () => (await stored(page)).theme).toBe('dark')

  // The other tab loaded its preferences before the change.
  await other.getByRole('button', { name: 'List', exact: true }).click()
  await expect.poll(async () => (await stored(other)).targetsView).toBe('list')
  expect(await stored(other)).toMatchObject({ theme: 'dark', targetsView: 'list' })
})

test('keeps preferences off the server', async ({ page }) => {
  await page.goto('/')
  const session = await (await page.request.get('/api/studio/v1/session')).json() as { csrfToken: string }
  const saved = await page.request.put('/api/studio/v1/me/preferences', {
    headers: { 'Origin': new URL(page.url()).origin, 'X-CSRF-Token': session.csrfToken },
    data: { theme: 'dark' },
  })
  expect(saved.status()).toBe(403)
  expect(await (await page.request.get('/api/studio/v1/me/preferences')).json()).toMatchObject({ theme: 'system', recent: {} })
})
