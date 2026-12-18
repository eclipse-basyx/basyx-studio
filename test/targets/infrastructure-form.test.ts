// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { accessFormOf, securityInputOf } from '~~/app/utils/infrastructure-form'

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
