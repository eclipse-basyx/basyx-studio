import type { AppContext, StudioClient, UnsavedChange } from '@basyx/studio-sdk'
import type { Ref } from 'vue'
import { computed, onScopeDispose, ref, watch } from 'vue'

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
