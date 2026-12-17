// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import { TextureLoader } from 'three'
import { removeExternalImages } from './gltf.ts'

// App frames allow blob: images, but cannot fetch blob: or data: URLs.
// Read geometry in memory and use an image element instead of ImageBitmapLoader.
export async function useLocalResources (parser: GLTFParser, resources: ReadonlyMap<string, Blob>, missingImages: string[]): Promise<void> {
  parser.textureLoader = new TextureLoader(parser.options.manager)
  const loadBuffer = parser.loadBuffer.bind(parser)
  parser.loadBuffer = async index => {
    const uri = parser.json.buffers[index].uri
    if (typeof uri === 'string') {
      const file = resources.get(uri)
      if (file) {
        return file.arrayBuffer()
      }
      // A linked texture can accompany embedded base64 geometry.
      const comma = uri.indexOf(',')
      if (comma > 0 && uri.startsWith('data:') && uri.slice(0, comma).toLowerCase().endsWith(';base64')) {
        const binary = atob(decodeURIComponent(uri.slice(comma + 1)))
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.codePointAt(i)!
        }
        return bytes.buffer
      }
    }
    return loadBuffer(index)
  }
  // Data URLs also work in WebKit frames with an opaque origin.
  const urls = new Map<Blob, string | null>()
  for (const image of parser.json.images ?? []) {
    const file = resources.get(image.uri)
    if (!file) {
      continue
    }
    let url = urls.get(file)
    if (url === undefined) {
      url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.addEventListener('load', () => resolve(reader.result as string))
        reader.addEventListener('error', () => reject(reader.error))
        reader.readAsDataURL(file)
      }).catch(() => null)
      urls.set(file, url)
    }
    if (url === null) {
      missingImages.push(image.uri)
    } else {
      image.uri = url
    }
  }
  if (missingImages.length > 0) {
    // All readable host images are data URLs now. Drop only the remaining links.
    removeExternalImages(parser.json)
  }
}
