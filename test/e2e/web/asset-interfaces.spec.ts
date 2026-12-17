// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { FrameLocator, Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { expect, test } from '@playwright/test'
import { clickInFrame, key, openTargetUrl, registerOpenEnvironment, setAtSource, signIn, studioApi } from './support'

// The bundled Asset Interfaces app on the power meter demo of the test
// environment (test-setup/fixtures/open/studio-asset-interfaces.json): the AID
// and AIMC views, the Node-RED export, and the shell's Asset Interfaces page,
// where the OPC UA form edits a node ID and a transformation's
// blocks run in Lua (wasmoon, in a worker of the app's sandboxed frame).
// Nothing is saved: the editor's draft is discarded. Run `pnpm build` first.

test.describe.configure({ mode: 'serial' })

const shell = 'urn:studio:test:aas:asset-interfaces'
const aid = 'urn:studio:test:sm:asset-interfaces:aid'
const aimc = 'urn:studio:test:sm:asset-interfaces:aimc'
let targetId: string

async function openView (page: Page, submodelId: string, title: string): Promise<FrameLocator> {
  await page.goto(`/targets/${targetId}/shells/${key(shell)}?submodel=${key(submodelId)}&mode=visualization`)
  const frame = page.frameLocator(`iframe[title="App: ${title}"]`).first()
  await expect(frame.locator('[data-test="interface-count"], [data-test="mapping-count"]').first()).toBeVisible({ timeout: 30_000 })
  return frame
}

test.beforeEach(async ({ page }) => {
  await signIn(page, 'studio-admin')
  targetId = await registerOpenEnvironment(page, 'E2E asset interfaces environment')
})

test('shows the power meter\'s interfaces and mappings and exports them as a Node-RED flow', async ({ page }) => {
  const description = await openView(page, aid, 'Asset Interfaces Description')
  await expect(description.locator('[data-test="interface-count"]')).toHaveText('Interfaces: 4')
  // In the repository's order.
  await expect(description.locator('[data-test="binding"]')).toHaveCount(4)
  expect((await description.locator('[data-test="binding"]').allTextContents()).map(text => text.trim()).toSorted()).toEqual(['HTTP', 'MQTT', 'Modbus', 'OPC UA'])

  const mappings = await openView(page, aimc, 'Asset Interfaces Mapping')
  await expect(mappings.locator('[data-test="mapping-count"]')).toHaveText('Mappings: 4')
  await expect(mappings.locator('[data-test="mapping"]')).toHaveCount(4)

  const download = page.waitForEvent('download')
  await clickInFrame(page.locator('iframe[title="App: Asset Interfaces Mapping"]').first(), mappings.locator('[data-test="export-node-red"]'))
  const file = await download
  expect(file.suggestedFilename()).toBe('AssetInterfacesMappingConfiguration.node-red.json')
  const flow = JSON.parse(await readFile(await file.path(), 'utf8')) as Array<{ type: string, env?: Array<{ name: string }> }>
  const tabs = flow.filter(node => node.type === 'tab')
  expect(tabs).toHaveLength(4)
  expect(tabs[0]!.env!.map(variable => variable.name)).toEqual(['AAS_REPOSITORY_URL', 'AAS_TOKEN'])
  expect(flow.map(node => node.type)).toEqual(expect.arrayContaining(['mqtt in', 'http request', 'modbus-read', 'OpcUa-Client', 'join']))
  // What the flow needs, as a Studio notification.
  await expect(page.getByText(/It needs node-red-contrib-modbus, node-red-contrib-opcua\./)).toBeVisible()
})

