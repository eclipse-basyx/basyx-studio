// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { edgeCasesShell, edgeCasesSubmodel, key, openTargetUrl, registerOpenEnvironment, registerSecuredUserTarget, signIn, studioApi, waitUntilSettled } from './support'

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

test('ignores repeated Enter during Check all and Check connection', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const api = await studioApi(page)
  const id = await registerOpenEnvironment(page, 'Check plant')
  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    for (const action of ['Check all', 'Check connection']) {
      const all = action === 'Check all'
      if (!all) {
        await page.getByRole('button', { name: 'Manage Check plant' }).click()
        await page.getByText('View settings', { exact: true }).click()
      }
      const path = all ? '**/targets/health' : `**/infrastructures/${id}/probe`
      const release = Promise.withResolvers<undefined>()
      const started = Promise.withResolvers<undefined>()
      let calls = 0
      await page.route(path, async route => {
        if (all && (route.request().method() !== 'POST' || route.request().postDataJSON().scope !== 'all')) {
          return route.continue()
        }
        calls++
        started.resolve(undefined)
        await release.promise
        await route.continue()
      })
      const button = page.getByRole('button', { name: action, exact: true })
      try {
        await button.press('Enter')
        await started.promise
        await page.keyboard.press('Enter')
        await page.keyboard.press('Enter')
      } finally {
        release.resolve(undefined)
      }
      await expect(button).not.toHaveClass(/v-btn--loading/)
      expect(calls).toBe(1)
    }
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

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

test('Check all removes targets deleted by another administrator', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const api = await studioApi(page)
  const north = await registerOpenEnvironment(page, 'North')
  const south = await registerOpenEnvironment(page, 'South')
  try {
    // Other tests may have registered targets. Keep the three lists in sync
    // so the last deletion really leaves this page empty.
    await page.goto('/about')
    await page.route(/\/studio\/v1\/(?:targets(?:\/health)?|infrastructures)$/, async route => {
      const response = await route.fetch()
      const { items } = await response.json()
      await route.fulfill({ json: {
        items: items.filter((item: { id: string, targetId?: string }) => [north, south].includes(item.targetId ?? item.id)),
      } })
    })
    await page.getByRole('link', { name: 'Studio home' }).click()
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    const card = (name: string) => page.getByRole('article').filter({ hasText: name })
    const check = page.getByRole('button', { name: 'Check all', exact: true })
    await expect(card('North')).toBeVisible()
    await expect(card('South')).toBeVisible()
    expect((await api.delete(`/infrastructures/${north}`)).status()).toBe(204)
    await check.click()
    await expect(card('North')).toHaveCount(0)
    await expect(card('South')).toBeVisible()
    expect((await api.delete(`/infrastructures/${south}`)).status()).toBe(204)
    await check.click()
    await expect(page.getByRole('button', { name: /Connect an infrastructure/ })).toBeVisible()
  } finally {
    await api.delete(`/infrastructures/${north}`)
    await api.delete(`/infrastructures/${south}`)
  }
})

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

