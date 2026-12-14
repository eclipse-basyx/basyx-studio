// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ModelParser } from '../../../packages/file-viewer/src/model/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ParserClient } from '../../../packages/file-viewer/src/model/parsers/client'

// How the 3D viewer starts its parser worker (ADR 0038): a classic worker
// from the script's text, which starts in an app frame without an origin of
// its own; an ES build as a module; else the parser on the main thread.
// Closing the viewer stops all of it. Workers and `fetch` are fakes.

const workerUrl = 'http://apps.test/app/a/ui/assets/ifc.worker.js'
const classicScript = 'self.postMessage({ type: "ready", script: self.location.href })'
const esScript = 'self.postMessage({ type: "ready", script: import.meta.url })'

/** The blob behind each object URL, and which URLs were revoked. */
let blobs: Map<string, Blob>
let revoked: string[]
/** Whether a worker of that kind starts, or its constructor throws. */
let starts: Record<WorkerType, 'ready' | 'error' | 'never' | 'throws'>
let workers: FakeWorker[]
let script: Promise<string>

class FakeWorker extends EventTarget {
  readonly type: WorkerType
  readonly text: Promise<string>
  readonly posted: unknown[] = []
  terminated = false

  constructor (url: string, options: WorkerOptions = {}) {
    super()
    this.type = options.type ?? 'classic'
    if (starts[this.type] === 'throws') {
      throw new TypeError('This document requires \'TrustedScriptURL\' assignment.')
    }
    this.text = blobs.get(url)!.text()
    workers.push(this)
    void this.text.then(text => {
      // A classic worker cannot parse `import.meta`.
      const outcome = this.type === 'classic' && text.includes('import.meta') ? 'error' : starts[this.type]
      if (outcome === 'ready') {
        this.dispatchEvent(new MessageEvent('message', { data: { type: 'ready', script: url } }))
      } else if (outcome === 'error') {
        this.dispatchEvent(new Event('error'))
      }
    })
  }

  postMessage (request: { id: number }) {
    this.posted.push(request)
    this.dispatchEvent(new MessageEvent('message', { data: { type: 'meshes', id: request.id, meshes: [] } }))
  }

  terminate () {
    this.terminated = true
  }
}

function ifcParser (): ModelParser & { open: ReturnType<typeof vi.fn> } {
  return {
    format: 'ifc',
    workerUrl: 'assets/ifc.worker.js',
    wasmUrl: 'assets/web-ifc.wasm',
    open: vi.fn(async () => async () => ({ meshes: [] })),
  }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
  blobs = new Map()
  revoked = []
  workers = []
  starts = { classic: 'ready', module: 'ready' }
  script = Promise.resolve(classicScript)
  let next = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => {
    const url = `blob:null/${++next}`
    blobs.set(url, blob as Blob)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(url => void revoked.push(url))
  vi.stubGlobal('document', { baseURI: 'http://apps.test/app/a/ui/index.html' })
  vi.stubGlobal('Worker', FakeWorker)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe(workerUrl)
    const text = await Promise.race([script, new Promise<never>((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))])
    return new Response(text)
  }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ParserClient', () => {
  it('starts a classic worker from the script\'s text', async () => {
    const parser = ifcParser()
    const client = new ParserClient(parser)
    expect(await client.parse(new Uint8Array(3))).toEqual([])
    expect(workers).toHaveLength(1)
    expect(workers[0]).toMatchObject({ type: 'classic', terminated: false })
    expect(await workers[0]!.text).toBe(classicScript)
    expect(workers[0]!.posted).toEqual([{ type: 'parse', id: 1, bytes: expect.any(Uint8Array), wasmUrl: 'http://apps.test/app/a/ui/assets/web-ifc.wasm' }])
    expect(parser.open).not.toHaveBeenCalled()
    client.dispose()
    expect(revoked).toEqual(['blob:null/1'])
  })

  it('imports an ES build of the worker from its own URL in a module worker', async () => {
    script = Promise.resolve(esScript)
    const client = new ParserClient(ifcParser())
    expect(await client.parse(new Uint8Array(3))).toEqual([])
    expect(workers.map(worker => [worker.type, worker.terminated])).toEqual([['classic', true], ['module', false]])
    expect(await workers[1]!.text).toBe(`import ${JSON.stringify(workerUrl)}`)
    expect(revoked).toEqual(['blob:null/1'])
  })

  it('parses on the main thread where no worker starts', async () => {
    starts = { classic: 'error', module: 'error' }
    const parser = ifcParser()
    const client = new ParserClient(parser)
    expect(await client.parse(new Uint8Array(3))).toEqual([])
    expect(parser.open).toHaveBeenCalledOnce()
    expect(workers.every(worker => worker.terminated)).toBe(true)
    expect(revoked).toEqual(['blob:null/1', 'blob:null/2'])
  })

  it('revokes the URL of a worker whose constructor throws', async () => {
    starts = { classic: 'throws', module: 'throws' }
    const parser = ifcParser()
    const client = new ParserClient(parser)
    expect(await client.parse(new Uint8Array(3))).toEqual([])
    expect(parser.open).toHaveBeenCalledOnce()
    expect(revoked).toEqual(['blob:null/1', 'blob:null/2'])
  })

  it('starts nothing once closed while it fetches the script', async () => {
    script = new Promise(() => {})
    const parser = ifcParser()
    const client = new ParserClient(parser)
    const parse = client.parse(new Uint8Array(3))
    await flush()
    client.dispose()
    await expect(parse).rejects.toThrow('The viewer was closed.')
    await flush()
    expect(workers).toHaveLength(0)
    expect(parser.open).not.toHaveBeenCalled()
  })

  it('stops a starting worker when closed', async () => {
    starts = { classic: 'never', module: 'never' }
    const parser = ifcParser()
    const client = new ParserClient(parser)
    const parse = client.parse(new Uint8Array(3))
    await flush()
    expect(workers).toHaveLength(1)
    client.dispose()
    await expect(parse).rejects.toThrow('The viewer was closed.')
    await flush()
    expect(workers).toHaveLength(1)
    expect(workers[0]!.terminated).toBe(true)
    expect(revoked).toContain('blob:null/1')
    expect(parser.open).not.toHaveBeenCalled()
  })
})