test('edits a node ID and tests a transformation\'s blocks in Lua on the shell\'s page', async ({ page }) => {
  // Wide enough that the bar shows its buttons' text.
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
  // A tab of the shell's page, as the shell has an AID (ADR 0060).
  await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
  const app = page.frameLocator('iframe[title="App: Asset Interfaces"]').first()
  const frame = page.locator('iframe[title="App: Asset Interfaces"]').first()
  await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })
  await expect(app.locator('[data-test="submodel-select"]')).toContainText('AssetInterfacesDescription')

  // The interface's title opens the list of all of them.
  const interfaces = app.locator('[data-test="interface-item"]')
  const listMenu = app.locator('[data-test="list-menu"]')
  await expect(interfaces).toHaveCount(0)
  await clickInFrame(frame, listMenu)
  await expect(interfaces).toHaveCount(4)
  await expect(listMenu).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(interfaces).toHaveCount(0)
  await expect(listMenu).toHaveAttribute('aria-expanded', 'false')

  // A new interface in three steps; Studio then counts the change.
  await clickInFrame(frame, app.locator('[data-test="add-interface"]'))
  await clickInFrame(frame, app.locator('[data-test="add-mqtt"]'))
  await app.locator('[data-test="new-interface-name"] input').fill('PM-200 MQTT 2')
  await clickInFrame(frame, app.locator('[data-test="new-interface-next"]'))
  await expect(app.locator('[data-test="new-interface-dialog"] [data-test="connection"]')).toBeVisible()
  // Typed key by key, the endpoint field keeps the focus.
  const base = app.locator('[data-test="new-interface-dialog"] [data-test="field-base"] input')
  await base.fill('')
  await base.pressSequentially('mqtt://broker:1883')
  await expect(base).toHaveValue('mqtt://broker:1883')
  await expect(base).toBeFocused()
  await clickInFrame(frame, app.locator('[data-test="new-interface-next"]'))
  await expect(app.locator('[data-test="new-interface-dialog"] [data-test="security"]')).toBeVisible()
  await clickInFrame(frame, app.locator('[data-test="new-interface-create"]'))
  await expect(app.locator('[data-test="interface-title"]')).toHaveText('PM-200 MQTT 2')
  await expect(page.locator('[data-test="shell-tab-discard"]')).toBeVisible()
  await clickInFrame(frame, listMenu)
  await expect(interfaces).toHaveCount(5)
  await expect(interfaces.filter({ hasText: 'PM-200 MQTT 2' }).locator('[data-test="item-unsaved"]')).toHaveCount(1)

  // OPC UA: the node ID's parts, the row opened with the keyboard.
  await clickInFrame(frame, interfaces.filter({ hasText: 'PM-200 OPC UA' }))
  const row = app.locator('[data-test="property-row"]').first()
  await row.focus()
  await row.press('Enter')
  await expect(app.locator('[data-test="opcua-namespace"] input')).toHaveValue('2')
  await expect(app.locator('[data-test="opcua-identifier"] input')).toHaveValue('Device.Temperature')
  await app.locator('[data-test="opcua-identifier"] input').fill('Device.Temperature2')
  await expect(app.locator('[data-test="opcua-identifier"]')).toContainText('Written as ?id=ns=2;s=Device.Temperature2')
  await clickInFrame(frame, app.locator('[data-test="opcua-type"]'))
  await clickInFrame(frame, app.getByRole('option', { name: 'Numeric' }))
  await expect(app.locator('[data-test="opcua-identifier"]')).toContainText('A numeric identifier has digits only.')
  await clickInFrame(frame, app.locator('[data-test="property-cancel"]'))

  // Mappings: Add block turns the pairs into a transformation; Delete removes the block again.
  // Switching to the mappings drops the new interface, after asking.
  await clickInFrame(frame, app.locator('[data-test="page-mappings"]'))
  await clickInFrame(frame, app.locator('[data-test="confirm-switch"]'))
  await expect(page.locator('[data-test="shell-tab-discard"]')).toHaveCount(0)
  await expect(app.locator('[data-test="mapping-title"]')).toHaveText('Mapping 1', { timeout: 30_000 })
  await clickInFrame(frame, app.locator('[data-test="graph-add-block"]'))
  await clickInFrame(frame, app.locator('[data-test="add-block-abs"]'))
  await expect(app.locator('[data-test="graph-block"]')).toHaveCount(1)
  await page.keyboard.press('Delete')
  await expect(app.locator('[data-test="graph-block"]')).toHaveCount(0)
  await expect(app.locator('.vue-flow__edge[data-id="wire:sink:power_total"]')).toHaveCount(1)
  await clickInFrame(frame, app.locator('[data-test="open-test"]'))
  await expect(app.locator('[data-test="test-waiting"]')).toBeVisible()

  await app.locator('[data-test="test-input"] input').first().fill('1830.5')
  const outputs = app.locator('[data-test="test-output"]')
  await expect(outputs.first()).toContainText('power_total1830.5', { timeout: 30_000 })
  await expect(outputs.nth(1)).toContainText('not written')
  await clickInFrame(frame, app.locator('[data-test="test-close"]'))

  // A block on the wire into power_total: the graph shows each node's value.
  // A level wire has a box 0 px high, which Playwright takes as hidden.
  await app.locator('.vue-flow__edge[data-id="wire:sink:power_total"]').click({ force: true })
  await clickInFrame(frame, app.locator('[data-test="insert-block"]'))
  await clickInFrame(frame, app.locator('[data-test="add-block-unit"]'))
  await expect(app.locator('[data-test="graph-block"]')).toHaveCount(1)
  await expect(app.locator('[data-test="flow-panel"]')).toBeVisible()
  await expect(app.locator('[data-test="graph-block"] [data-test="graph-value"]')).toContainText('1.8305', { timeout: 30_000 })
  // The block's details lie over the page; a click beside them closes them.
  await app.locator('.v-navigation-drawer__scrim').click({ position: { x: 20, y: 300 } })
  await expect(app.locator('[data-test="flow-panel"]')).toHaveCount(0)

  // A block's right-click menu copies it; Ctrl+V adds the copy at the pointer, and its menu removes it.
  const blocks = app.locator('[data-test="graph-block"]')
  await blocks.first().click({ button: 'right' })
  await clickInFrame(frame, app.locator('[data-test="menu-copy"]'))
  // Keys go to the graph once the menu has closed and given the focus back.
  await expect(app.locator('[data-test="menu-copy"]')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+v')
  await expect(blocks).toHaveCount(2)
  await app.locator('.v-navigation-drawer__scrim').click({ position: { x: 20, y: 300 } })
  await blocks.nth(1).click({ button: 'right' })
  await clickInFrame(frame, app.locator('[data-test="menu-remove"]'))
  await expect(blocks).toHaveCount(1)

  // A Lua function block on the same wire: the code typed in its drawer runs in the graph,
  // a syntax error shows at its line, and the failed test run marks the block.
  await app.locator('.vue-flow__edge[data-id="wire:sink:power_total"]').click({ force: true })
  await clickInFrame(frame, app.locator('[data-test="insert-block"]'))
  await clickInFrame(frame, app.locator('[data-test="add-block-lua"]'))
  const luaBlock = blocks.filter({ hasText: 'Lua function' })
  await expect(luaBlock).toHaveCount(1)
  const code = app.locator('[data-test="block-code"] .monaco-editor')
  await expect(code).toBeVisible({ timeout: 30_000 })
  // The code is one line: End and Backspace clear it, where Meta+A in Monaco differs between platforms.
  const replaceCode = async (text: string) => {
    await code.locator('.view-lines').click()
    await page.keyboard.press('End')
    for (let count = 0; count < 20; count++) {
      await page.keyboard.press('Backspace')
    }
    await page.keyboard.type(text)
  }
  await replaceCode('return in1 * 2')
  await expect(luaBlock.locator('[data-test="graph-value"]')).toContainText('3.661', { timeout: 30_000 })
  await replaceCode('return in1 +')
  await expect(app.locator('[data-test="block-code-error"]')).toContainText('Line 1', { timeout: 30_000 })
  await expect(luaBlock.locator('[data-test="block-problem"]')).toBeVisible({ timeout: 30_000 })
  await app.locator('.v-navigation-drawer__scrim').click({ position: { x: 20, y: 300 } })
  await expect(app.locator('[data-test="flow-panel"]')).toHaveCount(0)
  await luaBlock.click({ button: 'right' })
  await clickInFrame(frame, app.locator('[data-test="menu-remove"]'))
  await expect(blocks).toHaveCount(1)

  // The Lua the blocks wrote, in Monaco.
  await clickInFrame(frame, app.locator('[data-test="layout-transformation"]'))
  await expect(app.locator('[data-test="transformation-state"]')).toHaveText('Written by blocks')
  await expect(app.locator('[data-test="lua-code"] .monaco-editor')).toBeVisible({ timeout: 30_000 })
  await expect(app.locator('[data-test="lua-code"]')).toContainText('aimc_main')

  // Nothing is saved: Studio's Discard drops the blocks.
  await page.locator('[data-test="shell-tab-discard"]').click()
  await page.locator('[data-test="shell-tab-discard-confirm"]').click()
  await expect(app.locator('[data-test="transformation-view"]')).toHaveCount(0)
  await expect(app.locator('[data-test="mapping-pane"]')).toContainText('Pairs by ID')
  await expect(page.locator('[data-test="shell-tab-discard"]')).toHaveCount(0)
  await clickInFrame(frame, app.locator('[data-test="page-interfaces"]'))
  await clickInFrame(frame, listMenu)
  await expect(interfaces).toHaveCount(4)
})

