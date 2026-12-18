// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { accessFormOf, infrastructureFormOf, infrastructureInputOf, securityInputOf } from '~~/app/utils/infrastructure-form'
import { suggestDeployment } from '~~/server/lib/infrastructure-detection'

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
