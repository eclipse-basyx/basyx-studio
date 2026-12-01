import type { AppContext, StudioClient } from '@basyx/studio-sdk'
import type { Ref } from 'vue'
import { computed, onScopeDispose, ref } from 'vue'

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
 * the list is open and the app shows no toggle. Elsewhere (the full-screen
 * dialog, the app on its own, an older Studio) the app shows its own toggle.
 */
export function useListToggle (context: Ref<AppContext>) {
  const ownOpen = ref(true)
  const ownToggle = computed(() => context.value.listOpen === undefined)
  const open = computed(() => context.value.listOpen ?? ownOpen.value)
  function toggle () {
    ownOpen.value = !ownOpen.value
  }
  return { open, ownToggle, toggle }
}
