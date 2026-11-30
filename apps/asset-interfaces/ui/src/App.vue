<template>
  <v-app>
    <aimc-view v-if="contribution === 'aimc'" :client="client" />

    <aid-view v-else :client="client" />
  </v-app>
</template>

<script lang="ts" setup>
  import type { StudioClient } from '@basyx/studio-sdk'
  import AidView from './AidView.vue'
  import AimcView from './AimcView.vue'
  import { provideI18n } from './i18n'

  // One entry for every contribution: the view of an Asset Interfaces
  // Description (IDTA 02017) or of an Asset Interfaces Mapping Configuration
  // (IDTA 02027), chosen by the contribution Studio shows.

  const props = defineProps<{ client: StudioClient }>()
  provideI18n(props.client)

  const contribution = props.client.context.contribution.id
</script>
