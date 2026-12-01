import type { IfcElementInfo, MeshBatch, ModelParser, ProgressCallback } from '../types.ts'
import type { ParserRequest, ParserResponse, WorkerMessage } from './protocol.ts'

type Pending = {
  resolve: (value: any) => void
  reject: (error: Error) => void
  onProgress?: ProgressCallback
}

const absolute = (url: string) => new URL(url, document.baseURI).href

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
 * main thread.
 */
export class ParserClient {
  #pending = new Map<number, Pending>()
  #nextId = 1
  #ready: Promise<Send>
  #worker: Worker | null = null
  #blobUrl: string | null = null
  #disposed = false
  readonly #parser: ModelParser

  constructor (parser: ModelParser) {
    this.#parser = parser
    this.#ready = this.#startWorker().catch(() => this.#startLocal())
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
    this.#disposed = true
    this.#worker?.terminate()
    if (this.#blobUrl) {
      URL.revokeObjectURL(this.#blobUrl)
    }
    for (const pending of this.#pending.values()) {
      pending.reject(new Error('The viewer was closed.'))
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

  /** The first worker that starts: the classic script, else the module. */
  async #startWorker (): Promise<Send> {
    const url = absolute(this.#parser.workerUrl)
    try {
      const script = await fetch(url).then(response => (response.ok ? response.text() : Promise.reject(new Error(response.statusText))))
      return await this.#startWorkerFrom(new Blob([script], { type: 'text/javascript' }), 'classic')
    } catch {
      return this.#startWorkerFrom(new Blob([`import ${JSON.stringify(url)}`], { type: 'text/javascript' }), 'module')
    }
  }

  /** Resolves once the worker answered, so nothing is handed to a worker that never started. */
  #startWorkerFrom (script: Blob, kind: WorkerKind): Promise<Send> {
    return new Promise((resolve, reject) => {
      if (this.#disposed) {
        reject(new Error('The viewer was closed.'))
        return
      }
      const blobUrl = URL.createObjectURL(script)
      const worker = new Worker(blobUrl, { type: kind })
      this.#worker = worker
      this.#blobUrl = blobUrl
      const stop = () => {
        worker.terminate()
        URL.revokeObjectURL(blobUrl)
        this.#worker = null
        this.#blobUrl = null
        reject(new Error('The parser worker did not start.'))
      }
      worker.addEventListener('error', stop, { once: true })
      worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
        if (event.data.type === 'ready') {
          worker.removeEventListener('error', stop)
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
    const handle = createParserHandler(open, response => this.#receive(response))
    return request => void handle(request)
  }
}
