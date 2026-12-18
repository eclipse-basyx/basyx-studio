// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { expect, test } from '@playwright/test'
import { registerOpenEnvironment, signIn, studioApi } from './support'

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
