// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { key, registerOpenEnvironment, signIn, waitForHydration } from './support'

// The server-rendered page reserves the app bar, the rail and the shell list,
// so it does not move when it hydrates (patches/README.md). Requested without
// client hints, as on a first visit or in browsers that send none.

const motorShell = 'urn:fraunhofer:iese:dte:aas:drivemotor-dm3000:001'
/** The details pane, not the frame's end edge, a hidden drawer at the same side. */
const detailsPane = 'nav.v-navigation-drawer--right.v-navigation-drawer--active:not([aria-hidden="true"])'

/** The layout offsets the server rendered on `v-main`, in pixels. */
function mainOffsets (html: string) {
  const style = /class="v-main(?:\s[^"]*)?"[^>]*style="([^"]*)"/.exec(html)?.[1] ?? ''
  const offset = (name: string) => Number(new RegExp(String.raw`--v-layout-${name}:(\d+)px`).exec(style)?.[1] ?? Number.NaN)
  return { top: offset('top'), left: offset('left') }
}

test('renders a page opened from Settings and restores Settings on Back', async ({ page }) => {
  await signIn(page, 'studio-admin')
  await page.goto('/?panel=settings')
  const settings = page.getByRole('heading', { name: 'Settings', exact: true })
  const about = page.getByRole('heading', { name: /^About / })
  await expect(settings).toBeVisible()

  await page.getByRole('link', { name: 'About', exact: true }).click()
  await expect(page).toHaveURL(/\/about$/)
  await expect(about).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/\?panel=settings$/)
  await expect(settings).toBeVisible()
})

test('updates branding in an open Studio tab when it regains focus', async ({ page }) => {
  await page.goto('/about')
  await waitForHydration(page)
  await expect(page.getByRole('heading', { name: 'About BaSyx Studio', exact: true })).toBeVisible()

  await page.route('**/api/studio/v1/context', async route => {
    const response = await route.fetch()
    const context = await response.json()
    await route.fulfill({
      response,
      json: {
        ...context,
        product: { ...context.product, name: 'Renamed Twin Studio' },
        branding: { ...context.branding, revision: 'updated-branding' },
      },
    })
  })
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))

  await expect(page.getByRole('heading', { name: 'About Renamed Twin Studio', exact: true })).toBeVisible()
})

test('reserves the app bar and the drawers in server-rendered pages', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const targetId = await registerOpenEnvironment(page, 'E2E layout environment')

  // The frame's compact app bar (48 px) on top, the rail (56 px) on the left.
  const targets = await (await page.request.get('/')).text()
  expect(mainOffsets(targets)).toEqual({ top: 48, left: 56 })

  // And the shell list (340 px) beside the rail.
  const shell = await (await page.request.get(`/targets/${targetId}/shells/${key(motorShell)}`)).text()
  expect(mainOffsets(shell)).toEqual({ top: 48, left: 396 })

  // And the page does not move once it is interactive.
  await page.addInitScript(() => {
    const shifts: number[] = []
    Object.assign(window, { layoutShifts: shifts })
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) {
        shifts.push(entry.value)
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}`)
  await expect(page.getByRole('heading', { name: 'Servo Motor DM-3000 (Fraunhofer IESE)' })).toBeVisible()
  const shift = await page.evaluate(() => (window as unknown as { layoutShifts: number[] }).layoutShifts.reduce((sum, value) => sum + value, 0))
  expect(shift).toBeLessThan(0.1)
})

test('opens the details pane only with something to show, and only on the tree\'s tab (D1, D2)', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const targetId = await registerOpenEnvironment(page, 'E2E layout environment')
  const details = page.locator(detailsPane)

  // Growing past the breakpoint where the pane stops floating does not open it.
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}`)
  await expect(page.getByRole('heading', { name: 'Servo Motor DM-3000 (Fraunhofer IESE)' })).toBeVisible()
  await page.setViewportSize({ width: 1600, height: 900 })
  await expect(details).toHaveCount(0)

  await page.getByRole('tree').locator('.v-list-item-title').getByText('Nameplate', { exact: true }).click()
  await expect(details).toHaveCount(1)
  await page.getByRole('tab', { name: 'Overview' }).click()
  await expect(details).toHaveCount(0)
  await page.getByRole('tab', { name: 'Submodels' }).click()
  await expect(details).toHaveCount(1)
})