test('updates the displayed check age while Targets stays open', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const name = 'Check age'
  const id = await registerOpenEnvironment(page, name)
  const api = await studioApi(page)
  try {
    await page.clock.install()
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    const card = page.getByRole('article').filter({ hasText: name })
    await expect(card).toContainText('checked just now')
    await page.clock.fastForward('10:00')
    await expect(card).toContainText('checked 10 min ago')
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

for (const method of ['GET', 'POST']) {
  test(`keeps the fresh connection check when the initial health ${method} is slow`, async ({ page }) => {
    await signIn(page, 'studio-admin')
    const api = await studioApi(page)
    const name = 'Recovered plant'
    const id = await registerOpenEnvironment(page, name)
    const started = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    try {
      await page.goto('/about')
      await page.route('**/studio/v1/targets/health', async route => {
        const request = route.request()
        if (request.method() !== method || (method === 'POST' && request.postDataJSON().scope !== 'stale')) {
          return route.continue()
        }
        started.resolve(undefined)
        await release.promise
        const old = { targetId: id, services: [], checks: [{ checkedAt: new Date(0).toISOString(), endpoints: [{ type: 'aasEnvironment', reachable: false }] }] }
        await route.fulfill({ json: { items: [old] } })
      })
      const cancelled = page.waitForEvent('requestfailed', request => request.url().endsWith('/targets/health') && request.method() === method)
      await page.getByRole('link', { name: 'Studio home' }).click()
      await page.getByRole('button', { name: 'Cards', exact: true }).click()
      await started.promise
      if (method === 'POST') {
        await page.getByRole('button', { name: 'Check all', exact: true }).click()
      }
      const card = page.getByRole('article').filter({ hasText: name })
      await expect(card.getByText('Online', { exact: true })).toBeVisible()
      release.resolve(undefined)
      await cancelled
      await expect(card.getByText('Online', { exact: true })).toBeVisible()
    } finally {
      release.resolve(undefined)
      await api.delete(`/infrastructures/${id}`)
    }
  })
}

for (const initial of ['automatic', 'individual']) {
  test(`keeps an ${initial} check of North when a reader retries South`, async ({ page }) => {
    await signIn(page, 'alice')
    await page.goto('/about')
    const ids = ['North', 'South']
    const targets = ids.map(id => ({ id, name: id, securityMode: 'unsecured', capabilities: {} }))
    await page.route('**/studio/v1/targets', route => route.fulfill({ json: { items: targets } }))
    const first = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    const recovered = new Set<string>()
    await page.route('**/studio/v1/targets/health', async route => {
      const request = route.request()
      const body = request.method() === 'POST' ? request.postDataJSON() : undefined
      const id = initial === 'automatic' && body?.scope === 'stale' ? 'North' : body?.targetIds?.[0]
      if (id === 'North') {
        first.resolve(undefined)
        await release.promise
      }
      if (id) {
        recovered.add(id)
      }
      const items = ids.map(targetId => ({
        targetId, template: 'mono-repo', services: [],
        checks: [{ checkedAt: new Date().toISOString(), endpoints: [{ type: 'aasEnvironment', reachable: recovered.has(targetId) }] }],
      }))
      await route.fulfill({ json: { items } })
    })
    await page.getByRole('link', { name: 'Studio home' }).click()
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    const card = (name: string) => page.getByRole('article').filter({ hasText: name })
    const retry = (name: string) => card(name).getByRole('button', { name: 'Check again' })
    try {
      if (initial === 'individual') {
        await retry('North').click()
      }
      await first.promise
      await retry('South').click()
    } finally {
      release.resolve(undefined)
    }
    for (const id of ids) {
      await expect(card(id).getByText('Online', { exact: true })).toBeVisible()
    }
  })
}

test('reports HTTP 503 for a failed description check and still opens shells', async ({ page }) => {
  await signIn(page, 'studio-admin')
  const name = 'Plant with an unavailable description'
  const id = await registerOpenEnvironment(page, name)
  const api = await studioApi(page)
  const check = {
    checkedAt: new Date().toISOString(),
    endpoints: [{ type: 'aasEnvironment', reachable: false, status: 503, error: null, latencyMs: 1 }],
  }
  try {
    await page.route('**/studio/v1/targets/health', route => route.fulfill({
      json: { items: [{ targetId: id, services: [], template: 'mono-all', checks: [check] }] },
    }))
    await page.route(`**/studio/v1/infrastructures/${id}/probe`, route => route.fulfill({ json: check }))
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards', exact: true }).click()
    const card = page.getByRole('article').filter({ hasText: name })
    await expect(card).toContainText('Connection check failed for AAS environment (HTTP 503)')
    await card.getByRole('button', { name: 'Check again' }).click()
    await expect(page.getByText(`Connection check failed for AAS environment URL (HTTP 503) on ${name}`)).toBeVisible()
    await card.getByRole('link', { name: 'Open shells' }).click()
    await expect(page.getByText('EdgeCasesShell').first()).toBeVisible()
  } finally {
    await api.delete(`/infrastructures/${id}`)
  }
})

for (const timing of ['after Check all', 'during a second probe', 'when the initial health read returns first']) {
  test(`refreshes newly announced History on an online repository ${timing}`, async ({ page }) => {
    await signIn(page, 'studio-admin')
    const api = await studioApi(page)
    const name = 'Returning environment'
    const id = await registerOpenEnvironment(page, name)
    const delayedRead = timing === 'when the initial health read returns first'
    const other = timing === 'during a second probe' ? await registerOpenEnvironment(page, 'Second environment') : undefined
    const started = Promise.withResolvers<undefined>()
    const release = Promise.withResolvers<undefined>()
    let discovered = false
    const profileTime = () => discovered ? '2026-01-01T10:01:00Z' : '2026-01-01T10:00:00Z'
    try {
      await page.goto('/about')
      for (const [path, field] of [['targets', 'capabilities'], ['infrastructures', 'announced']] as const) {
        await page.route(`**/studio/v1/${path}`, async route => {
          const response = await route.fetch()
          const { items } = await response.json()
          const item = items.find((entry: { id: string }) => entry.id === id)
          item.probedAt = profileTime()
          item[field].history = discovered
          await route.fulfill({ json: { items } })
        })
      }
      await page.route('**/targets/health', async route => {
        const request = route.request()
        if (request.method() === 'POST' && request.postDataJSON().scope === 'all') {
          started.resolve(undefined)
          await release.promise
          discovered = true
        } else if (delayedRead) {
          // Keep the automatic check pending. The initial GET sees the manual
          // check's discovery before the manual response reaches the browser.
          if (request.method() === 'GET') {
            await started.promise
            discovered = true
          } else {
            await release.promise
          }
        }
        const probedAt = profileTime()
        const checks = [{ checkedAt: probedAt, endpoints: [{ type: 'aasEnvironment', reachable: true, status: 200 }] }]
        return route.fulfill({ json: { items: [{ targetId: id, services: [], template: 'mono-all', probedAt, checks }] } })
      })
      const home = page.getByRole('link', { name: 'Studio home' })
      const openTarget = async () => {
        await page.getByRole('button', { name: 'List', exact: true }).click()
        await page.locator(`a[href="/targets/${id}"]`).filter({ hasText: name }).click()
        const history = page.locator('.v-chip').filter({ hasText: /^History$/ })
        await expect(history).toBeVisible()
        return history
      }
      await home.click()
      if (timing === 'after Check all') {
        await page.route(`**/studio/v1/targets/${id}`, async route => {
          const target = await (await route.fetch()).json()
          target.capabilities.history = discovered
          target.probedAt = profileTime()
          await route.fulfill({ json: target })
        })
        await expect(await openTarget()).toHaveClass(/text-disabled/)
        await home.click()
      }
      await page.getByRole('button', { name: 'Cards', exact: true }).click()
      const card = page.getByRole('article').filter({ hasText: name })
      const online = card.getByText('Online', { exact: true })
      if (!delayedRead) {
        await expect(online).toBeVisible()
      }
      await expect(card.getByText('History', { exact: true })).toHaveCount(0)
      const manage = card.getByRole('button', { name: `Manage ${name}` })
      await expect(manage).toBeVisible()
      await page.getByRole('button', { name: 'Check all', exact: true }).click()
      if (delayedRead) {
        await expect(online).toBeVisible()
      }
      if (other) {
        await started.promise
        const refreshed = page.waitForResponse(response => response.url().endsWith('/targets/health') && response.request().method() === 'GET')
        await page.getByRole('button', { name: 'Manage Second environment' }).click()
        await page.getByText('Check connection', { exact: true }).click()
        await refreshed
      }
      release.resolve(undefined)
      await expect(card.getByText('History', { exact: true })).toBeVisible()
      await manage.click()
      await page.locator('.v-overlay--active').getByText('View settings', { exact: true }).click()
      const drawer = page.locator('.v-navigation-drawer').filter({ hasText: name })
      await expect(drawer.getByText('History', { exact: true })).toBeVisible()
      if (timing === 'after Check all') {
        await page.keyboard.press('Escape')
        await expect(manage).toBeFocused()
        await expect(await openTarget()).not.toHaveClass(/text-disabled/)
      }
    } finally {
      started.resolve(undefined)
      release.resolve(undefined)
      if (other) {
        await api.delete(`/infrastructures/${other}`)
      }
      await api.delete(`/infrastructures/${id}`)
    }
  })
}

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