test('adds the OPC UA security schemes to a new OPC UA interface, and to OPC UA interfaces only', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 })
  await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
  await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
  const app = page.frameLocator('iframe[title="App: Asset Interfaces"]').first()
  const frame = page.locator('iframe[title="App: Asset Interfaces"]').first()
  await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })
  const listMenu = app.locator('[data-test="list-menu"]')
  const interfaces = app.locator('[data-test="interface-item"]')

  // An MQTT interface offers the WoT schemes, not OPC UA's.
  await clickInFrame(frame, listMenu)
  await clickInFrame(frame, interfaces.filter({ hasText: 'PM-200 MQTT' }))
  await clickInFrame(frame, app.locator('[data-test="edit-security"]'))
  await clickInFrame(frame, app.locator('[data-test="section-sheet"] [data-test="add-scheme"]'))
  await expect(app.locator('[data-test="add-scheme-apikey_sc"]')).toBeVisible()
  await expect(app.locator('[data-test="add-scheme-opcua_channel_sc"], [data-test="add-scheme-opcua_authentication_sc"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await clickInFrame(frame, app.locator('[data-test="section-close"]'))

  // A new OPC UA interface: both schemes come first, with their choices.
  await clickInFrame(frame, app.locator('[data-test="add-interface"]'))
  await clickInFrame(frame, app.locator('[data-test="add-opcua"]'))
  const dialog = app.locator('[data-test="new-interface-dialog"]')
  await dialog.locator('[data-test="new-interface-name"] input').fill('Secured controller')
  await clickInFrame(frame, dialog.locator('[data-test="new-interface-next"]'))
  await dialog.locator('[data-test="field-base"] input').fill('opc.tcp://controller:4840')
  await clickInFrame(frame, dialog.locator('[data-test="new-interface-next"]'))
  await clickInFrame(frame, dialog.locator('[data-test="add-scheme"]'))
  const offered = app.locator('[data-test^="add-scheme-"]')
  await expect(offered.first()).toHaveAttribute('data-test', 'add-scheme-opcua_channel_sc')
  await expect(offered.nth(1)).toHaveAttribute('data-test', 'add-scheme-opcua_authentication_sc')
  await clickInFrame(frame, app.locator('[data-test="add-scheme-opcua_channel_sc"]'))
  await expect(offered).toHaveCount(0)
  await clickInFrame(frame, dialog.locator('[data-test="add-scheme"]'))
  await clickInFrame(frame, app.locator('[data-test="add-scheme-opcua_authentication_sc"]'))
  await expect(offered).toHaveCount(0)
  for (const title of ['OPC UA secure channel', 'OPC UA user authentication']) {
    await clickInFrame(frame, dialog.locator('[data-test="scheme"]').filter({ hasText: title }).locator('.v-expansion-panel-title'))
  }
  const field = (name: string) => dialog.locator(`[data-test="scheme-field-${name}"] input[type="text"]`)
  for (const [name, value] of [['uav_securityMode', 'SignAndEncrypt'], ['uav_userIdentityToken', 'username']] as const) {
    await clickInFrame(frame, field(name))
    await clickInFrame(frame, app.getByRole('option', { name: value, exact: true }))
    await expect(field(name)).toHaveValue(value)
  }
  // A policy that is not in the list, such as its URI, can be typed.
  await field('uav_securityPolicy').fill('http://opcfoundation.org/UA/SecurityPolicy#Basic256Sha256')
  await field('uav_securityPolicy').press('Enter')
  await clickInFrame(frame, dialog.locator('[data-test="endpoint-security"]'))
  for (const title of ['OPC UA secure channel', 'OPC UA user authentication', 'No security']) {
    await clickInFrame(frame, app.getByRole('option', { name: title }))
  }
  await page.keyboard.press('Escape')
  await clickInFrame(frame, dialog.locator('[data-test="new-interface-create"]'))

  // The interface's page shows them in use; the side sheet keeps their settings.
  await expect(app.locator('[data-test="interface-title"]')).toHaveText('Secured controller')
  await expect(app.locator('[data-test="security-summary"]')).toContainText('OPC UA secure channel, OPC UA user authentication')
  await clickInFrame(frame, app.locator('[data-test="edit-security"]'))
  const sheet = app.locator('[data-test="section-sheet"]')
  await expect(sheet.locator('[data-test="scheme"]').filter({ hasText: 'OPC UA secure channel' })).toContainText('In use')
  await clickInFrame(frame, sheet.locator('[data-test="scheme"]').filter({ hasText: 'OPC UA secure channel' }).locator('.v-expansion-panel-title'))
  await expect(sheet.locator('[data-test="scheme-field-uav_securityMode"] input[type="text"]')).toHaveValue('SignAndEncrypt')
  await expect(sheet.locator('[data-test="scheme-field-uav_securityPolicy"] input[type="text"]')).toHaveValue('http://opcfoundation.org/UA/SecurityPolicy#Basic256Sha256')
  await clickInFrame(frame, app.locator('[data-test="section-close"]'))

  // Nothing is saved.
  await page.locator('[data-test="shell-tab-discard"]').click()
  await page.locator('[data-test="shell-tab-discard-confirm"]').click()
  await expect(page.locator('[data-test="shell-tab-discard"]')).toHaveCount(0)
  await clickInFrame(frame, listMenu)
  await expect(interfaces).toHaveCount(4)
})

