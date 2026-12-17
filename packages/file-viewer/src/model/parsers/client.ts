// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { IfcElementInfo, MeshBatch, ModelParser, ProgressCallback } from '../types.ts'
import type { ParserRequest, ParserResponse, WorkerMessage } from './protocol.ts'

type Pending = {
  resolve: (value: any) => void
  reject: (error: Error) => void
  onProgress?: ProgressCallback
}

const absolute = (url: string) => new URL(url, document.baseURI).href
const closed = () => new Error('The viewer was closed.')

type Send = (request: ParserRequest, transfer: Transferable[]) => void

/** Whether a worker's script is a classic script or an ES module. */
type WorkerKind = 'classic' | 'module'

/**
 * Runs a parser (IFC or STEP) in its worker. In the opaque origin of a
 * sandboxed app frame (ADR 0038), Chromium starts no module worker, and a
 * classic one cannot load scripts (`importScripts`); it can only fetch. So
 * the worker starts from a `blob:` URL that holds the bundled script itself,
 * built as a classic script (Vite's `worker.format: 'iife'`, the default and
 * that of `studioApp()`). Where the script is an ES module (Vite's dev
 * server, or a build with `worker.format: 'es'`), it is imported by a
 * module worker instead. Where no worker starts, the parsers run on the
 * main thread. Closing the viewer stops all of this.
 */
export class ParserClient {
  #pending = new Map<number, Pending>()
  #nextId = 1
  #ready: Promise<Send>
  #worker: Worker | null = null
  #blobUrl: string | null = null
  /** Aborted when the viewer closes: startup stops, and waiting calls fail. */
  readonly #closed = new AbortController()
  readonly #parser: ModelParser

  constructor (parser: ModelParser) {
    this.#parser = parser
    // Once closed, nothing starts: not even the parser on the main thread.
    this.#ready = this.#startWorker().catch(error => (this.#closed.signal.aborted ? Promise.reject(error) : this.#startLocal()))
    this.#ready.catch(() => {})
  }

  /** The triangles of a file. The bytes are handed over, not copied. */
  async parse (bytes: Uint8Array, onProgress?: ProgressCallback): Promise<MeshBatch[]> {
    const wasmUrl = absolute(this.#parser.wasmUrl)
    return this.#call(id => ({ type: 'parse', id, bytes, wasmUrl }), [bytes.buffer as ArrayBuffer], onProgress)
  }

  /** The properties of an element of the IFC model parsed last. */
  async element (expressId: number): Promise<IfcElementInfo> {
    return this.#call(id => ({ type: 'element', id, expressId }), [])
  }

  dispose (): void {
    this.#closed.abort(closed())
    this.#worker?.terminate()
    if (this.#blobUrl) {
      URL.revokeObjectURL(this.#blobUrl)
    }
    for (const pending of this.#pending.values()) {
      pending.reject(closed())
    }
    this.#pending.clear()
  }

  async #call<T> (request: (id: number) => ParserRequest, transfer: Transferable[], onProgress?: ProgressCallback): Promise<T> {
    const send = await this.#ready
    const id = this.#nextId++
    return new Promise<T>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject, onProgress })
      send(request(id), transfer)
    })
  }

  #receive (response: ParserResponse): void {
    const pending = this.#pending.get(response.id)
    if (!pending) {
      return
    }
    switch (response.type) {
      case 'progress': {
        pending.onProgress?.(response.progress)
        return
      }
      case 'meshes': {
        pending.resolve(response.meshes)
        break
      }
      case 'element': {
        pending.resolve(response.element)
        break
      }
      case 'error': {
        pending.reject(new Error(response.message))
        break
      }
    }
    this.#pending.delete(response.id)
  }

  /**
   * The first worker that starts: the script as a classic one, else as a
   * module. An ES build of a parser worker cannot start as a classic one
   * (its `import.meta.url`, ./worker.ts), so it is imported from its own
   * URL, against which its relative imports resolve.
   */
  async #startWorker (): Promise<Send> {
    const url = absolute(this.#parser.workerUrl)
    try {
      const response = await fetch(url, { signal: this.#closed.signal })
      if (!response.ok) {
        throw new Error(response.statusText)
      }
      return await this.#startWorkerFrom(new Blob([await response.text()], { type: 'text/javascript' }), 'classic')
    } catch (error) {
      if (this.#closed.signal.aborted) {
        throw error
      }
      return this.#startWorkerFrom(new Blob([`import ${JSON.stringify(url)}`], { type: 'text/javascript' }), 'module')
    }
  }

  /** Resolves once the worker answered, so nothing is handed to a worker that never started. */
  #startWorkerFrom (script: Blob, kind: WorkerKind): Promise<Send> {
    return new Promise((resolve, reject) => {
      if (this.#closed.signal.aborted) {
        reject(closed())
        return
      }
      const blobUrl = URL.createObjectURL(script)
      let worker: Worker
      try {
        worker = new Worker(blobUrl, { type: kind })
      } catch (error) {
        URL.revokeObjectURL(blobUrl)
        reject(error)
        return
      }
      this.#worker = worker
      this.#blobUrl = blobUrl
      const stop = (error: Error) => {
        worker.terminate()
        URL.revokeObjectURL(blobUrl)
        this.#worker = null
        this.#blobUrl = null
        this.#closed.signal.removeEventListener('abort', cancel)
        reject(error)
      }
      const fail = () => stop(new Error('The parser worker did not start.'))
      const cancel = () => stop(closed())
      worker.addEventListener('error', fail, { once: true })
      this.#closed.signal.addEventListener('abort', cancel, { once: true })
      worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
        if (event.data.type === 'ready') {
          worker.removeEventListener('error', fail)
          this.#closed.signal.removeEventListener('abort', cancel)
          resolve((request, transfer) => worker.postMessage(request, transfer))
        } else {
          this.#receive(event.data)
        }
      })
    })
  }

  async #startLocal (): Promise<(request: ParserRequest) => void> {
    this.#worker = null
    const [{ createParserHandler }, open] = await Promise.all([import('./handler.ts'), this.#parser.open()])
    if (this.#closed.signal.aborted) {
      throw closed()
    }
    const handle = createParserHandler(open, response => this.#receive(response))
    return request => void handle(request)
  }
}
