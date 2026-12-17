// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Types for backend apps, which run in an isolated Deno process. A backend
// module exports one async function per method; the UI part of the same app
// calls them with `client.backend.call(name, params)`.
//
//   export async function summarize (params, { studio }) {
//     const shells = await studio.call('studio.aas.listShells', { limit: 10 })
//     return { count: shells.items.length }
//   }
//
// The process can reach nothing but Studio's capability endpoint. Each call
// carries a short-lived capability token for the calling user and target.

import type { AppSettingValue, Methods } from './protocol.ts'

/**
 * Capability methods a backend may call: AAS access on the caller's target,
 * and the app's HTTP connections (ADR 0047), with bodies as `Uint8Array`
 * like in the UI.
 */
export type BackendMethodName = Extract<keyof Methods, `studio.aas.${string}`> | 'studio.connections.call'

export interface BackendStudio {
  call: <M extends BackendMethodName>(method: M, params: Methods[M]['params']) => Promise<Methods[M]['result']>
}

export interface BackendContext {
  studio: BackendStudio
  /** The app's settings for the call's target, as in the UI's `context.settings` (Studio app API 0.1.9). */
  settings: Record<string, AppSettingValue | null>
  /** Whether the call's target binds each declared connection, as in the UI's `context.connections` (Studio app API 0.1.9). */
  connections: Record<string, { bound: boolean }>
}

export type BackendHandler<P = unknown, R = unknown> = (params: P, context: BackendContext) => R | Promise<R>