test('reads the targets\' values again while auto-refresh is on and shown, and not while it is off or hidden (ADR 0061)', async ({ page, request }) => {
  const operationalData = 'urn:studio:test:sm:asset-interfaces:operational-data'
  const api = await studioApi(page)
  const before = await (await api.get('/me/preferences')).json() as Record<string, unknown>
  // Auto-refresh off at the default interval afterwards, also after a run that was cut short.
  const setPreferences = async (patch: Record<string, unknown>) => expect((await api.put('/me/preferences', { ...before, autoRefresh: false, refreshIntervalSeconds: 5, ...patch })).ok()).toBe(true)
  // The value a run that was cut short may have left.
  await setAtSource(request, operationalData, 'Power.Total', '1830.5')
  await setPreferences({ autoRefresh: true, refreshIntervalSeconds: 1 })

  // The app's reads of submodels and elements, as Studio's page sends them.
  const reads: string[] = []
  page.on('request', sent => {
    if (sent.url().endsWith('/app-calls') && /"studio\.aas\.get(?:Submodel|Element)"/.test(sent.postData() ?? '')) {
      reads.push(sent.url())
    }
  })
  const readsWithin = async (milliseconds: number) => {
    reads.length = 0
    await page.waitForTimeout(milliseconds)
    return reads.length
  }

  try {
    const app = page.frameLocator('iframe[title="App: Asset Interfaces"]').first()
    const frame = page.locator('iframe[title="App: Asset Interfaces"]').first()
    const openMappings = async () => {
      await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
      await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
      await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })
      await clickInFrame(frame, app.locator('[data-test="page-mappings"]'))
    }
    await openMappings()
    const pane = app.locator('[data-test="mapping-pane"]')
    await expect(pane).toContainText('1830.5', { timeout: 30_000 })

    // Another client, e.g. a Data Mapping Processor, writes the value.
    await setAtSource(request, operationalData, 'Power.Total', '1999.5')
    await expect(pane).toContainText('1999.5', { timeout: 15_000 })
    expect(await readsWithin(3000)).toBeGreaterThan(0)

    // The app's tab is hidden behind Studio's Submodels tab: no reads.
    await page.getByRole('tab', { name: 'Submodels', exact: true }).click()
    expect(await readsWithin(3000)).toBe(0)

    // The AIMC view in the details drawer reads while it is open, not once it is closed.
    await openView(page, aimc, 'Asset Interfaces Mapping')
    // Past the view's first reads, which it makes with auto-refresh off, too.
    await readsWithin(2000)
    expect(await readsWithin(3000)).toBeGreaterThan(0)
    await page.locator('[data-test="details-close"]').click()
    await page.waitForTimeout(500)
    expect(await readsWithin(3000)).toBe(0)

    // Off: the value stays as it was read.
    await setPreferences({})
    await openMappings()
    await expect(pane).toContainText('1999.5', { timeout: 30_000 })
    await setAtSource(request, operationalData, 'Power.Total', '1830.5')
    await readsWithin(2000)
    expect(await readsWithin(3000)).toBe(0)
    await expect(pane).toContainText('1999.5')
  } finally {
    await setAtSource(request, operationalData, 'Power.Total', '1830.5')
    await setPreferences({})
  }
})

