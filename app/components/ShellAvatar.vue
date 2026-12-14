<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-avatar :color="shell.assetKind === 'Type' ? 'warning' : 'primary'" :size="size" variant="tonal">
    <v-img
      v-if="showImage"
      :alt="shell.idShort ?? ''"
      cover
      :eager="shown.has(src)"
      :referrerpolicy="shell.thumbnailUrl ? 'no-referrer' : undefined"
      :src="src"
      :transition="shown.has(src) ? false : undefined"
      @error="failed = true"
      @load="shown.add(src)"
    />

    <v-icon v-else :icon="shell.assetKind === 'Type' ? 'mdi-shape-outline' : '$aas'" :size="iconSize" />
  </v-avatar>
</template>

<script lang="ts" setup>
  import type { ShellSummary } from '#shared/contract'
  import { shownThumbnails as shown } from '~/utils/shown-thumbnails'

  const props = defineProps<{
    shell: Pick<ShellSummary, 'key' | 'idShort' | 'assetKind' | 'thumbnail'> & { thumbnailUrl?: string | null }
    targetId: string
    size: string | number
    /** Whether the target serves thumbnails (`files` capability). */
    thumbnails: boolean
    iconSize?: string | number
  }>()

  const studioUrl = useStudioUrl()

  // An external thumbnail loads from its own address, as BaSyx Go answers it
  // with a redirect that Studio does not follow (no referrer is sent).
  // The image is requested only for shells that name a thumbnail, and only
  // after mounting while the page hydrates: an image that loads or fails
  // then would report it before Vuetify listens, and the avatar would stay
  // empty. Mounted later, as in the header, it is requested at once.
  const mounted = ref(import.meta.client && !useNuxtApp().isHydrating)
  const failed = ref(false)
  onMounted(() => (mounted.value = true))
  watch(() => props.shell.key, () => (failed.value = false))
  const src = computed(() => props.shell.thumbnailUrl ?? studioUrl.api(`/targets/${props.targetId}/shells/${props.shell.key}/thumbnail`))
  const showImage = computed(() => mounted.value && (props.thumbnails || Boolean(props.shell.thumbnailUrl)) && props.shell.thumbnail && !failed.value)
</script>
