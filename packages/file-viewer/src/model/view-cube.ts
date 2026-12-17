// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ViewDirection } from './viewer-core.ts'
import * as THREE from 'three'

// BoxGeometry material order: +X, -X, +Y, -Y, +Z, -Z.
const faces: ViewDirection[] = ['right', 'left', 'top', 'bottom', 'front', 'back']
const size = 112

/** A clickable orientation cube in the lower right of the same canvas. */
export class ViewCube {
  readonly #projection = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 5)
  readonly #cube = new THREE.Mesh(new THREE.BoxGeometry(), [
    0xF0_64_64, 0xA6_34_34, 0x72_C9_74, 0x36_85_43, 0x68_A5_F7, 0x32_59_AF,
  ].map(color => new THREE.MeshBasicMaterial({ color })))

  readonly #viewport = new THREE.Vector4()

  constructor (private readonly camera: THREE.Camera, private readonly canvas: HTMLCanvasElement, private readonly select: (direction: ViewDirection) => void) {
    this.#projection.position.z = 3
  }

  render (renderer: THREE.WebGLRenderer): void {
    this.#cube.quaternion.copy(this.camera.quaternion).invert()
    renderer.getViewport(this.#viewport)
    renderer.setViewport(this.canvas.clientWidth - size, 0, size, size)
    renderer.clearDepth()
    renderer.render(this.#cube, this.#projection)
    renderer.setViewport(this.#viewport)
  }

  handleClick (event: PointerEvent): boolean {
    const rect = this.canvas.getBoundingClientRect()
    const pointer = new THREE.Vector2(1 - 2 * (rect.right - event.clientX) / size, 2 * (rect.bottom - event.clientY) / size - 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(pointer, this.#projection)
    const face = ray.intersectObject(this.#cube)[0]?.face
    if (!face) {
      return false
    }
    this.select(faces[face.materialIndex]!)
    return true
  }

  dispose (): void {
    this.#cube.geometry.dispose()
    for (const material of this.#cube.material) {
      material.dispose()
    }
  }
}
