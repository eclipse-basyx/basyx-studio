// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { LuaValue, RunResult } from './model/lua-run'
import { LuaFactory } from 'wasmoon'
import { runTransformation } from './model/lua-run'

// Runs transformations off the page: a script that loops in Lua stops at the
// time limit, and one stuck in a library call (`string.rep` of a huge string)
// is ended by terminating the worker, while the editor stays responsive.

export interface RunRequest { id: number, wasmUrl: string, script: string, sources: Record<string, LuaValue>, timeoutMs: number }
export type RunnerMessage = { type: 'ready' } | { type: 'result', id: number, result: RunResult }

// Typed here: the DOM and WebWorker libraries do not go together in one program.
const scope = globalThis as unknown as {
  postMessage: (message: RunnerMessage) => void
  addEventListener: (type: 'message', listener: (event: MessageEvent<RunRequest>) => void) => void
}

let factory: LuaFactory | undefined

scope.addEventListener('message', event => {
  const { id, wasmUrl, script, sources, timeoutMs } = event.data
  factory ??= new LuaFactory(wasmUrl)
  // Every request gets an answer, also when Lua cannot be loaded at all.
  void runTransformation(factory, script, sources, timeoutMs)
    .catch((error: unknown): RunResult => ({ ok: false, error: error instanceof Error ? error.message : String(error), line: undefined, timeout: false }))
    .then(result => scope.postMessage({ type: 'result', id, result }))
})
scope.postMessage({ type: 'ready' })
