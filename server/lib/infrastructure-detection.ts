// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { EndpointInput, InfrastructureDetection, InfrastructureTemplate, ServiceProfiles, ServiceType } from '#shared/contract'
import type { StudioDeps } from './deps'
import { templateRules } from '#shared/contract'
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

/** The service names of the IDTA and BaSyx profiles in `/description`. */
const serviceProfiles: Record<ServiceType, RegExp> = {
  aasRepository: /\/AssetAdministrationShellRepositoryServiceSpecification\//,
  submodelRepository: /\/SubmodelRepositoryService(?:Specification)?\//,
  conceptDescriptionRepository: /\/ConceptDescriptionRepositoryService(?:Specification)?\//,
  aasRegistry: /\/AssetAdministrationShellRegistryServiceSpecification\//,
  submodelRegistry: /\/SubmodelRegistryServiceSpecification\//,
  aasDiscovery: /\/DiscoveryServiceSpecification\//,
}

/** Gateways can return the same challenge or generic JSON for every path. */
async function served (response: Response): Promise<boolean> {
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) {
    await response.body?.cancel()
    return false
  }
  try {
    const body = await response.json() as { result?: unknown }
    return Array.isArray(body.result)
  } catch {
    return false
  }
}

/** The deployment the found services suggest, with its endpoints at the address. */
export function suggestDeployment (url: string, services: readonly ServiceType[]): { template: InfrastructureTemplate | null, endpoints: EndpointInput[] } {
  const has = (type: ServiceType) => services.includes(type)
  for (const template of ['mono-all', 'mono-repo'] as const) {
    const served = templateRules[template].environmentServes
    if (services.length === served.length && served.every(type => has(type))) {
      return { template, endpoints: [{ type: 'aasEnvironment', url }] }
    }
  }
  const endpoints = services.map(type => ({ type, url }))
  if (has('aasRepository') && services.every(type => templateRules.identifiable.allowed.includes(type))) {
    return { template: 'identifiable', endpoints }
  }
  return { template: services.length > 0 ? 'full' : null, endpoints }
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
    ...Object.values(servicePaths).map(path => ask(path).then(served)),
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
    const byPath = answer.status === 'fulfilled' && answer.value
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
 * when both the administrator and the deployment allow such targets.
 */
export async function detectInfrastructure (deps: StudioDeps, rawUrl: string, allowPrivateNetwork: boolean): Promise<InfrastructureDetection> {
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
    if (!(allowPrivateNetwork && deps.config.allowPrivateNetworkTargets && error instanceof NetworkFailure && error.kind === 'blocked')) {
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
