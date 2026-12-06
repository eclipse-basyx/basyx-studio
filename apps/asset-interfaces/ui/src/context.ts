import type { AppContext, StudioClient, UnsavedChange } from '@basyx/studio-sdk'
import type { Ref } from 'vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'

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
 * Below this app width a side sheet lies over the page instead of narrowing
 * it to under 500 px, and the list is a menu in a bar on top.
 */
export const sheetOverWidth = 1000

/**
 * How an editor's list and side sheet share the app's width. On a wide app
 * the sheet pushes the page, and below 1920 px the list folds to its rail
 * meanwhile. On a narrow one, e.g. next to Studio's shell list in a small
 * window, the sheet lies over the page instead, without a scrim, so the page
 * stays usable (a graph's wires, the table's rows); it is never wider than
 * the app. The list is then a menu in a bar on top (`over`).
 */
export function useSideSheet (open: () => boolean) {
  const { width, xlAndUp } = useDisplay()
  const over = computed(() => width.value < sheetOverWidth)
  const foldsList = computed(() => open() && !over.value && !xlAndUp.value)
  const sheetWidth = (preferred: number) => Math.min(preferred, width.value - 64)
  return { over, foldsList, sheetWidth }
}

/** Whether an item's texts contain the list's search, already in lower case. */
export function matchesQuery (query: string, ...texts: (string | undefined)[]): boolean {
  return query === '' || texts.some(text => text?.toLowerCase().includes(query))
}

/**
 * The list beside the page (manifest `list`, Studio app API 0.1.17). Where
 * Studio shows the list's toggle in its bar, `context.listOpen` says whether
 * the list is shown at all. Elsewhere (a shell's tab, the full-screen
 * dialog, the app on its own) the app has its own toggle, which folds the
 * list to a rail of icons rather than hiding it.
 */
export function useListToggle (context: Ref<AppContext>) {
  const ownOpen = ref(true)
  const ownToggle = computed(() => context.value.listOpen === undefined)
  const shown = computed(() => context.value.listOpen ?? true)
  const folded = computed(() => ownToggle.value && !ownOpen.value)
  function toggle () {
    ownOpen.value = !ownOpen.value
  }
  return { shown, folded, ownToggle, toggle }
}

/**
 * Reports the editor's unsaved changes to Studio and saves or discards them
 * when Studio asks (Studio app API 0.1.19). Where Studio shows Save and
 * Discard for the frame (`context.unsavedControl`, a shell's tab), the
 * editor shows none of its own. The full-screen dialog keeps its own buttons
 * and reports nothing: it asks before it closes.
 */
export function useUnsavedChanges (client: StudioClient, options: {
  active: () => boolean
  changes: () => UnsavedChange[]
  save: () => Promise<boolean>
  discard: () => void
}): void {
  if (!options.active()) {
    return
  }
  onScopeDispose(client.ui.onUnsavedAction(async action => {
    if (action === 'save') {
      return options.save()
    }
    options.discard()
    return true
  }))
  let last = '[]'
  watch(options.changes, changes => {
    const next = JSON.stringify(changes)
    if (next !== last) {
      last = next
      // An older Studio rejects the call: its own leave dialog is not there either.
      client.ui.setUnsavedChanges(changes).catch(() => undefined)
    }
  }, { immediate: true })
  onScopeDispose(() => {
    if (last !== '[]') {
      client.ui.setUnsavedChanges([]).catch(() => undefined)
    }
  })
}
