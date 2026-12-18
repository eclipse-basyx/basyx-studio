// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { accessFormOf, infrastructureFormOf, infrastructureInputOf, securityInputOf } from '~~/app/utils/infrastructure-form'
import { suggestDeployment } from '~~/server/lib/infrastructure-detection'
import { liveCapabilities } from '~~/server/lib/targets/capabilities'
import { defaultSyncSettings, infrastructureInputSchema } from '#shared/contract'

describe('infrastructure access form', () => {
  it('keeps the existing secret and delegated loopback host when editing', () => {
    const access = accessFormOf({ mode: 'delegated_user', issuer: 'https://id.example', clientId: 'studio', scopes: ['openid', 'email'], desktopLoopbackHost: 'localhost', clientSecret: { kind: 'stored', ref: null } })
    expect(securityInputOf(access, true)).toEqual({
      mode: 'delegated_user', issuer: 'https://id.example', clientId: 'studio', scopes: ['openid', 'email'], desktopLoopbackHost: 'localhost', clientSecret: undefined,
    })
  })

  it('sends only the secret source for the deployment mode', () => {
    const access = accessFormOf()
    expect(securityInputOf(access, true)).toEqual({ mode: 'unsecured' })
    access.mode = 'deployment_client_credentials'
    access.secretValue = 'test'
    access.secretRef = ' env:TEST '
    expect(securityInputOf(access, true)).toHaveProperty('clientSecret', { value: 'test' })
    expect(securityInputOf(access, false)).toHaveProperty('clientSecret', { ref: 'env:TEST' })
  })
})

it('drops a hidden repository choice after detecting only registries at a new address', async () => {
  const form = infrastructureFormOf(false)
  form.listSource = 'repository'
  const original = await infrastructureInputOf(form, [{ type: 'aasEnvironment', url: 'https://plant.example' }], false)
  expect(original.listSource).toBe('repository')
  const detected = suggestDeployment('https://registries.example', ['aasRegistry', 'submodelRegistry'])
  form.template = detected.template!
  expect((await infrastructureInputOf(form, detected.endpoints, false)).listSource).toBe('registry')
})

it('keeps the submodel repository preference on rename when shells come from the registry', async () => {
  const form = infrastructureFormOf(false)
  form.template = 'full'
  form.listSource = 'repository'
  form.name = 'Renamed plant'
  const { endpoints } = suggestDeployment('https://plant.example', ['aasRegistry', 'submodelRegistry', 'submodelRepository'])
  const saved = infrastructureInputSchema.parse(await infrastructureInputOf(form, endpoints, false))
  expect(saved.listSource).toBe('repository')
  expect(liveCapabilities({ ...saved, serviceProfiles: {}, security: { mode: 'unsecured' } }))
    .toMatchObject({ listSource: 'registry', submodelListSource: 'repository' })
})

it.each([
  ['', defaultSyncSettings.idPrefix],
  [' '.repeat(3), defaultSyncSettings.idPrefix],
  ['x'.repeat(201), defaultSyncSettings.idPrefix],
  ['https://plant.example/id/', 'https://plant.example/id/'],
])('accepts UUIDs with a hidden prefix (#%#)', async (idPrefix, expected) => {
  const form = infrastructureFormOf(false)
  form.name = 'UUID plant'
  form.sync.idScheme = 'uuid'
  form.sync.idPrefix = idPrefix
  const endpoints = [{ type: 'aasEnvironment' as const, url: 'https://plant.example' }]
  const saved = infrastructureInputSchema.parse(await infrastructureInputOf(form, endpoints, false))
  expect(saved.sync.idScheme).toBe('uuid')
  expect(saved.sync.idPrefix).toBe(expected)
})
