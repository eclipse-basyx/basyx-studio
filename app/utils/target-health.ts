// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { CheckedEndpoint, ConnectionCheck, ServiceType, Target, TargetHealth } from '#shared/contract'

/**
 * A live target's state on the targets page: answering, waiting for the
 * user's sign-in, partly or not answering at its last check, or not checked.
 */
export type HealthState = 'online' | 'signIn' | 'partial' | 'down' | 'unchecked'

/** The filter chips: problems are both partly and not answering. */
export type HealthFilter = 'online' | 'signIn' | 'problem'

export interface HealthSummary {
  state: HealthState
  /** The last check, if there was one. */
  check: ConnectionCheck | null
  /** Average response time of the endpoints that answered at the last check. */
  latencyMs: number | null
  /** The endpoints that did not answer at the last check. */
  failing: CheckedEndpoint[]
}

export function healthOf (target: Target, health: TargetHealth | undefined): HealthSummary {
  const check = health?.checks[0] ?? null
  const signIn = target.authenticationState === 'required'
  if (!check) {
    return { state: signIn ? 'signIn' : 'unchecked', check, latencyMs: null, failing: [] }
  }
  const failing = check.endpoints.filter(endpoint => !endpoint.reachable)
  let state: HealthState = signIn ? 'signIn' : 'online'
  if (failing.length > 0) {
    state = failing.length === check.endpoints.length ? 'down' : 'partial'
  }
  return {
    state,
    check,
    latencyMs: averageLatency(check),
    failing,
  }
}

/** Average response time of a check's answering endpoints. */
export function averageLatency (check: ConnectionCheck): number | null {
  const latencies = check.endpoints.flatMap(endpoint => endpoint.reachable && endpoint.latencyMs !== null ? [endpoint.latencyMs] : [])
  return latencies.length > 0 ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null
}

export function filterOf (state: HealthState): HealthFilter | null {
  return state === 'partial' || state === 'down' ? 'problem' : (state === 'unchecked' ? null : state)
}

/**
 * A state's dot and text colour, as the targets page design draws them:
 * round dots for answering and waiting, square ones for problems, so colour
 * is not the only cue.
 */
export const healthDots: Record<HealthState, { color: string, rounded: string, text: string }> = {
  online: { color: 'online', rounded: 'circle', text: 'text-online-text' },
  signIn: { color: 'waiting', rounded: 'circle', text: 'text-waiting-text' },
  partial: { color: 'problem', rounded: 'sm', text: 'text-problem-text' },
  down: { color: 'problem', rounded: 'sm', text: 'text-problem-text' },
  unchecked: { color: 'outline', rounded: 'circle', text: 'text-medium-emphasis' },
}

/** When the endpoints that fail now started failing: the oldest of the unbroken run of failed checks. */
export function failingSince (health: TargetHealth | undefined): string | null {
  let since: string | null = null
  for (const check of health?.checks ?? []) {
    if (check.endpoints.every(endpoint => endpoint.reachable)) {
      break
    }
    since = check.checkedAt
  }
  return since
}

/** Whether a service answered at the last check: `null` before the first one. */
export function serviceAnswered (health: TargetHealth | undefined, type: ServiceType): boolean | null {
  const endpoint = health?.services.find(service => service.type === type)?.endpoint
  const result = health?.checks[0]?.endpoints.find(entry => entry.type === endpoint)
  return result ? result.reachable : null
}

/** The registries are one pill on a card, as users think of them. */
export function servicePills (health: TargetHealth | undefined): Array<{ key: string, types: ServiceType[] }> {
  const types = health?.services.map(service => service.type) ?? []
  const pills: Array<{ key: string, types: ServiceType[] }> = []
  for (const [key, members] of [
    ['aasRepository', ['aasRepository']],
    ['submodelRepository', ['submodelRepository']],
    ['registries', ['aasRegistry', 'submodelRegistry']],
    ['aasDiscovery', ['aasDiscovery']],
    ['conceptDescriptionRepository', ['conceptDescriptionRepository']],
  ] as const) {
    const present = members.filter(type => types.includes(type))
    if (present.length > 0) {
      pills.push({ key, types: present })
    }
  }
  return pills
}

/** The icons the targets page design gives access modes: a person, a service account's shield, an open lock. */
export const accessIcons: Record<string, string> = {
  unsecured: 'mdi-lock-open-variant-outline',
  deployment_client_credentials: 'mdi-shield-outline',
  delegated_user: 'mdi-account-outline',
}

/** The icons of the deployment templates: layers for one URL, a grid for separate services. */
export const templateIcons: Record<string, string> = {
  'mono-all': 'mdi-layers-outline',
  'mono-repo': 'mdi-layers-triple-outline',
  'identifiable': 'mdi-cube-outline',
  'full': 'mdi-view-grid-outline',
}

/**
 * An infrastructure's avatar: the key while it waits for the user's
 * sign-in (orange), its access mode otherwise, grey when unsecured.
 */
export function avatarOf (state: HealthState, securityMode: string | null): { icon: string, color: string, text: string } {
  if (state === 'signIn') {
    return { icon: 'mdi-key-variant', color: 'secondary-tint', text: 'text-secondary' }
  }
  if (securityMode === 'unsecured' || securityMode === null) {
    return { icon: accessIcons.unsecured!, color: 'neutral-tint', text: 'text-ink-muted' }
  }
  return { icon: accessIcons[securityMode] ?? 'mdi-server-network', color: 'accent-tint', text: 'text-primary' }
}
