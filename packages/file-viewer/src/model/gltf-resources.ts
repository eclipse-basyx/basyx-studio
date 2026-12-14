// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import { TextureLoader } from 'three'

// App frames allow blob: images, but cannot fetch blob: or data: URLs.
// Read geometry in memory and use an image element instead of ImageBitmapLoader.
export async function useLocalResources (parser: GLTFParser, resources: ReadonlyMap<string, Blob>): Promise<void> {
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
      if (uri.startsWith('data:') && uri.slice(0, uri.indexOf(',')).endsWith(';base64')) {
        const binary = atob(uri.slice(uri.indexOf(',') + 1))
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
  const urls = new Map<Blob, string>()
  for (const image of parser.json.images ?? []) {
    const file = resources.get(image.uri)
    if (!file) {
      continue
    }
    let url = urls.get(file)
    if (!url) {
      url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.addEventListener('load', () => resolve(reader.result as string))
        reader.addEventListener('error', () => reject(reader.error))
        reader.readAsDataURL(file)
      })
      urls.set(file, url)
    }
    image.uri = url
  }
}