test('lays out the shell header by the width the content area has (H2 to H4, ADR 0060)', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const targetId = await registerOpenEnvironment(page, 'E2E layout environment')
  const header = page.locator('[data-test="resource-header"]')
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}`)

  // Wide: the actions with their labels, beside the title.
  await expect(header.getByRole('button', { name: 'Export' })).toHaveText(/Export/)
  await expect(header.getByRole('button', { name: 'Edit' })).toHaveText(/Edit/)
  const title = (await header.getByRole('heading').boundingBox())!
  const exportButton = (await header.getByRole('button', { name: 'Export' }).boundingBox())!
  expect(Math.abs((exportButton.y + exportButton.height / 2) - (title.y + title.height / 2))).toBeLessThan(24)

  // The details pane takes 440 px: medium, the actions as icons.
  await page.getByRole('tree').locator('.v-list-item-title').getByText('Nameplate', { exact: true }).click()
  await expect(page.locator(detailsPane)).toHaveCount(1)
  await expect(header.getByRole('button', { name: 'Export' })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Export' })).toHaveText('')

  // Narrow: everything in the menu, the title with most of the header's width.
  await page.setViewportSize({ width: 1300, height: 900 })
  await expect(header.getByRole('button', { name: 'Export' })).toHaveCount(0)
  await header.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByText('AASX package', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  const box = (await header.boundingBox())!
  expect((await header.getByRole('heading').boundingBox())!.width).toBeGreaterThan(box.width - 200)

  // A view that fills the height starts with the header collapsed to one
  // line, without the meta line; the toggle expands it for that view only.
  await page.setViewportSize({ width: 1600, height: 900 })
  await expect(header.getByText(/^\d+ submodels?$/)).toBeVisible()
  await header.getByRole('tab', { name: 'JSON' }).click()
  await expect(header.getByText(/^\d+ submodels?$/)).toHaveCount(0)
  await expect.poll(async () => (await header.boundingBox())!.height).toBeLessThan(60)
  await header.locator('[data-test="header-toggle"]').click()
  await expect(header.getByText(/^\d+ submodels?$/)).toBeVisible()
  await header.locator('[data-test="header-toggle"]').click()
  await expect(header.getByText(/^\d+ submodels?$/)).toHaveCount(0)
  await page.getByRole('tab', { name: 'Submodels' }).click()
  await expect(header.getByText(/^\d+ submodels?$/)).toBeVisible()

  // Edit opens the form in the drawer of the Submodels tab and is only there.
  await page.getByRole('tab', { name: 'Overview' }).click()
  await expect(header.getByRole('button', { name: 'Edit' })).toHaveCount(0)
})

test('puts the header actions into ⋮ before the shell tabs fold into More (ADR 0060)', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const targetId = await registerOpenEnvironment(page, 'E2E tab folding environment')
  const header = page.locator('[data-test="resource-header"]')

  // With JSON open the header is one row with the tabs and the actions,
  // which are also in the expanded header: they make room for the views.
  await page.setViewportSize({ width: 600, height: 800 })
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}?tab=json`)
  await expect(header.getByRole('button', { name: 'More actions' })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Export' })).toHaveCount(0)
  for (const name of ['Submodels', 'Overview', 'Changes', 'JSON']) {
    await expect(header.getByRole('tab', { name })).toBeVisible()
  }
  await expect(page.locator('[data-test="tab-more"]')).toHaveCount(0)

  // With room again, they come back.
  await page.setViewportSize({ width: 1600, height: 800 })
  await expect(header.getByRole('button', { name: 'Export' })).toBeVisible()
})

test('shows one tab named after the open view on phones, with all views in its menu (ADR 0060)', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const targetId = await registerOpenEnvironment(page, 'E2E phone tabs environment')
  const header = page.locator('[data-test="resource-header"]')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/targets/${targetId}/shells/${key(motorShell)}`)
  await expect(header.getByRole('tab')).toHaveCount(1)
  await expect(header.getByRole('tab', { name: 'Submodels' })).toBeVisible()

  await page.locator('[data-test="tab-more"]').click()
  const menu = page.locator('.v-overlay--active').filter({ has: page.getByText('Overview', { exact: true }) })
  await menu.getByText('Overview', { exact: true }).click()
  // Once the menu has closed and the Overview shows, the selection still holds.
  await expect(menu).toHaveCount(0)
  await expect(page.locator('[data-test="overview-widget-view"]').filter({ hasText: 'Digital Nameplate' }).first()).toBeVisible()
  await expect(header.getByRole('tab')).toHaveCount(1)
  await expect(header.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/tab=overview/)
})

test('hides rail items behind More, and moves there the ones that do not fit', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const targetId = await registerOpenEnvironment(page, 'E2E rail environment')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`/targets/${targetId}`)
  const submodels = page.getByRole('link', { name: 'Submodels' })
  await expect(submodels).toBeVisible()

  // Hidden from the rail, the item is in More, from where it comes back.
  await submodels.click({ button: 'right' })
  await page.getByText('Hide from rail').click()
  await expect(submodels).toHaveCount(0)
  await page.getByLabel('More infrastructure apps').click()
  await page.getByLabel('Show in rail').click()
  await expect(submodels).toBeVisible()
  await page.keyboard.press('Escape')

  // Home and Shells can not be hidden: they keep the browser's menu.
  expect(await page.getByRole('link', { name: 'Home', exact: true }).evaluate(element => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    element.dispatchEvent(event)
    return event.defaultPrevented
  })).toBe(false)

  // In a low window, the rail never scrolls: what does not fit is behind
  // its group's More. Hosted Studio has no Studio group without installed
  // global pages (Local Servers and App Builder are desktop only), so here
  // it is the infrastructure's.
  await page.setViewportSize({ width: 1280, height: 360 })
  await expect(page.getByLabel('More Studio apps')).toHaveCount(0)
  // The rail lays itself out again as the window shrinks, its items sliding
  // in and out, so a More that slides out may still be there for a moment.
  const more = page.getByLabel('More infrastructure apps').and(page.locator(':not(.slide-y-transition-leave-active)'))
  await expect(more).toBeVisible()
  await expect.poll(async () => more.evaluate(element => {
    const content = element.closest('.v-list')?.parentElement
    return content ? content.scrollHeight - content.clientHeight : Number.POSITIVE_INFINITY
  }), { timeout: 10_000 }).toBeLessThanOrEqual(0)
})
