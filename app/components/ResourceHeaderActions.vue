<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- A header's actions (ResourceHeader): bordered buttons alike, with their
       labels where the header has room for them, then ⋮ with the rest and
       the identifiers. -->
  <div class="d-flex align-center flex-shrink-0 ga-2">
    <slot :compact="compact" name="prepend" />

    <ResourceHeaderAction
      v-for="action in split.inline"
      :key="action.id"
      :action="action"
      :compact="compact"
    />

    <slot v-if="layout !== 'narrow'" name="append" />

    <v-menu v-if="menuShown" v-model="menuOpen">
      <template #activator="{ props: activator }">
        <v-btn-secondary
          v-tooltip="{ text: t('shell.more'), disabled: menuOpen }"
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
</template>

<script lang="ts" setup>
  import type { HeaderAction, HeaderIdentifier } from '~/utils/resource-header'
  import { useDisplay, useLayout } from 'vuetify'
  import { headerBreakpoints, headerLayout, splitActions } from '~/utils/resource-header'

  // `labels` stays unset where it is not given, not false as Vue makes a missing boolean.
  const props = withDefaults(defineProps<{
    actions: HeaderAction[]
    identifiers: HeaderIdentifier[]
    /** In the collapsed header's row: icons only, unless the content area is very wide. */
    slim?: boolean
    /** All in ⋮, as in the narrow layout, where the collapsed header has no room left. */
    menuOnly?: boolean
    /** Labels or icons as the header measured its room; else by the content area's width. */
    labels?: boolean
  }>(), { labels: undefined })
  defineSlots<{
    /** Before the actions, at every width. */
    prepend?: (props: { compact: boolean }) => unknown
    /** Before ⋮, from medium width up. */
    append?: () => unknown
  }>()

  const { t } = useI18n()
  const copy = useClipboard()
  const menuOpen = ref(false)
  const { width } = useDisplay()
  const { mainRect } = useLayout()

  // The content area: the window without the app bar's rail and the
  // drawers that take room beside it (H2).
  const contentWidth = computed(() => width.value - mainRect.value.left - mainRect.value.right)
  const layout = computed(() => props.menuOnly ? 'narrow' : headerLayout(contentWidth.value))
  const split = computed(() => splitActions(props.actions, layout.value))
  const compact = computed(() => props.labels === undefined
    ? layout.value !== 'wide' || (props.slim && contentWidth.value < headerBreakpoints.slimLabels)
    : !props.labels)
  const menuShown = computed(() => split.value.menu.length > 0 || props.identifiers.length > 0)
</script>
