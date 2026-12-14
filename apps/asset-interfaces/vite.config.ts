// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { studioApp } from '@basyx/studio-app-kit/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// The UI in ui/ is built to dist/ui/ with relative URLs, as Studio serves
// it under /app/<installation>/ui/, and Vuetify gets Studio's Sass settings
// (studioApp(), ADR 0043). One entry serves every contribution; the app
// picks its view by the context's contribution ID. The Lua and editor
// workers are classic scripts: a frame without an origin of its own (no app
// origins configured) cannot start a module worker from a blob: URL.
export default defineConfig({
  plugins: [vue(), studioApp(), { name: 'classic-workers', config: () => ({ worker: { format: 'iife' } }) }],
  build: {
    chunkSizeWarningLimit: 8000,
  },
})
