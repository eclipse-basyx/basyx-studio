// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ChangedItem } from './editor/changes'
import type { AppContext, StudioClient, UnsavedChange } from '@basyx/studio-sdk'
import type { Ref } from 'vue'
import { unsavedChangesMax } from '@basyx/studio-sdk'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'
import { useI18n } from './i18n'

// Studio's context (target, mode, shell, sub-path) as a ref, and listeners
// that end with the component: editors are mounted again for every tab and
// submodel, so a listener left behind would keep the old one alive.

/** Studio's context, kept current while the component lives. */
export function useStudioContext (client: StudioClient): Ref<AppContext> {
  const context = ref(client.context) as Ref<AppContext>
  onStudioContext(client, value => (context.value = value))
  return context
}

/** Calls `listener` on every context change while the component lives. */
export function onStudioContext (client: StudioClient, listener: (context: AppContext) => void): void {
  onScopeDispose(client.onContext(listener))
}

/**
 * Calls `refresh` every `context.refreshSeconds` (Studio app API 0.1.20,
 * ADR 0061): while Studio's auto-refresh is on and the frame shows the
 * present. A read still running, a hidden page or a full-screen dialog
 * over the frame skips a turn.
 */
export function useAutoRefresh (context: Ref<AppContext>, refresh: () => Promise<void>): void {
  let timer: ReturnType<typeof setInterval> | undefined
  let running = false
  async function tick () {
    if (running || globalThis.document?.hidden || context.value.fullscreenOpen) {
      return
    }
    running = true
    try {
      await refresh()
    } finally {
      running = false
    }
  }
  watch(() => context.value.refreshSeconds, seconds => {
    clearInterval(timer)
    timer = seconds ? setInterval(() => void tick(), seconds * 1000) : undefined
  }, { immediate: true })
  onScopeDispose(() => clearInterval(timer))
}

/** Below this app width the bar's buttons show their icons only. */
const compactWidth = 1000

/**
 * The editors' layout: a bar on top (ListBar), the page, and side sheets
 * over the page with a scrim, as Vuetify's temporary drawer, so a click
 * beside one closes it and the page never makes room for it. On a narrow
 * app, e.g. next to Studio's shell list in a small window, the bar is
 * `compact`; a sheet is never wider than the app allows.
 */
export function useEditorLayout () {
  const { width } = useDisplay()
  const compact = computed(() => width.value < compactWidth)
  const sheetWidth = (preferred: number) => Math.min(preferred, width.value - 64)
  return { compact, sheetWidth }
}

/** Whether an item's texts contain the list's search, already in lower case. */
export function matchesQuery (query: string, ...texts: (string | undefined)[]): boolean {
  return query === '' || texts.some(text => text?.toLowerCase().includes(query))
}

/**
 * Reports the editor's unsaved changes to Studio and saves or discards them
 * when Studio asks (Studio app API 0.1.19). Where Studio shows Save and
 * Discard for the frame (`context.unsavedControl`, a shell's tab), the
 * editor shows none of its own. The full-screen dialog keeps its own buttons
 * and reports nothing: it asks before it closes. Studio lists the changed
 * `items`, or the submodel (`title`) where none of them changed.
 */
export function useUnsavedChanges (client: StudioClient, options: {
  active: () => boolean
  dirty: () => boolean
  items: () => ChangedItem[]
  title: () => string
  save: () => Promise<boolean>
  discard: () => void
}): void {
  if (!options.active()) {
    return
  }
  const { t } = useI18n()
  const changes = (): UnsavedChange[] => {
    if (!options.dirty()) {
      return []
    }
    const items = options.items().map(item => ({ title: item.title, detail: t(`changes.${item.state}`) }))
    return items.length > 0 ? items.slice(0, unsavedChangesMax) : [{ title: options.title() }]
  }
  onScopeDispose(client.ui.onUnsavedAction(async action => {
    if (action === 'save') {
      return options.save()
    }
    options.discard()
    return true
  }))
  let last = '[]'
  watch(changes, list => {
    const next = JSON.stringify(list)
    if (next !== last) {
      last = next
      // An older Studio rejects the call: its own leave dialog is not there either.
      client.ui.setUnsavedChanges(list).catch(() => undefined)
    }
  }, { immediate: true })
  onScopeDispose(() => {
    if (last !== '[]') {
      client.ui.setUnsavedChanges([]).catch(() => undefined)
    }
  })
}
