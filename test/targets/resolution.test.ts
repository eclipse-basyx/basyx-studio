// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { InfrastructureRecord } from '~~/server/lib/infrastructures'
import type { TargetHttp } from '~~/server/lib/targets/http'
import { Configuration } from 'basyx-typescript-sdk'
import { describe, expect, it } from 'vitest'
import { descriptorSummary } from '~~/server/lib/aas/shells'
import { EndpointResolver, isUnderBase, repositoryBaseOf } from '~~/server/lib/targets/resolution'

describe('descriptor endpoints', () => {
  const bases = ['http://aas.example.com/api/', 'https://registry.example.com']

  it('accepts URLs under a configured base path', () => {
    expect(isUnderBase('http://aas.example.com/api/shells/abc', bases)).toBe(true)
    expect(isUnderBase('http://AAS.example.com:80/api/shells/abc', bases)).toBe(true)
    expect(isUnderBase('https://registry.example.com/shells/abc', bases)).toBe(true)
  })

  it('refuses everything else', () => {
    // Another port, scheme or host.
    expect(isUnderBase('http://aas.example.com:8080/api/shells/abc', bases)).toBe(false)
    expect(isUnderBase('https://aas.example.com/api/shells/abc', bases)).toBe(false)
    expect(isUnderBase('http://aas.example.com.evil/api/shells/abc', bases)).toBe(false)
    // The base path only at a segment boundary, also after dot segments.
    expect(isUnderBase('http://aas.example.com/apiv2/shells/abc', bases)).toBe(false)
    expect(isUnderBase('http://aas.example.com/api/../internal/shells/abc', bases)).toBe(false)
    expect(isUnderBase('http://aas.example.com/api/%2e%2e/internal/shells/abc', bases)).toBe(false)
    // Credentials in the URL, and no URL at all.
    expect(isUnderBase('http://user:secret@aas.example.com/api/shells/abc', bases)).toBe(false)
    expect(isUnderBase('not a url', bases)).toBe(false)
  })

  it('derives the repository base from a resource URL', () => {
    expect(repositoryBaseOf('http://aas.example.com/api/shells/YWJj', 'shells')).toBe('http://aas.example.com/api')
    expect(repositoryBaseOf('http://aas.example.com/submodels/YWJj/', 'submodels')).toBe('http://aas.example.com')
    expect(repositoryBaseOf('http://aas.example.com/api/shells', 'shells')).toBeNull()
  })

  describe('relative descriptor endpoints', () => {
    const base = 'https://demo.example.com/aas-environment'
    function resolverFor (href: string): EndpointResolver {
      const fetchApi = async () => Response.json({ id: 'CH2', endpoints: [{ interface: 'AAS-3.0', protocolInformation: { href } }] })
      const http = { configuration: () => new Configuration({ basePath: base, fetchApi }) }
      // Registry only, so the SDK cannot fall back to a repository URL.
      const record = { template: 'full', endpoints: [{ type: 'aasRegistry', url: `${base}/` }] }
      return new EndpointResolver(record as unknown as InfrastructureRecord, http as unknown as TargetHttp)
    }

    it('resolves an absolute path against the registry', async () => {
      // As a registry behind a proxy answers: an href without scheme and host.
      await expect(resolverFor('/aas-environment/shells/Q0gy').shellBase('CH2')).resolves.toBe(base)
    })

    it.each(['shells/Q0gy', 'demo.example.com/aas-environment/shells/Q0gy'])('refuses the ambiguous endpoint %s', async href => {
      await expect(resolverFor(href).shellBase('CH2')).rejects.toMatchObject({ code: 'target_invalid_response' })
    })
  })

  it('lists a shell from its descriptor', () => {
    expect(descriptorSummary({ id: 'urn:a', idShort: 'A', assetKind: 'Type', globalAssetId: 'urn:asset', displayName: [{ language: 'en', text: 'Motor' }] }))
      .toMatchObject({ id: 'urn:a', idShort: 'A', assetKind: 'Type', globalAssetId: 'urn:asset', displayName: [{ language: 'en', text: 'Motor' }], thumbnail: false })
  })
})
