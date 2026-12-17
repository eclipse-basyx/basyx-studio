// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { clickInFrame, edgeCasesShell, key, registerOpenEnvironment, signIn, studioApi } from './support'

// The AAS viewer port (docs/development/mvp-4-plan.md) in the
// hosted build, against the open test environment registered as an AAS
// environment (history and change feed enabled).

test.describe.configure({ mode: 'serial' })

const motorShell = 'urn:fraunhofer:iese:dte:aas:drivemotor-dm3000:001'
const motorAsset = 'urn:fraunhofer:iese:dte:asset:drivemotor-dm3000:serial-0042'
let targetId: string

/** A tree item by its title (previews of other items may contain the same text). */
function treeItem (page: Page, title: string) {
  return page.getByRole('tree').locator('.v-list-item-title').getByText(title, { exact: true })
}

test.beforeEach(async ({ page }) => {
  await signIn(page, 'studio-admin')
  targetId = await registerOpenEnvironment(page, 'E2E viewer environment')
})

test('shows capabilities on the landing page, opens a shell by asset ID and lists its changes (R1, R3)', async ({ page }) => {
  await page.goto(`/targets/${targetId}`)
  await expect(page.getByText('Dashboard coming soon')).toBeVisible()
  for (const capability of ['Export', 'Upload', 'Search', 'Element search', 'Discovery', 'History', 'Change feed']) {
    await expect(page.getByText(capability, { exact: true }).first()).toBeVisible()
  }

  await page.goto(`/targets/${targetId}/shells?globalAssetId=${encodeURIComponent(motorAsset)}`)
  await expect(page.getByRole('heading', { name: 'Servo Motor DM-3000 (Fraunhofer IESE)' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/shells/${key(motorShell)}`))

  // Changes is a tab while the row has room for it (ADR 0060).
  await page.getByRole('tab', { name: 'Changes' }).click()
  await expect(page.getByText(/^Submodel Nameplate (created|updated)/).first()).toBeVisible()
})

test('shows the bundled apps on the overview', async ({ page }) => {
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}?tab=overview`)
  // App frames load only once their widget scrolls into sight (ADR 0032).
  const view = async (title: string, text: string) => {
    await page.locator('[data-test="overview-widget-view"]').filter({ hasText: title }).first().scrollIntoViewIfNeeded()
    await expect(page.frameLocator(`iframe[title="App: ${title}"]`).getByText(text).first()).toBeVisible()
  }
  await view('Digital Nameplate', 'SN-2024-DM3000-0042')
  await view('Technical Data', 'Rated power')
  await view('Carbon Footprint', 'Life cycle phase A1')
  await view('Documents', 'Operating Manual DriveMotor DM-3000')
})

test('filters the tree, opens details and remembers the shell for the user', async ({ page }) => {
  await page.goto(`/targets/${targetId}/shells/${key(edgeCasesShell)}`)
  await page.getByPlaceholder('Filter elements').fill('Deepest')
  await page.getByRole('button', { name: 'Expand all' }).click()
  await treeItem(page, 'Deepest').first().click()
  await expect(page.getByText('Level1.Level2.Items[0].Details.Deepest')).toBeVisible()

  // Recently opened shells are stored per user and offered on the shells page.
  await page.goto(`/targets/${targetId}/shells`)
  await expect(page.getByRole('main').getByRole('link', { name: 'EdgeCasesShell' }).first()).toBeVisible()
})

test('searches elements across shells with the command palette', async ({ page }) => {
  await page.goto(`/targets/${targetId}`)
  await page.getByRole('button', { name: /Search shells, elements, targets/ }).click()
  await page.getByPlaceholder('Search shells, elements, asset IDs, targets, actions…').fill('SerialNumber')
  await page.getByRole('option').or(page.getByRole('listitem')).filter({ hasText: 'EdgeCasesShell' }).first().click()
  await expect(page).toHaveURL(/\/shells\/.+element=/)
  await expect(page.getByText('Motor.SerialNumber')).toBeVisible()
})

test('shows a read-only past state', async ({ page }) => {
  await page.goto(`/targets/${targetId}/shells/${key(edgeCasesShell)}`)
  await page.getByRole('button', { name: 'Now' }).click()
  // Today: the newest state, shown read-only.
  await page.locator('button[aria-current="date"]').click()
  await expect(page.getByText(/Read-only view of the state on/)).toBeVisible()
  // A past state offers no change to the live shell, deleting it included.
  await page.getByRole('main').getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Copy shell' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Delete shell' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Expand all' }).click()
  await treeItem(page, 'SimpleString').click()
  await expect(page.getByRole('button', { name: 'Apply' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to now' }).click()
  await expect(page.getByText(/Read-only view of the state on/)).toHaveCount(0)
})

test('runs app views of a past state read-only', async ({ page }) => {
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}?tab=overview`)
  const widget = page.locator('[data-test="overview-widget-view"]').filter({ hasText: 'Digital Nameplate' }).first()
  const nameplate = page.frameLocator('iframe[title="App: Digital Nameplate"]').first()
  // Now: the target takes writes, so the app gets `mode: edit` and shows its pencils (ADR 0059).
  await widget.scrollIntoViewIfNeeded()
  await expect(nameplate.getByRole('button', { name: 'Edit Serial number' })).toBeVisible()

  // A past state is read-only, in apps too: they get `mode: view`. The date
  // is picked in the Submodels tab and stays when the Overview opens again.
  await page.getByRole('tab', { name: 'Submodels' }).click()
  await page.getByRole('button', { name: 'Now' }).click()
  await page.locator('button[aria-current="date"]').click()
  await expect(page.getByText(/Read-only view of the state on/)).toBeVisible()
  await page.getByRole('tab', { name: 'Overview' }).click()
  await widget.scrollIntoViewIfNeeded()
  await expect(nameplate.locator('[data-field="SerialNumber"]')).toContainText('SN-2024-DM3000-0042')
  await expect(nameplate.getByRole('button', { name: 'Edit Serial number' })).toHaveCount(0)
})

test('closes menus on a click on the other side of an app frame\'s border', async ({ page }) => {
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}?tab=overview`)
  const widget = page.locator('[data-test="overview-widget-view"]').filter({ hasText: 'Digital Nameplate' }).first()
  const frameElement = widget.locator('iframe[title="App: Digital Nameplate"]')
  const nameplate = page.frameLocator('iframe[title="App: Digital Nameplate"]').first()
  const title = widget.getByText('Digital Nameplate', { exact: true }).first()

  // The app's menu closes on a click in Studio's page beside the frame (closeMenusOnBlur in mountApp).
  await clickInFrame(frameElement, nameplate.getByRole('button', { name: 'Edit Serial number' }))
  const appMenu = nameplate.locator('[data-test="edit-menu"]')
  await expect(appMenu).toBeVisible()
  await title.click()
  await expect(appMenu).toBeHidden()

  // Studio's menu closes on a click in the app (app/plugins/frame-clicks.client.ts).
  await widget.locator('[data-test="overview-widget-menu"]').click()
  const studioMenu = page.locator('.v-overlay--active').filter({ has: page.getByText('Move earlier', { exact: true }) })
  await expect(studioMenu).toBeVisible()
  await clickInFrame(frameElement, nameplate.locator('[data-field="SerialNumber"]'))
  await expect(studioMenu).toBeHidden()
})

test('exports a shell and imports the export again', async ({ page }) => {
  await page.goto(`/targets/${targetId}/shells/${key(edgeCasesShell)}`)
  await page.getByRole('button', { name: 'Export' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('link').filter({ hasText: '.json' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('EdgeCasesShell.json')
  const content = await readFile((await file.path())!)

  await page.goto(`/targets/${targetId}`)
  await page.getByRole('button', { name: 'Import' }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: 'edge-cases.json', mimeType: 'application/json', buffer: content })
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click()
  // A single imported shell opens right away.
  await expect(page).toHaveURL(new RegExp(`/shells/${key(edgeCasesShell)}$`))
  await expect(page.getByText(/^Imported /)).toBeVisible()
})

test('opens a shell\'s actions by right-click on its list row', async ({ page }) => {
  await page.goto(`/targets/${targetId}/shells/${key(edgeCasesShell)}`)
  // Right-click opens all of the shell's actions at the pointer; the open shell stays open (ADR 0059).
  await page.getByRole('link').filter({ hasText: motorShell }).click({ button: 'right' })
  await expect(page.getByRole('listitem').filter({ hasText: 'Copy shell' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Delete shell' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/shells/${key(edgeCasesShell)}`))

  // Edit opens the shell, then its form.
  await page.getByRole('listitem').filter({ hasText: /^Edit$/ }).click()
  await expect(page).toHaveURL(new RegExp(`/shells/${key(motorShell)}`))
  await expect(page.getByText('Edit shell')).toBeVisible()
})

test('deletes a shell only after confirmation', async ({ page }) => {
  const fixture = await readFile(new URL('../../../test-setup/fixtures/open/IESEDriveMotorDM3000.aasx', import.meta.url))
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}`)
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByText('Delete shell').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete shell' }).click()
  await expect(page).toHaveURL(new RegExp(`/targets/${targetId}/shells$`))

  // Restore the fixture through the upload route.
  const api = await studioApi(page)
  const session = await (await api.get('/session')).json() as { csrfToken: string }
  const response = await page.request.post(`/api/studio/v1/targets/${targetId}/uploads?fileName=motor.aasx`, {
    headers: { 'Origin': new URL(page.url()).origin, 'X-CSRF-Token': session.csrfToken, 'Content-Type': 'application/aasx+xml' },
    data: fixture,
  })
  expect(response.status(), await response.text()).toBe(201)
})

test('lists concept descriptions and saves settings per user', async ({ page }) => {
  await page.goto(`/targets/${targetId}/concepts`)
  await expect(page.getByRole('heading', { name: 'Concept descriptions' })).toBeVisible()
  await expect(page.locator('tbody tr').first()).toBeVisible()

  await page.goto(`/targets/${targetId}/concepts?panel=settings`)
  // The choice is saved with a request; reload only once it was saved.
  const saved = page.waitForResponse(response => response.url().endsWith('/api/studio/v1/me/preferences') && response.request().method() === 'PUT')
  await page.getByRole('button', { name: 'Dark' }).click()
  expect((await saved).ok()).toBe(true)
  await page.reload()
  await expect(page.locator('.v-application')).toHaveClass(/v-theme--dark/)
  // Back to the system theme, saved before the next test reads the preferences.
  const restored = page.waitForResponse(response => response.url().endsWith('/api/studio/v1/me/preferences') && response.request().method() === 'PUT')
  await page.getByRole('button', { name: 'System' }).click()
  expect((await restored).ok()).toBe(true)
})

test('shows a problem, not a server error, for a target that is gone', async ({ page }) => {
  // Rendered on the server: the failed query keeps its error for the page.
  const response = await page.goto('/targets/no-such-target/shells')
  expect(response?.status()).toBe(200)
  await expect(page.getByText('This item does not exist (anymore).')).toBeVisible()
})
