<template>
  <!-- The header of a shell or submodel (package editing plan, H1 to H4,
       ADR 0060): avatar, title and a muted meta line with the actions on one
       row, in the page's header (<v-sheet-page-header>) above the page's
       tabs. The identifiers are in ⋮, each copied by a click. Its layout
       follows the width of the content area, not of the window, as the
       drawers beside it take their share. -->
  <div class="d-flex align-center ga-4 flex-grow-1 py-3">
    <slot name="avatar" />

    <div class="flex-grow-1 overflow-hidden">
      <h1 class="text-title-large text-truncate ma-0" :title="title">{{ title }}</h1>

      <!-- One line, truncated, with all of it in the tooltip. -->
      <div v-tooltip="{ text: metaText, openDelay: 500 }" class="text-truncate text-body-small text-medium-emphasis">
        <span v-for="item in meta" :key="item.text" class="me-3" :class="item.class">
          <v-icon class="me-1" :icon="item.icon" size="14" />{{ item.text }}
        </span>
      </div>
    </div>

    <!-- Bordered buttons, the main action in the primary colour, with their
         labels only where the header is wide, so a narrower one keeps its
         room for the title. -->
    <div class="d-flex align-center flex-shrink-0 ga-2">
      <slot :compact="compact" name="actions-prepend" />

      <ResourceHeaderAction
        v-for="action in split.inline"
        :key="action.id"
        :action="action"
        :compact="compact"
      />

      <slot v-if="layout !== 'narrow'" name="actions-append" />

      <v-menu v-if="menuShown">
        <template #activator="{ props: activator }">
          <v-btn-secondary
            v-tooltip="t('shell.more')"
            v-bind="activator"
            :aria-label="t('shell.more')"
            icon="mdi-dots-vertical"
            size="small"
          />
        </template>

        <v-card max-width="280">
          <ResourceActionList :actions="split.menu" :divided="layout === 'narrow'">
            <v-divider v-if="split.menu.length > 0 && identifiers.length > 0" />

            <v-list-item
              v-for="row in identifiers"
              :key="row.label"
              :prepend-icon="row.icon"
              :subtitle="row.value"
              :title="t('common.copyLabel', { label: row.label })"
              @click="copy(row.value, row.label)"
            />
          </ResourceActionList>
        </v-card>
      </v-menu>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { HeaderAction, HeaderIdentifier, HeaderMeta } from '~/utils/resource-header'
  import { useDisplay, useLayout } from 'vuetify'
  import { headerLayout, splitActions } from '~/utils/resource-header'

  const props = defineProps<{
    title: string
    meta: HeaderMeta[]
    identifiers: HeaderIdentifier[]
    actions: HeaderAction[]
  }>()
  defineSlots<{
    'avatar': () => unknown
    /** Before the actions, at every width, e.g. the shells that reference a submodel. */
    'actions-prepend'?: (props: { compact: boolean }) => unknown
    /** Beside the actions, before ⋮, from medium width up, e.g. the QR code's button. */
    'actions-append'?: () => unknown
  }>()

  const { t } = useI18n()
  const copy = useClipboard()
  const { width } = useDisplay()
  const { mainRect } = useLayout()

  // The content area: the window without the app bar's rail and the
  // drawers that take room beside it (H2).
  const layout = computed(() => headerLayout(width.value - mainRect.value.left - mainRect.value.right))
  const split = computed(() => splitActions(props.actions, layout.value))
  // Below the wide layout, the buttons show only their icons.
  const compact = computed(() => layout.value !== 'wide')
  const menuShown = computed(() => split.value.menu.length > 0 || props.identifiers.length > 0)
  const metaText = computed(() => props.meta.map(item => item.text).join(' · '))
</script>