test('reads nothing in a view of the past, on the app tab, the Overview and in the details drawer (ADR 0061)', async ({ page, request }) => {
  const operationalData = 'urn:studio:test:sm:asset-interfaces:operational-data'
  const api = await studioApi(page)
  const before = await (await api.get('/me/preferences')).json() as Record<string, unknown>
  const setPreferences = async (patch: Record<string, unknown>) => expect((await api.put('/me/preferences', { ...before, autoRefresh: false, refreshIntervalSeconds: 5, ...patch })).ok()).toBe(true)
  await setAtSource(request, operationalData, 'Power.Total', '1830.5')
  await setPreferences({ autoRefresh: true, refreshIntervalSeconds: 1 })
  const reads: string[] = []
  page.on('request', sent => {
    if (sent.url().endsWith('/app-calls') && /"studio\.aas\.get(?:Submodel|Element)"/.test(sent.postData() ?? '')) {
      reads.push(sent.url())
    }
  })
  // Past the first reads of a view that just opened, which it makes in any case.
  const readsWithin = async (milliseconds: number) => {
    await page.waitForTimeout(1500)
    reads.length = 0
    await page.waitForTimeout(milliseconds)
    return reads.length
  }
  // The open environment keeps history (SSP-007): today's state is a view of the past as well.
  const pickToday = async () => {
    await page.getByRole('button', { name: 'Now', exact: true }).click()
    const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    await page.getByRole('button', { name: `Today, ${today}`, exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Now', exact: true })).toHaveCount(0)
  }
  try {
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
    const app = page.frameLocator('iframe[title="App: Asset Interfaces"]').first()
    const frame = page.locator('iframe[title="App: Asset Interfaces"]').first()
    await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
    await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })
    await clickInFrame(frame, app.locator('[data-test="page-mappings"]'))
    const pane = app.locator('[data-test="mapping-pane"]')
    await expect(pane).toContainText('1830.5', { timeout: 30_000 })
    expect(await readsWithin(3000)).toBeGreaterThan(0)

    await page.getByRole('tab', { name: 'Submodels', exact: true }).click()
    await pickToday()
    await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
    await setAtSource(request, operationalData, 'Power.Total', '1999.5')
    expect(await readsWithin(4000)).toBe(0)
    await expect(pane).toContainText('1830.5')

    await page.getByRole('tab', { name: 'Overview', exact: true }).click()
    await expect(page.frameLocator('iframe[title="App: Asset Interfaces Mapping"]').first().locator('[data-test="mapping-count"]')).toBeVisible({ timeout: 30_000 })
    expect(await readsWithin(4000)).toBe(0)

    const drawer = await openView(page, aimc, 'Asset Interfaces Mapping')
    await expect(drawer.locator('[data-test="mapping-count"]')).toBeVisible()
    expect(await readsWithin(3000)).toBeGreaterThan(0)
    await pickToday()
    expect(await readsWithin(4000)).toBe(0)
  } finally {
    await setAtSource(request, operationalData, 'Power.Total', '1830.5')
    await setPreferences({})
  }
})

