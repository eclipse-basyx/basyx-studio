<template>
  <!-- The list, the whole height of the page: what to add on top, the
       items, and at its foot the submodel and the toggle that folds it to
       a rail of icons. -->
  <v-navigation-drawer
    :expand-on-hover="narrow"
    :model-value="list.shown.value"
    permanent
    :rail="narrow || folds"
    rail-width="64"
    width="300"
    @update:rail="value => (hovered = !value)"
  >
    <div class="d-flex flex-column h-100">
      <div class="d-flex flex-column align-stretch ga-3 pa-3">
        <slot name="top" :rail="rail" />
      </div>

      <div class="flex-grow-1 overflow-y-auto overflow-x-hidden">
        <slot :rail="rail" />
      </div>

      <v-divider />

      <div :class="['d-flex align-center ga-1 pa-2', rail ? 'flex-column' : undefined]">
        <slot name="foot" :rail="rail" />

        <v-btn
          v-if="list.ownToggle.value && !narrow"
          v-tooltip="rail ? t('editor.showList') : t('editor.foldList')"
          :aria-label="rail ? t('editor.showList') : t('editor.foldList')"
          data-test="toggle-list"
          :icon="rail ? listClosedIcon : listOpenIcon"
          @click="list.toggle"
        />
      </div>
    </div>
  </v-navigation-drawer>
</template>

<script lang="ts" setup>
  import type { useListToggle } from '../context'
  import { computed, ref } from 'vue'
  import { useI18n } from '../i18n'
  import { listClosedIcon, listOpenIcon } from '../icons'

  // The editors' list (interfaces or mappings). It folds while a side sheet
  // is open below 1920 px (`folded`), so the page keeps its width. On a
  // narrow app (`narrow`) it is always a rail and expands over the page on
  // hover; its toggle is then left out.

  const props = defineProps<{ list: ReturnType<typeof useListToggle>, folded?: boolean, narrow?: boolean }>()
  const { t } = useI18n()

  /** Expanded over the page by the pointer, on a narrow app. */
  const hovered = ref(false)
  const folds = computed(() => props.list.folded.value || props.folded === true)
  /** What the slots draw: icons only, or the whole list. */
  const rail = computed(() => props.narrow ? !hovered.value : folds.value)
</script>
