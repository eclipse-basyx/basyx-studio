// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Monaco for the app's Lua code, set up as Studio's code views
// (app/utils/monaco.ts), loaded on first use only. The editor worker starts
// from a blob: URL (`?worker&inline`), the only kind an app frame may start
// when its manifest declares `sandbox.workers` (ADR 0038). Lua needs no
// language worker: its tokenizer runs on the page.
import editorWorker from 'monaco-editor/editor/editor.worker?worker&inline'
import 'monaco-editor/languages/definitions/lua/register'

interface MonacoGlobal {
  MonacoEnvironment?: { getWorker: (moduleId: string, label: string) => Worker }
}

const global = globalThis as typeof globalThis & MonacoGlobal
global.MonacoEnvironment ??= {
  getWorker: () => new editorWorker(),
}

export * as monaco from 'monaco-editor/editor'