test('keeps a block where it is dropped while auto-refresh reads the values during the drag (ADR 0061)', async ({ page }) => {
  const api = await studioApi(page)
  const before = await (await api.get('/me/preferences')).json() as Record<string, unknown>
  const setPreferences = async (patch: Record<string, unknown>) => expect((await api.put('/me/preferences', { ...before, autoRefresh: false, refreshIntervalSeconds: 5, ...patch })).ok()).toBe(true)
  await setPreferences({ autoRefresh: true, refreshIntervalSeconds: 1 })
  try {
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
    await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
    const app = page.frameLocator('iframe[title="App: Asset Interfaces"]').first()
    const frame = page.locator('iframe[title="App: Asset Interfaces"]').first()
    await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })
    await clickInFrame(frame, app.locator('[data-test="page-mappings"]'))
    await expect(app.locator('[data-test="mapping-title"]')).toHaveText('Mapping 1', { timeout: 30_000 })
    await clickInFrame(frame, app.locator('[data-test="graph-add-block"]'))
    await clickInFrame(frame, app.locator('[data-test="add-block-abs"]'))
    const block = app.locator('[data-test="graph-block"]')
    await expect(block).toHaveCount(1)
    // The block's details lie over the page; a click beside them closes them.
    await app.locator('.v-navigation-drawer__scrim').click({ position: { x: 20, y: 300 } })
    await expect(app.locator('[data-test="flow-panel"]')).toHaveCount(0)

    // Three seconds of dragging: three reads at 1 s, each a new graph.
    const start = (await block.boundingBox())!
    await page.mouse.move(start.x + 20, start.y + 10)
    await page.mouse.down()
    for (let step = 1; step <= 30; step++) {
      await page.mouse.move(start.x + 20 + step * 3, start.y + 10 + step * 4)
      await page.waitForTimeout(100)
    }
    await page.mouse.up()
    await page.waitForTimeout(1500)
    const end = (await block.boundingBox())!
    expect(end.y - start.y).toBeGreaterThan(100)

    // Nothing is saved.
    await page.locator('[data-test="shell-tab-discard"]').click()
    await page.locator('[data-test="shell-tab-discard-confirm"]').click()
  } finally {
    await setPreferences({})
  }
})

test('keeps the bar and the title\'s menu in a narrow window, with the side sheet over the page', async ({ page }) => {
  // Next to Studio's shell list the app is about 600 px wide.
  await page.setViewportSize({ width: 1000, height: 700 })
  await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
  await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
  const app = page.frameLocator('iframe[title="App: Asset Interfaces"]').first()
  const frame = page.locator('iframe[title="App: Asset Interfaces"]').first()
  await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })

  // The bar's buttons show icons only. Four interfaces need no search field.
  const interfaces = app.locator('[data-test="interface-item"]')
  const menu = app.locator('[data-test="list-menu"]')
  await expect(interfaces).toHaveCount(0)
  await expect(app.locator('[data-test="add-interface"]')).not.toContainText('Add interface')
  const first = (await menu.textContent() ?? '').trim()
  await clickInFrame(frame, menu)
  await expect(interfaces).toHaveCount(4)
  await expect(app.locator('[data-test="list-search"]')).toHaveCount(0)
  const second = (await interfaces.nth(1).locator('.v-list-item-title').textContent() ?? '').trim()
  await clickInFrame(frame, interfaces.nth(1))
  await expect(menu).toHaveText(second)
  expect(second).not.toBe(first)

  await clickInFrame(frame, app.locator('[data-test="edit-connection"]'))
  await expect(app.locator('.v-navigation-drawer--temporary [data-test="section-sheet"]')).toBeVisible()
  await clickInFrame(frame, app.locator('[data-test="section-close"]'))
  await expect(app.locator('[data-test="section-sheet"]')).toHaveCount(0)

  // Studio's page never sees a click in the app, yet its menus close on it.
  await page.getByRole('button', { name: 'More actions' }).first().click()
  await expect(page.getByText('Copy shell')).toBeVisible()
  await clickInFrame(frame, app.getByText('Set once for the interface'))
  await expect(page.getByText('Copy shell')).toBeHidden()
})

