import type { LuaFactory } from 'wasmoon'

// Runs a transformation once, as a Data Mapping Processor would: the script
// is loaded, `aimc_main` is called with the sources by SourceId, and the
// table it returns gives the sinks' values by SinkId. Lua 5.4 (wasmoon), in
// a sandbox without files, the operating system, loading code or the debug
// library, and with a time limit. Without Vue or the DOM, so it runs in a
// worker, on the page and in the unit tests.

export type LuaValue = number | string | boolean | null

export type RunResult
  = | { ok: true, outputs: Record<string, LuaValue>, globals: string[], milliseconds: number }
    | { ok: false, error: string, line: number | undefined, timeout: boolean }

/** The most time one run may take. */
export const runTimeoutMs = 1000

const sandbox = `
io = nil; os = nil; package = nil; require = nil; debug = nil
load = nil; loadstring = nil; loadfile = nil; dofile = nil; collectgarbage = nil
`

/** The names of the globals, to notice a script that keeps state between runs. */
const listGlobals = String.raw`local names = {} for name in pairs(_G) do names[#names + 1] = name end return table.concat(names, "\n")`

function lineOf (message: string): number | undefined {
  const match = /\[string "[^"]*"\]:(\d+):/.exec(message) ?? /:(\d+):/.exec(message)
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
  const engine = await factory.createEngine({ openStandardLibs: true, injectObjects: false, enableProxy: false })
  const started = Date.now()
  try {
    await engine.doString(sandbox)
    const before = new Set(String(await engine.doString(listGlobals)).split('\n'))
    engine.global.set('__aimc_sources', Object.fromEntries(Object.entries(sources).filter(([, value]) => value !== null)))
    // A thread of its own, so the time limit stops endless loops (an instruction hook).
    const thread = engine.global.newThread()
    thread.loadString(`${script}\nif type(aimc_main) ~= "function" then error("aimc_main is not defined", 0) end\nreturn aimc_main(__aimc_sources)`)
    const [returned] = await thread.run(0, { timeout: timeoutMs })
    if (typeof returned !== 'object' || returned === null) {
      return { ok: false, error: 'aimc_main did not return a table', line: undefined, timeout: false }
    }
    const outputs = Object.fromEntries(Object.entries(returned as Record<string, unknown>).map(([key, value]) => [key, plain(value)]))
    const after = String(await engine.doString(listGlobals)).split('\n')
    const globals = after.filter(name => !before.has(name) && name !== 'aimc_main' && name !== '__aimc_sources')
    return { ok: true, outputs, globals, milliseconds: Date.now() - started }
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).replace(/\s*stack traceback:[\s\S]*$/, '')
    const timeout = /timeout/i.test(message)
    return { ok: false, error: message.replace(/^\[string "[^"]*"\]:\d+:\s*/, ''), line: timeout ? undefined : lineOf(message), timeout }
  } finally {
    engine.global.close()
  }
}
