// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { RunnerMessage, RunRequest } from './lua.worker'
import type { LuaValue, RunResult } from './model/lua-run'
import wasmUrl from 'wasmoon/dist/glue.wasm?url'
import LuaWorker from './lua.worker?worker&inline'
import { runTimeoutMs } from './model/lua-run'

// Runs a transformation in Lua 5.4 (wasmoon, 0.3 MB of WebAssembly), loaded
// on first use. In a worker started from a blob: URL (`?worker&inline`), the
// only kind an app frame may start (`sandbox.workers`, ADR 0038). Where no
// worker starts, nothing runs: on the page, a script stuck in a library call
// could not be stopped and would freeze the editor.

/** How long past the time limit the worker may take before it is ended. */
const graceMs = 2000

const absolute = (url: string) => new URL(url, document.baseURI).href

let worker: Worker | undefined
let ready: Promise<boolean> | undefined
let nextId = 0
const pending = new Map<number, (result: RunResult) => void>()

function startWorker (): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const started = new LuaWorker()
      worker = started
      started.addEventListener('error', () => {
        stopWorker('The Lua worker stopped.')
        resolve(false)
      }, { once: true })
      started.addEventListener('message', (event: MessageEvent<RunnerMessage>) => {
        if (event.data.type === 'ready') {
          resolve(true)
        } else {
          pending.get(event.data.id)?.(event.data.result)
          pending.delete(event.data.id)
        }
      })
    } catch {
      resolve(false)
    }
  })
}

/** Ends the worker; the runs it still had get `reason` as their answer, the next run starts another. */
function stopWorker (reason: string, timeout = false) {
  worker?.terminate()
  worker = undefined
  ready = undefined
  for (const answer of pending.values()) {
    answer({ ok: false, error: reason, line: undefined, timeout })
  }
  pending.clear()
}

/** Runs `aimc_main(sources)` of a script once. */
export async function runLua (script: string, sources: Record<string, LuaValue>, timeoutMs = runTimeoutMs): Promise<RunResult> {
  ready ??= startWorker()
  if (!(await ready) || !worker) {
    // The next run tries again.
    ready = undefined
    return { ok: false, error: 'The Lua worker could not start.', line: undefined, timeout: false }
  }
  const id = nextId++
  const request: RunRequest = { id, wasmUrl: absolute(wasmUrl), script, sources, timeoutMs }
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      // Stuck outside Lua's instructions: end the worker; the next run starts another.
      stopWorker('timeout', true)
    }, timeoutMs + graceMs)
    pending.set(id, result => {
      clearTimeout(timer)
      resolve(result)
    })
    worker!.postMessage(request)
  })
}