test('keeps an app tab opened from a link on a shell without its submodels, with its frame (ADR 0060)', async ({ page }) => {
  // The tab's address, from the power meter, which has an AID.
  await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
  await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
  await expect(page).toHaveURL(/tab=app/)
  const tab = new URL(page.url()).searchParams.get('tab')!

  // Opened directly on the motor, which has none: a state of the frame's
  // document stands in for edits the app has not saved.
  const motor = 'urn:fraunhofer:iese:dte:aas:drivemotor-dm3000:001'
  await page.goto(`/targets/${targetId}/shells/${key(motor)}?tab=${encodeURIComponent(tab)}`)
  const iframe = page.locator('iframe[title="App: Asset Interfaces"]').first()
  await expect(page.frameLocator('iframe[title="App: Asset Interfaces"]').first().locator('body')).toBeVisible({ timeout: 30_000 })
  await (await (await iframe.elementHandle())!.contentFrame())!.evaluate(() => {
    (window as unknown as { e2eEdit: string }).e2eEdit = 'kept'
  })

  await page.getByRole('tab', { name: 'Submodels', exact: true }).click()
  await expect(page).not.toHaveURL(/tab=app/)
  await expect(page.getByRole('tab', { name: 'Asset Interfaces', exact: true })).toBeVisible()

  await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
  await expect(iframe).toBeVisible()
  expect(await (await (await iframe.elementHandle())!.contentFrame())!.evaluate(() => (window as unknown as { e2eEdit?: string }).e2eEdit)).toBe('kept')
})

/** The IDs of a MappingConfiguration's sources or sinks, as the mock DataLink reads them. */
function idsIn (element: unknown, idShort: string): string[] {
  if (Array.isArray(element)) {
    return element.flatMap(child => idsIn(child, idShort))
  }
  const item = element as { idShort?: string, value?: unknown } | null
  return item?.idShort === idShort && typeof item.value === 'string' ? [item.value] : idsIn(item?.value ?? [], idShort)
}

