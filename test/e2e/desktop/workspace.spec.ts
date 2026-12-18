// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ElectronApplication, Page } from '@playwright/test'
import { copyFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { chooseFiles as chooseNativeFiles, closeStudio, fixture, launchStudio, openPackage as openNativePackage } from './support'

// MVP-2 definition of done 5 in the packaged desktop app: open a local AASX
// package, edit, save, save as, and be asked before losing unsaved changes.
// Native dialogs are replaced in the main process; everything else is real.

async function contentXml (path: string): Promise<string> {
  const entries = unzipSync(new Uint8Array(await readFile(path)), { filter: entry => entry.name.endsWith('.xml') && entry.name.startsWith('aasx/') })
  return Object.values(entries).map(bytes => strFromU8(bytes)).join('\n')
}

let app: ElectronApplication
let window: Page
let directory: string

test.beforeEach(async () => {
  ({ app, window, directory } = await launchStudio())
})

test.afterEach(async () => {
  await closeStudio(app)
})

async function chooseFiles (open: string, save?: string) {
  await chooseNativeFiles(app, open, save)
}

/** Edits SerialNumber; `select` clicks it in the tree (a second click would deselect it). */
async function editSerialNumber (value: string, select = true) {
  if (select) {
    // The tree selects the first submodel once the package opens, which can
    // replace a click that came just before; click until it is selected.
    const item = window.getByRole('treeitem', { name: /^SerialNumber / })
    await expect(async () => {
      await item.getByText('SerialNumber', { exact: true }).click()
      await expect(item).toHaveAttribute('aria-selected', 'true', { timeout: 2000 })
    }).toPass()
  }
  // The details drawer shows the form with its toggle on Edit; choosing it again keeps it.
  await window.locator('[data-test="details-edit"]').click()
  const field = window.getByRole('textbox', { name: 'Value', exact: true })
  await field.fill(value)
  await window.getByRole('button', { name: 'Apply' }).click()
  await expect(window.getByText('Applied. Save the package to keep the change.')).toBeVisible()
  await expect(window.getByText('Unsaved changes', { exact: true })).toBeVisible()
}

async function openPackage (path: string) {
  await openNativePackage(window)
  return path
}

test('starts an empty package from a fresh profile', async () => {
  const create = window.getByRole('button', { name: 'New package' })
  await expect(create).toBeVisible()
  await create.click()
  await expect(window).toHaveURL(/\/targets\/ws-[^/]+\/shells/)
  await expect(window.getByRole('button', { name: 'Package actions' })).toBeVisible()
})

test('opens a package, edits a value, saves and saves as', async () => {
  const path = join(directory, 'motor.aasx')
  const copy = join(directory, 'motor-copy.aasx')
  await copyFile(fixture, path)
  await chooseFiles(path, copy)
  await openPackage(path)

  await editSerialNumber('SN-E2E-0001')
  await window.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(window.getByText('Saved', { exact: true })).toBeVisible()
  expect(await contentXml(path)).toContain('SN-E2E-0001')

  await editSerialNumber('SN-E2E-0002', false)
  // Save as and Close are in the package bar's menu.
  await window.getByRole('banner').getByRole('button', { name: 'Package actions' }).click()
  await window.getByText('Save as…', { exact: true }).click()
  await expect(window.getByText('motor-copy.aasx').first()).toBeVisible()
  expect(await contentXml(copy)).toContain('SN-E2E-0002')
  // Save As leaves the original file as it was.
  expect(await contentXml(path)).not.toContain('SN-E2E-0002')
})

test('asks before closing a package or the window with unsaved changes', async () => {
  const path = join(directory, 'unsaved.aasx')
  await copyFile(fixture, path)
  await chooseFiles(path)
  await openPackage(path)
  await editSerialNumber('SN-E2E-UNSAVED')

  // Closing the package in the app asks first.
  await window.getByRole('banner').getByRole('button', { name: 'Package actions' }).click()
  await window.getByText('Close package', { exact: true }).click()
  await expect(window.getByText('Close unsaved.aasx?')).toBeVisible()
  await window.getByRole('button', { name: 'Cancel' }).click()

  // Closing the window asks the main process, which asks the user.
  await app.evaluate(({ dialog }) => {
    const calls: unknown[] = []
    Object.assign(globalThis, { studioE2eMessageBoxes: calls })
    dialog.showMessageBox = (async (...args: unknown[]) => {
      calls.push(args.at(-1))
      return { response: 0, checkboxChecked: false }
    }) as typeof dialog.showMessageBox
  })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())
  await expect.poll(() => app.evaluate(() => (globalThis as { studioE2eMessageBoxes?: unknown[] }).studioE2eMessageBoxes?.length ?? 0)).toBe(1)
  // "Cancel" keeps the window open with the unsaved change.
  await expect(window.getByText('Unsaved changes', { exact: true })).toBeVisible()
  expect(await contentXml(path)).not.toContain('SN-E2E-UNSAVED')
})

test('opens a row\'s actions by right-click with two packages open', async () => {
  const first = join(directory, 'motor.aasx')
  const second = join(directory, 'drive.aasx')
  await copyFile(fixture, first)
  await copyFile(fixture, second)
  await chooseFiles(first)
  await openPackage(first)
  const firstTarget = /\/targets\/(ws-[^/]+)/.exec(window.url())![1]!
  await window.getByRole('link', { name: 'Studio home' }).click()
  await chooseFiles(second)
  await openPackage(second)

  // Two packages: the shell list shows a group for each. A row of the other
  // package opens that package's actions at the pointer (ADR 0059).
  await window.getByRole('navigation').getByText('motor.aasx', { exact: true }).click()
  const row = window.locator(`a[href*="/targets/${firstTarget}/shells/"]`).first()
  await row.click({ button: 'right' })
  await expect(window.getByRole('listitem').filter({ hasText: 'Copy shell' })).toBeVisible()
  await window.getByRole('listitem').filter({ hasText: /^Edit$/ }).click()
  await expect(window).toHaveURL(new RegExp(`/targets/${firstTarget}/shells/`))
  await expect(window.getByText('Edit shell')).toBeVisible()
})
