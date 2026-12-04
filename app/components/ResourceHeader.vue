<template>
  <!-- The header of a shell or submodel (package editing plan, H1 to H4,
       ADR 0060), in the page's header (<v-sheet-page-header>): avatar,
       title with a copy button for the main identifier, a muted meta line
       and the actions on one row, the page's tabs below. Collapsed, it is
       one line: a small avatar, the title, the tabs and the actions. The
       elements keep their place in the DOM and change only their order, so
       the tabs (and what is teleported into them) stay. Its layout follows
       the width of the content area, not of the window, as the drawers
       beside it take their share. -->
  <div class="d-flex align-center flex-grow-1 gc-4" :class="collapsed ? 'flex-nowrap' : 'flex-wrap'" data-test="resource-header">
    <div class="d-flex" :class="collapsed ? 'my-2' : 'my-3'">
      <slot :collapsed="collapsed" name="avatar" />
    </div>

    <div class="overflow-hidden" :class="collapsed ? 'flex-0-1' : 'flex-1-1'">
      <div class="d-flex align-center ga-1">
        <h1 class="text-truncate ma-0" :class="collapsed ? 'text-title-medium' : 'text-title-large'" :title="title">{{ title }}</h1>

        <!-- The main identifier in one click, as GitHub and Azure copy names and IDs. -->
        <v-btn
          v-if="identifiers[0]"
          v-tooltip="identifiers[0].value"
          :aria-label="t('common.copyLabel', { label: identifiers[0].label })"
          class="flex-shrink-0"
          data-test="header-copy-id"
          icon="mdi-content-copy"
          size="x-small"
          @click="copy(identifiers[0].value, identifiers[0].label)"
        />
      </div>

      <!-- One line, truncated, with all of it in the tooltip. -->
      <div v-if="!collapsed" v-tooltip="{ text: metaText, openDelay: 500 }" class="text-truncate text-body-small text-medium-emphasis">
        <span v-for="item in meta" :key="item.text" class="me-3" :class="item.class">
          <v-icon class="me-1" :icon="item.icon" size="14" />{{ item.text }}
        </span>
      </div>
    </div>

    <!-- The tabs: a line of their own below, or collapsed between the title and the actions. -->
    <div class="overflow-hidden" :class="collapsed ? 'flex-1-1 order-1' : 'w-100 order-last'">
      <slot name="tabs" />
    </div>

    <!-- Bordered buttons alike, with their labels only where the header is
         wide and not collapsed, so a narrower one keeps its room for the title. -->
    <div class="d-flex align-center flex-shrink-0 ga-2 order-2" :class="{ 'ms-auto': !collapsed }">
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
    /** The first is the main one, with a copy button beside the title. */
    identifiers: HeaderIdentifier[]
    actions: HeaderAction[]
    /** One line with the tabs, e.g. while the content is scrolled (useHeaderCollapse). */
    collapsed?: boolean
  }>()
  defineSlots<{
    'avatar': (props: { collapsed: boolean }) => unknown
    /** Before the actions, at every width, e.g. the shells that reference a submodel. */
    'actions-prepend'?: (props: { compact: boolean }) => unknown
    /** Beside the actions, before ⋮, from medium width up, e.g. the QR code's button. */
    'actions-append'?: () => unknown
    /** The page's tabs, with the open tab's own actions at their end. */
    'tabs': () => unknown
  }>()

  const { t } = useI18n()
  const copy = useClipboard()
  const { width } = useDisplay()
  const { mainRect } = useLayout()

  // The content area: the window without the app bar's rail and the
  // drawers that take room beside it (H2).
  const layout = computed(() => headerLayout(width.value - mainRect.value.left - mainRect.value.right))
  const split = computed(() => splitActions(props.actions, layout.value))
  // Below the wide layout, and collapsed, the buttons show only their icons.
  const compact = computed(() => layout.value !== 'wide' || props.collapsed)
  const menuShown = computed(() => split.value.menu.length > 0 || props.identifiers.length > 0)
  const metaText = computed(() => props.meta.map(item => item.text).join(' · '))
</script>
