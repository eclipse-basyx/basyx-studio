<template>
  <v-app>
    <editor-page v-if="contribution === 'editor'" :client="client" />

    <!-- The editor of an AID view's submodel: the view opens its own
         full-screen dialog without Studio's header (AidView.vue). Studio's
         full-screen button opens the view itself, with Studio's header. -->
    <interfaces-editor
      v-else-if="contribution === 'aid' && fullscreen && client.context.viewState === 'editor'"
      :client="client"
      dialog
      :submodel-id="client.context.submodel!.id"
      @close="client.ui.closeFullscreen()"
    />

    <aimc-view v-else-if="contribution === 'aimc'" :client="client" />

    <aid-view v-else :client="client" />
  </v-app>
</template>

<script lang="ts" setup>
  import type { StudioClient } from '@basyx/studio-sdk'
  import AidView from './AidView.vue'
  import AimcView from './AimcView.vue'
  import EditorPage from './editor/EditorPage.vue'
  import InterfacesEditor from './editor/InterfacesEditor.vue'
  import { provideI18n } from './i18n'

  // One entry for every contribution: the views of an Asset Interfaces
  // Description (IDTA 02017) and of an Asset Interfaces Mapping
  // Configuration (IDTA 02027), the AID view's full-screen editor, and the
  // page for a shell, chosen by the contribution Studio shows.

  const props = defineProps<{ client: StudioClient }>()
  provideI18n(props.client)

  const contribution = props.client.context.contribution.id
  const fullscreen = props.client.context.fullscreen
</script>
