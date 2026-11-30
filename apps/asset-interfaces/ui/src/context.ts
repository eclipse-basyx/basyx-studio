import type { AppContext, StudioClient } from '@basyx/studio-sdk'
import type { Ref } from 'vue'
import { onScopeDispose, ref } from 'vue'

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
