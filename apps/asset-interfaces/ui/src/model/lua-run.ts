// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { LuaFactory } from 'wasmoon'

// Runs a transformation once, as a Data Mapping Processor would: the script
// is loaded, the global `aimc_main` is called with the sources by SourceId,
// and the table it returns gives the sinks' values by SinkId. Lua 5.4
// (wasmoon), in a sandbox without files, the operating system, loading code
// or the debug library, and with a time limit that `pcall` cannot catch.
// Without Vue or the DOM, so it runs in a worker, on the page and in the
// unit tests.

export type LuaValue = number | string | boolean | null

export type RunResult
  = | { ok: true, outputs: Record<string, LuaValue>, globals: string[], milliseconds: number, /** Each block's value, where the script returns them second (the editor's test of blocks). */ trace?: Record<string, LuaValue> }
    | { ok: false, error: string, line: number | undefined, timeout: boolean }

/** The most time one run may take. */
export const runTimeoutMs = 1000

/** wasmoon's message when the time limit stopped a thread. */
const timeoutMessage = 'thread timeout exceeded'

// The time limit is raised as a userdata error from an instruction hook; a
// script's own errors are strings or tables. Catching functions pass the
// limit on, so a loop around `pcall` cannot outlive it.
const sandbox = `
io = nil; os = nil; package = nil; require = nil; debug = nil
load = nil; loadstring = nil; loadfile = nil; dofile = nil; collectgarbage = nil
do
  local raw_pcall, raw_xpcall, raw_resume, pack, unpack = pcall, xpcall, coroutine.resume, table.pack, table.unpack
  local function pass_limit (results)
    if not results[1] and type(results[2]) == "userdata" then error(results[2], 0) end
    return unpack(results, 1, results.n)
  end
  pcall = function (...) return pass_limit(pack(raw_pcall(...))) end
  xpcall = function (f, handler, ...)
    return pass_limit(pack(raw_xpcall(f, function (e) if type(e) == "userdata" then return e end return handler(e) end, ...)))
  end
  coroutine.resume = function (...) return pass_limit(pack(raw_resume(...))) end
end
`

/** The names of the globals, to notice a script that keeps state between runs. */
const listGlobals = String.raw`local names = {} for name in pairs(_G) do names[#names + 1] = name end return table.concat(names, "\n")`

/** Calls the global entry point, as a processor does: a local `aimc_main` is not found. */
const callEntryPoint = `local main = rawget(_G, "aimc_main")
if type(main) ~= "function" then error("aimc_main is not defined", 0) end
return main(__aimc_sources)`

function lineOf (message: string): number | undefined {
  const match = /\[string "transformation"\]:(\d+):/.exec(message)
  return match ? Number(match[1]) : undefined
}

function plain (value: unknown): LuaValue {
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
    return value
  }
  return value === undefined || value === null ? null : String(value)
}

/** Runs `aimc_main(sources)` of a script with the given source values. */
export async function runTransformation (factory: LuaFactory, script: string, sources: Record<string, LuaValue>, timeoutMs = runTimeoutMs): Promise<RunResult> {
  const started = Date.now()
  let engine: Awaited<ReturnType<LuaFactory['createEngine']>> | undefined
  try {
    engine = await factory.createEngine({ openStandardLibs: true, injectObjects: false, enableProxy: false })
    await engine.doString(sandbox)
    const before = new Set(String(await engine.doString(listGlobals)).split('\n'))
    engine.global.set('__aimc_sources', Object.fromEntries(Object.entries(sources).filter(([, value]) => value !== null)))
    // Threads of their own, so the time limit stops endless loops (an instruction hook).
    const load = engine.global.newThread()
    load.loadString(script, 'transformation')
    await load.run(0, { timeout: timeoutMs })
    const call = engine.global.newThread()
    call.loadString(callEntryPoint, 'call')
    const [returned, traced] = await call.run(0, { timeout: Math.max(1, timeoutMs - (Date.now() - started)) })
    if (typeof returned !== 'object' || returned === null) {
      return { ok: false, error: 'aimc_main did not return a table', line: undefined, timeout: false }
    }
    const outputs = Object.fromEntries(Object.entries(returned as Record<string, unknown>).map(([key, value]) => [key, plain(value)]))
    const after = String(await engine.doString(listGlobals)).split('\n')
    const globals = after.filter(name => !before.has(name) && name !== 'aimc_main' && name !== '__aimc_sources')
    const trace = typeof traced === 'object' && traced !== null
      ? Object.fromEntries(Object.entries(traced as Record<string, unknown>).map(([key, value]) => [key, plain(value)]))
      : undefined
    return { ok: true, outputs, globals, milliseconds: Date.now() - started, ...(trace ? { trace } : {}) }
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).replace(/\s*stack traceback:[\s\S]*$/, '')
    const timeout = message.includes(timeoutMessage)
    return { ok: false, error: message.replace(/^\[string "[^"]*"\]:\d+:\s*/, ''), line: timeout ? undefined : lineOf(message), timeout }
  } finally {
    engine?.global.close()
  }
}
