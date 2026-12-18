// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { EndpointInput, InfrastructureDetection, InfrastructureTemplate, ServiceProfiles, ServiceType } from '#shared/contract'
import type { StudioDeps } from './deps'
import { profilesOf } from './infrastructures'
import { rejectUrl } from './network/address-policy'
import { createGuardedFetch, NetworkFailure } from './network/guarded-fetch'
import { StudioProblem } from './problem'
import { announcedFeatures } from './targets/profiles'

/** A cheap request per service that only that service answers (AAS API 3.x). */
const servicePaths: Record<ServiceType, string> = {
  aasRepository: '/shells?limit=1',
  submodelRepository: '/submodels?limit=1',
  conceptDescriptionRepository: '/concept-descriptions?limit=1',
  aasRegistry: '/shell-descriptors?limit=1',
  submodelRegistry: '/submodel-descriptors?limit=1',
  aasDiscovery: '/lookup/shells?limit=1',
}

/** The service specifications of the IDTA profiles in `/description`. */
const serviceProfiles: Record<ServiceType, RegExp> = {
  aasRepository: /\/AssetAdministrationShellRepositoryServiceSpecification\//,
  submodelRepository: /\/SubmodelRepositoryServiceSpecification\//,
  conceptDescriptionRepository: /\/ConceptDescriptionRepositoryServiceSpecification\//,
  aasRegistry: /\/AssetAdministrationShellRegistryServiceSpecification\//,
  submodelRegistry: /\/SubmodelRegistryServiceSpecification\//,
  aasDiscovery: /\/DiscoveryServiceSpecification\//,
}

/**
 * Whether an answer comes from the service: JSON, or a refusal that an AAS
 * server gives for a path it serves (sign-in, rights, a missing parameter).
 * A 404, a server error or an HTML page (a web server's fallback) does not count.
 */
function served (response: Response): boolean {
  if ([400, 401, 403, 405].includes(response.status)) {
    return true
  }
  return response.ok && (response.headers.get('content-type') ?? '').includes('json')
}

/** The deployment the found services suggest, with its endpoints at the address. */
export function suggestDeployment (url: string, services: readonly ServiceType[]): { template: InfrastructureTemplate | null, endpoints: EndpointInput[] } {
  const has = (type: ServiceType) => services.includes(type)
  const repositories = has('aasRepository') && has('submodelRepository')
  const registries = has('aasRegistry') || has('submodelRegistry')
  if (repositories && registries) {
    return { template: 'mono-all', endpoints: [{ type: 'aasEnvironment', url }] }
  }
  if (repositories) {
    // Registries and discovery, if any, have URLs of their own.
    return { template: 'mono-repo', endpoints: [{ type: 'aasEnvironment', url }] }
  }
  if (has('aasRepository')) {
    return { template: 'identifiable', endpoints: services.filter(type => (['aasRepository', 'conceptDescriptionRepository', 'aasDiscovery'] as ServiceType[]).includes(type)).map(type => ({ type, url })) }
  }
  if (services.length > 0) {
    return { template: 'full', endpoints: services.map(type => ({ type, url })) }
  }
  return { template: null, endpoints: [] }
}

async function detectWith (url: string, allowPrivateNetwork: boolean) {
  const guardedFetch = createGuardedFetch({
    allowedOrigins: new Set([new URL(url).origin]),
    allowPrivateNetwork,
    timeoutMs: 10_000,
    maxResponseBytes: 5 * 1024 * 1024,
  })
  const latencies: number[] = []
  let signIn = false
  const ask = async (path: string): Promise<Response> => {
    const started = performance.now()
    const response = await guardedFetch(`${url}${path}`, { headers: { Accept: 'application/json' } })
    latencies.push(performance.now() - started)
    signIn ||= response.status === 401
    return response
  }
  const [description, ...answers] = await Promise.allSettled([
    ask('/description'),
    ...Object.values(servicePaths).map(path => ask(path)),
  ])
  const failure = [description, ...answers].find(result => result.status === 'rejected')
  const answered = [description, ...answers].some(result => result.status === 'fulfilled')
  if (!answered) {
    throw (failure as PromiseRejectedResult).reason
  }
  const profiles = description.status === 'fulfilled' ? await profilesOf(description.value) : null
  const types = Object.keys(servicePaths) as ServiceType[]
  const services: ServiceType[] = []
  for (const [index, type] of types.entries()) {
    const answer = answers[index]!
    const byPath = answer.status === 'fulfilled' && served(answer.value)
    if (answer.status === 'fulfilled') {
      await answer.value.body?.cancel()
    }
    if (byPath || (profiles ?? []).some(profile => serviceProfiles[type].test(profile))) {
      services.push(type)
    }
  }
  return { profiles, services, signIn, latencyMs: Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) }
}

/**
 * Asks an address what it serves: its `/description` profiles and one cheap
 * request per AAS service. Suggests a deployment and its endpoints, and the
 * features the profiles announce. A private or loopback address is tried only
 * where the deployment allows such targets.
 */
export async function detectInfrastructure (deps: StudioDeps, rawUrl: string): Promise<InfrastructureDetection> {
  const parsed = new URL(rawUrl)
  const rejected = rejectUrl(parsed)
  if (rejected) {
    throw new StudioProblem('endpoint_rejected', rejected, { violations: [{ path: 'url', message: rejected }] })
  }
  const url = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`
  const none = { url, latencyMs: null, services: [], announced: { history: false, changeFeed: false, rebac: false }, signIn: false, template: null, endpoints: [] }
  let privateNetwork = false
  let found
  try {
    found = await detectWith(url, false)
  } catch (error) {
    if (!(error instanceof NetworkFailure && error.kind === 'blocked' && deps.config.allowPrivateNetworkTargets)) {
      return { ...none, reachable: false, privateNetwork, error: error instanceof Error ? error.message : 'request failed' }
    }
    privateNetwork = true
    try {
      found = await detectWith(url, true)
    } catch (retryError) {
      return { ...none, reachable: false, privateNetwork, error: retryError instanceof Error ? retryError.message : 'request failed' }
    }
  }
  const deployment = suggestDeployment(url, found.services)
  const profiles: ServiceProfiles = Object.fromEntries(deployment.endpoints.map(endpoint => [endpoint.type, found.profiles]))
  const { history, changeFeed, rebac } = announcedFeatures({ template: deployment.template ?? 'full', endpoints: deployment.endpoints, serviceProfiles: profiles })
  return {
    url,
    reachable: true,
    error: null,
    privateNetwork,
    latencyMs: found.latencyMs,
    services: found.services,
    announced: { history, changeFeed, rebac },
    signIn: found.signIn,
    ...deployment,
  }
}
