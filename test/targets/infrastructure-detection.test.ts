// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AddressInfo } from 'node:net'
import type { StudioDeps } from '~~/server/lib/deps'
import { createServer } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { detectInfrastructure } from '~~/server/lib/infrastructure-detection'
import { infrastructureDetectionRequestSchema } from '#shared/contract'

describe('infrastructure detection', () => {
  let url: string
  const deps = { config: { allowPrivateNetworkTargets: true } } as StudioDeps
  const requests: string[] = []
  const server = createServer((request, response) => {
    const path = request.url!
    requests.push(path)
    response.setHeader('content-type', 'application/json')
    if (path === '/basyx/description') {
      response.end(JSON.stringify({ profiles: [
        'https://basyx.org/aas/API/3/2/AssetAdministrationShellRepositoryServiceSpecification/1.0',
        'https://basyx.org/aas/API/3/2/SubmodelRepositoryService/1.0',
        'https://basyx.org/aas/API/3/2/ConceptDescriptionRepositoryService/1.0',
      ] }))
    } else if (path === '/mixed/description') {
      response.end(JSON.stringify({ profiles: ['https://admin-shell.io/aas/API/3/0/SubmodelRepositoryServiceSpecification/SSP-001'] }))
    } else if (path.startsWith('/mixed/shells?')) {
      response.end(JSON.stringify({ result: [], paging_metadata: {} }))
    } else if (path.startsWith('/mixed/')) {
      response.end(JSON.stringify({ message: 'default response' }))
    } else {
      response.writeHead(401).end()
    }
  })

  beforeAll(async () => {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await new Promise(resolve => server.close(resolve))
  })

  it('contacts a private address only if both the user and deployment allow it', async () => {
    const initial = infrastructureDetectionRequestSchema.parse({ url })
    const before = requests.length
    expect(await detectInfrastructure(deps, url, initial.allowPrivateNetwork)).toMatchObject({ reachable: false })
    const restricted = { config: { allowPrivateNetworkTargets: false } } as StudioDeps
    expect(await detectInfrastructure(restricted, url, true)).toMatchObject({ reachable: false })
    expect(requests).toHaveLength(before)
  })

  it('recognizes a sign-in challenge without inferring any services', async () => {
    expect(await detectInfrastructure(deps, url, true)).toMatchObject({
      reachable: true, signIn: true, services: [], template: null, endpoints: [],
    })
  })

  it('recognizes the BaSyx repository profiles when collections require sign-in', async () => {
    expect(await detectInfrastructure(deps, `${url}/basyx`, true)).toMatchObject({
      services: ['aasRepository', 'submodelRepository', 'conceptDescriptionRepository'],
      template: 'mono-repo', signIn: true, endpoints: [{ type: 'aasEnvironment', url: `${url}/basyx` }],
    })
  })

  it('uses announced profiles and collection responses while ignoring generic JSON', async () => {
    expect(await detectInfrastructure(deps, `${url}/mixed`, true)).toMatchObject({
      services: ['aasRepository', 'submodelRepository'], template: 'full', signIn: false,
      endpoints: [{ type: 'aasRepository', url: `${url}/mixed` }, { type: 'submodelRepository', url: `${url}/mixed` }],
    })
  })
})