test('browses, reads once and runs a mapping with live data through a bound DataLink (ADR 0062)', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  const app = page.frameLocator('iframe[title="App: Asset Interfaces"]').first()
  const frame = page.locator('iframe[title="App: Asset Interfaces"]').first()
  const interfaces = app.locator('[data-test="interface-item"]')
  const listMenu = app.locator('[data-test="list-menu"]')

  // Without a bound DataLink the editor offers none of it.
  await page.goto(`/targets/${targetId}/shells/${key(shell)}`)
  await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
  await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })
  await clickInFrame(frame, listMenu)
  await clickInFrame(frame, interfaces.filter({ hasText: 'PM-200 OPC UA' }))
  await expect(app.locator('[data-test="property-row"]').first()).toBeVisible()
  // The editor is editable here, so the missing binding is why Browse is missing.
  await expect(app.locator('[data-test="add-property"]')).toBeVisible()
  await expect(app.locator('[data-test="browse-datalink"]')).toHaveCount(0)

  // A mock of DataLink's admin API, bound to the app without a credential.
  const received: Array<{ path: string, body: Record<string, unknown> }> = []
  const datalink = createServer((request, response) => {
    let text = ''
    request.on('data', chunk => (text += chunk))
    request.on('end', () => {
      const body = (text ? JSON.parse(text) : {}) as Record<string, unknown>
      received.push({ path: request.url ?? '', body })
      const answers: Record<string, unknown> = {
        '/browse': body.filter
          ? { truncated: false, nodes: [], topics: [{ topic: 'pm200/frequency', href: '/pm200/frequency', type: 'number' }, { topic: 'pm200/state', href: '/pm200/state', type: 'string', contentType: 'text/plain' }] }
          : (body.node
              ? { truncated: false, nodes: [{ nodeId: 'ns=2;s=Device.Voltage', href: '?id=ns=2;s=Device.Voltage', browseName: '2:Voltage', browsePath: '/Objects/2:Device/2:Voltage', displayName: 'Voltage', nodeClass: 'Variable', dataType: 'Double', type: 'number' }] }
              : { truncated: false, nodes: [{ nodeId: 'ns=2;s=Device', href: '?id=ns=2;s=Device', browseName: '2:Device', browsePath: '/Objects/2:Device', displayName: 'Device', nodeClass: 'Object' }] }),
        '/read': { value: 230.4 },
        // The second source fails as a real DataLink reports it.
        '/dry-run': { sources: idsIn(body.mapping, 'SourceId').map((id, index) => (index === 0 ? { id, value: 1830.5 } : { id, error: 'no message arrived on the topic within 10s' })), sinks: idsIn(body.mapping, 'SinkId').map(id => ({ id, value: '1830.5' })) },
      }
      const answer = answers[request.url ?? '']
      response.writeHead(answer ? 200 : 404, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(answer ?? { error: 'not found' }))
    })
  })
  await new Promise<void>(resolve => datalink.listen(18_592, '127.0.0.1', resolve))
  try {
    const api = await studioApi(page)
    const name = 'E2E asset interfaces with DataLink'
    const existing = await (await api.get('/infrastructures')).json() as { items: Array<{ id: string, name: string }> }
    for (const item of existing.items.filter(item => item.name === name)) {
      await api.delete(`/infrastructures/${item.id}`)
    }
    const created = await api.post('/infrastructures', {
      name,
      template: 'mono-all',
      endpoints: [{ type: 'aasEnvironment', url: openTargetUrl }],
      listSource: 'repository',
      security: { mode: 'unsecured' },
      allowPrivateNetwork: true,
      connections: [{
        key: 'datalink',
        type: 'http',
        url: 'http://127.0.0.1:18592',
        auth: { scheme: 'none' },
        allowPrivateNetwork: true,
        apps: [{ app: 'org.eclipse.basyx.studio.asset-interfaces', connection: 'datalink' }],
      }],
    })
    expect(created.status(), await created.text()).toBe(201)
    const boundId = (await created.json() as { id: string }).id

    await page.goto(`/targets/${boundId}/shells/${key(shell)}`)
    await page.getByRole('tab', { name: 'Asset Interfaces', exact: true }).click()
    await expect(app.locator('[data-test="interfaces-editor"]')).toBeVisible({ timeout: 30_000 })
    await clickInFrame(frame, listMenu)
    await clickInFrame(frame, interfaces.filter({ hasText: 'PM-200 OPC UA' }))

    // Read once: the stored property, by its reference.
    await clickInFrame(frame, app.locator('[data-test="property-row"]').first())
    await clickInFrame(frame, app.locator('[data-test="read-once"]'))
    await expect(app.locator('[data-test="read-once-result"]')).toContainText('Value: 230.4')
    expect(received.at(-1)).toEqual({ path: '/read', body: { property: { type: 'ModelReference', keys: [
      { type: 'Submodel', value: aid },
      ...['InterfaceOPCUA', 'InteractionMetadata', 'properties', 'temperature'].map(value => ({ type: 'SubmodelElementCollection', value })),
    ] } } })
    await clickInFrame(frame, app.locator('[data-test="property-close"]'))

    // Browse: one level per click from the Objects folder; the picked variable becomes a property.
    await clickInFrame(frame, app.locator('[data-test="browse-datalink"]'))
    await clickInFrame(frame, app.locator('[data-test="browse-object"]'))
    await clickInFrame(frame, app.locator('[data-test="browse-variable"]').filter({ hasText: 'Voltage' }))
    await clickInFrame(frame, app.locator('[data-test="browse-apply"]'))
    await expect(app.locator('[data-test="property-row"]').filter({ hasText: 'Voltage' })).toHaveCount(1)
    expect(received.filter(entry => entry.path === '/browse').map(entry => entry.body)).toEqual([
      { base: 'opc.tcp://pm-200.local:4840', browsePath: '/Objects' },
      { base: 'opc.tcp://pm-200.local:4840', node: 'ns=2;s=Device', browsePath: '/Objects/2:Device' },
    ])

    // Browse an MQTT broker: the topics under the filter; the picked topic becomes a subscribed property.
    await clickInFrame(frame, listMenu)
    await clickInFrame(frame, interfaces.filter({ hasText: 'PM-200 MQTT' }))
    await clickInFrame(frame, app.locator('[data-test="browse-datalink"]'))
    await app.locator('[data-test="browse-filter"] input').fill('pm200/#')
    await clickInFrame(frame, app.locator('[data-test="browse-list"]'))
    await clickInFrame(frame, app.locator('[data-test="browse-topic"]').filter({ hasText: 'pm200/frequency' }))
    await clickInFrame(frame, app.locator('[data-test="browse-apply"]'))
    await expect(app.locator('[data-test="property-row"]').filter({ hasText: 'frequency' })).toContainText('pm200/frequency')
    expect(received.at(-1)).toEqual({ path: '/browse', body: { base: 'mqtt://broker.local:1883', filter: 'pm200/#' } })

    // Run with live data: the mapping as the editor holds it; nothing is saved.
    await clickInFrame(frame, app.locator('[data-test="page-mappings"]'))
    await clickInFrame(frame, app.locator('[data-test="confirm-switch"]'))
    await expect(app.locator('[data-test="mapping-title"]')).toHaveText('Mapping 1', { timeout: 30_000 })
    await clickInFrame(frame, app.locator('[data-test="run-live"]'))
    await expect(app.locator('[data-test="graph-value"]').first()).toContainText('1830.5')
    // The mapping as the editor holds it, unchanged here, so the stored one.
    const stored = await (await fetch(`${openTargetUrl}/submodels/${key('urn:studio:test:sm:asset-interfaces:aimc')}`)).json() as { submodelElements: Array<{ value: unknown[] }> }
    expect(received.at(-1)).toEqual({ path: '/dry-run', body: { mapping: stored.submodelElements[0]!.value[0] } })
    await expect(app.locator('[data-test="live-result"]')).toContainText('energy_total: no message arrived on the topic within 10s')
    await clickInFrame(frame, app.locator('[data-test="layout-table"]'))
    await expect(app.locator('[data-test="row-value"]').first()).toHaveText('"1830.5"')
  } finally {
    datalink.close()
  }
})
