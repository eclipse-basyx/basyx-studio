// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { studioApp } from '@basyx/studio-app-kit/vite'
import { describe, expect, it } from 'vitest'

// The worker format of the kit's Vite preset (ADR 0038, ADR 0043): classic
// scripts, which an app frame without an origin of its own can start, unless
// the app chooses another format. Vite lets the preset's settings override
// the app's, so the preset keeps the app's own.

type Preset = { config: (config: { worker?: { format?: 'es' | 'iife' } }) => { worker: { format: string } } }

function workerFormat (worker?: { format: 'es' | 'iife' }) {
  const [preset] = studioApp() as Preset[]
  return preset!.config({ worker }).worker.format
}

describe('studioApp()', () => {
  it('builds workers as classic scripts', () => {
    expect(workerFormat()).toBe('iife')
  })

  it('keeps the worker format an app sets', () => {
    expect(workerFormat({ format: 'es' })).toBe('es')
  })
})
