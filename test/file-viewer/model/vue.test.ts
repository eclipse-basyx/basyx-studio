// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ModelViewerOptions } from '../../../packages/file-viewer/src/model/viewer-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { ifcParser } from '../../../packages/file-viewer/src/model/ifc'
import { useModelViewer } from '../../../packages/file-viewer/src/model/vue'
import { useModelViewer as useViewerCore } from '../../../packages/file-viewer/src/model/vue-core'

// The viewer's life in Vue components: only the latest load changes what
// is shown (packages/file-viewer/src/model/vue.ts). The renderer is mocked.

/** The options each viewer was created with. */
const created: ModelViewerOptions[] = []
const setView = vi.fn()
const resources = vi.fn()
/** The container of each viewer, and whether it was disposed. */
const viewers: { container: HTMLElement, disposed: boolean }[] = []

vi.mock('../../../packages/file-viewer/src/model/viewer-core', () => ({
  ModelViewer: class {
    setView = setView
    readonly #record: { container: HTMLElement, disposed: boolean }

    constructor (container: HTMLElement, options: ModelViewerOptions) {
      created.push(options)
      this.#record = { container, disposed: false }
      viewers.push(this.#record)
    }

    async load (bytes: Uint8Array, format: string, _progress: unknown, files?: ReadonlyMap<string, Blob>) {
      resources(files)
      return { format, triangles: bytes.length, missingImages: [], pickable: false }
    }

    setTheme () {}
    dispose () {
      this.#record.disposed = true
    }
  },
}))

/** A download the test finishes when it wants to. */
function pending (size: number) {
  let finish!: () => void
  const promise = new Promise<Uint8Array>(resolve => (finish = () => resolve(new Uint8Array(size))))
  return { download: () => promise, finish }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))
const theme = () => ({ background: '#000', model: '#888', highlight: '#00f' })

afterEach(() => vi.restoreAllMocks())

describe('useModelViewer', () => {
  it('forwards display options and scopes glTF resources to one load', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const options = { grid: true, navigation: 'cube', meshOpacity: 0.5, meshView: { scale: 0.03, distance: 5, fov: 75 } } as const
    const viewer = useModelViewer(ref({} as HTMLElement), theme, options)
    const files = new Map([['part.bin', new Blob()]])
    const download = async () => new Uint8Array(1)
    await viewer.load(download, 'gltf', files)
    expect(created.at(-1)).toMatchObject(options)
    expect(resources).toHaveBeenLastCalledWith(files)
    viewer.setView('front')
    expect(setView).toHaveBeenCalledWith('front')
    await viewer.load(download, 'gltf')
    expect(resources).toHaveBeenLastCalledWith(undefined)
  })

  it('drops a download that finishes after a later one', async () => {
    // Outside a component, Vue warns about the lifecycle hook.
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const viewer = useModelViewer(ref({} as HTMLElement), theme)
    const first = pending(1)
    const second = pending(2)

    const loads = [viewer.load(first.download, 'stl'), viewer.load(second.download, 'obj')]
    second.finish()
    await flush()
    expect(viewer.result.value?.triangles).toBe(2)

    first.finish()
    await Promise.all(loads)
    expect(viewer.status.value).toBe('ready')
    expect(viewer.result.value).toMatchObject({ format: 'obj', triangles: 2 })
  })

  it('reports only the latest download\'s failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const viewer = useModelViewer(ref({} as HTMLElement), theme)
    const second = pending(3)
    const loads = [viewer.load(() => new Promise((_, reject) => setTimeout(() => reject(new Error('gone')), 5)), 'stl'), viewer.load(second.download, 'stl')]
    second.finish()
    await Promise.all(loads)
    expect(viewer.problem.value).toBeNull()
    expect(viewer.result.value?.triangles).toBe(3)
  })
})

describe('the parsers of the viewer', () => {
  it('are all formats\' in /vue, and those the app registers in /vue/core', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    created.length = 0
    await useModelViewer(ref({} as HTMLElement), theme).load(async () => new Uint8Array(1), 'stl')
    await useViewerCore(ref({} as HTMLElement), theme, { parsers: [ifcParser] }).load(async () => new Uint8Array(1), 'stl')
    await useViewerCore(ref({} as HTMLElement), theme).load(async () => new Uint8Array(1), 'stl')
    expect(created.map(({ parsers }) => parsers?.map(parser => parser.format))).toEqual([['ifc', 'step'], ['ifc'], undefined])
  })
})

describe('a container that is rendered again', () => {
  it('gets a new viewer, and the old one gives its renderer back', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    viewers.length = 0
    const first = {} as HTMLElement
    const second = {} as HTMLElement
    const container = ref<HTMLElement | null>(first)
    const viewer = useModelViewer(container, theme)
    await viewer.load(async () => new Uint8Array(1), 'stl')
    // A loading state removes the container, and the page renders a new one.
    container.value = null
    await flush()
    expect(viewers).toEqual([{ container: first, disposed: true }])
    container.value = second
    await viewer.load(async () => new Uint8Array(2), 'stl')
    expect(viewers).toEqual([{ container: first, disposed: true }, { container: second, disposed: false }])
    expect(viewer.result.value?.triangles).toBe(2)
  })
})
