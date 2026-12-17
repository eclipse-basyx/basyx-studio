<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The header of a shell or submodel (package editing plan, H1 to H4,
       ADR 0060), in the page's header (<v-sheet-page-header>). Above: the
       avatar, the title with a copy button for the main identifier, a muted
       meta line and the actions. Below: the page's tabs, which always stay
       in place, so what is teleported into them stays too. Collapsing folds
       the upper part away and fades the actions into the tabs' row, as
       icons; the tabs do not move. Only the height is animated. Its layout
       follows the width of the content area, not of the window, as the
       drawers beside it take their share. -->
  <div class="d-flex flex-column flex-grow-1" data-test="resource-header">
    <v-expand-transition>
      <!-- On phones and tablets, touched rather than clicked, its buttons
           keep their full height instead of a toolbar's (vuetify.config.ts);
           not in the one-line row, which has no room for them. -->
      <v-defaults-provider v-if="!collapsed" :defaults="touch ? touchDefaults : undefined">
        <!-- The transition animates the height, not the padding, so the
             padding is inside: else the header snaps by it at the end. -->
        <div>
          <!-- As much space above and below the avatar as beside it. -->
          <div class="d-flex align-center gc-4 py-4">
            <div class="d-flex">
              <slot :icon-size="phone ? 24 : 32" name="avatar" :size="phone ? 48 : 64" />
            </div>

            <div class="flex-1-1 overflow-hidden">
              <div class="d-flex align-center ga-1">
                <!-- On phones it wraps, as a truncated name says too little. -->
                <h1 ref="heading" class="text-title-large ma-0" :class="{ 'text-truncate': !phone }" :title="title">{{ title }}</h1>

                <!-- The main identifier in one click, as GitHub and Azure copy names and IDs. -->
                <v-btn
                  v-if="identifiers[0]"
                  v-tooltip="`${t('common.copyLabel', { label: identifiers[0].label })} · ${identifiers[0].value}`"
                  :aria-label="t('common.copyLabel', { label: identifiers[0].label })"
                  class="flex-shrink-0"
                  data-test="header-copy-id"
                  icon="mdi-content-copy"
                  size="x-small"
                  @click="copy(identifiers[0].value, identifiers[0].label)"
                />
              </div>

              <!-- One line, truncated, with all of it in the tooltip; not on
                 phones, where it would show one or two words of it. -->
              <div v-if="!phone" v-tooltip="{ text: metaText, openDelay: 500 }" class="text-truncate text-body-small text-medium-emphasis">
                <span v-for="item in meta" :key="item.text" class="me-3" :class="item.class">
                  <v-icon class="me-1" :icon="item.icon" size="14" />{{ item.text }}
                </span>
              </div>
            </div>

            <!-- No labels on phones, where a one-word title does not wrap but is cut. -->
            <ResourceHeaderActions :actions="actions" :identifiers="identifiers" :labels="heroLabels && !phone">
              <template #prepend="{ compact }">
                <slot :compact="compact" name="actions-prepend" />
              </template>

              <template #append>
                <slot name="actions-append" />
              </template>
            </ResourceHeaderActions>
          </div>
        </div>
      </v-defaults-provider>
    </v-expand-transition>

    <!-- The row never scrolls: the tabs keep the room for the open tab and
         More (PageViewTabs). Collapsed, it holds only the tabs, which stay
         where they were, and the actions as icons; the name is a scroll or
         a click away, and stays the heading for screen readers. Where tabs
         fold into More or the row has no room, what the page puts beside
         the tabs shows compact and the actions go into ⋮; only then do the
         tabs drop their labels. -->
    <div ref="row" class="d-flex align-center">
      <h1 v-if="collapsed" class="d-sr-only">{{ title }}</h1>

      <div ref="tabs" class="flex-1-1-0">
        <slot :compact="touch || crowded" name="tabs" />
      </div>

      <!-- Not on phones, where the actions are one tap away, in the
           expanded header. -->
      <v-fade-transition hide-on-leave>
        <div v-if="collapsed && !phone" class="d-flex align-center flex-shrink-0">
          <!-- Set apart from what the row's tabs put at its end (an app's
               Save, the Overview's widgets): these are the resource's. -->
          <v-divider-tabs />

          <ResourceHeaderActions
            :actions="actions"
            :identifiers="identifiers"
            :menu-only="tight || crowded"
            slim
          >
            <template #prepend="{ compact }">
              <slot :compact="compact" name="actions-prepend" />
            </template>

            <template #append>
              <slot name="actions-append" />
            </template>
          </ResourceHeaderActions>
        </div>
      </v-fade-transition>

      <!-- Set apart from what the page puts after the tabs (an app's Save,
           the Overview's widgets), where no actions stand before it, and
           only then; collapsed, it belongs to the actions' group, behind
           their divider. -->
      <v-divider-tabs v-if="(!collapsed || phone) && trailing" />

      <v-btn
        v-tooltip="toggleLabel"
        :aria-expanded="!collapsed"
        :aria-label="toggleLabel"
        class="flex-shrink-0"
        :class="{ 'ms-2': collapsed && !phone }"
        data-test="header-toggle"
        :icon="collapsed ? 'mdi-chevron-down' : 'mdi-chevron-up'"
        size="small"
        @click="emit('toggle')"
      />
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { HeaderAction, HeaderIdentifier, HeaderMeta } from '~/utils/resource-header'
  import { useDisplay } from 'vuetify'
  import { headerTabsKey } from '~/utils/resource-header'

  const props = defineProps<{
    title: string
    meta: HeaderMeta[]
    /** The first is the main one, with a copy button beside the title. */
    identifiers: HeaderIdentifier[]
    actions: HeaderAction[]
    /** One line with the tabs (useHeaderCollapse). */
    collapsed?: boolean
  }>()
  const emit = defineEmits<{ toggle: [] }>()
  defineSlots<{
    'avatar': (props: { size: number, iconSize: number }) => unknown
    /** Before the actions, at every width, e.g. the shells that reference a submodel. */
    'actions-prepend'?: (props: { compact: boolean }) => unknown
    /** Beside the actions, before ⋮, from medium width up, e.g. the QR code's button. */
    'actions-append'?: () => unknown
    /**
     * The page's tabs, with the open tab's own actions at their end; those
     * are `compact` (icons) on touch screens and where the row is crowded.
     */
    'tabs': (props: { compact: boolean }) => unknown
  }>()

  const { t } = useI18n()
  const copy = useClipboard()
  const { xs: phone, mobile: touch } = useDisplay()
  const touchDefaults = { VBtn: { density: 'default' }, VBtnPrimary: { density: 'default' }, VBtnSecondary: { density: 'default' } }

  const metaText = computed(() => props.meta.map(item => item.text).join(' · '))
  const toggleLabel = computed(() => props.collapsed ? t('shell.expandHeader') : t('shell.collapseHeader'))

  // Where tabs fold into More or the row overflows, it first gets crowded
  // (compact controls, actions in ⋮), as views matter more than actions
  // that are also in the expanded header; then, if it still overflows,
  // tight (the tabs show only their icons). Each lasts until the row is as
  // wide as it needed. Each state keeps its own widths, as each row holds
  // other things.
  const row = useTemplateRef<HTMLElement>('row')
  const tabs = useTemplateRef<HTMLElement>('tabs')
  const needs = reactive({ expanded: { crowded: 0, labels: 0 }, collapsed: { crowded: 0, labels: 0 } })
  const need = computed(() => props.collapsed ? needs.collapsed : needs.expanded)
  const crowded = computed(() => need.value.crowded > 0)
  const tight = computed(() => need.value.labels > 0)
  const shortfall = ref(0)
  provide(headerTabsKey, { icons: tight, shortfall })

  const overflow = () => row.value ? row.value.scrollWidth - row.value.clientWidth : 0
  // Folded tabs only crowd the row; only an overflow makes it tight.
  const short = (current: { crowded: number }) => overflow() > 1 || (current.crowded === 0 && shortfall.value > 0)
  let pending: ReturnType<typeof setTimeout> | undefined
  function checkRoom () {
    const element = row.value
    const current = need.value
    if (!element) {
      return
    }
    if (current.labels > 0) {
      if (element.clientWidth >= current.labels) {
        current.labels = 0
      }
    } else if (current.crowded > 0 && element.clientWidth >= current.crowded) {
      current.crowded = 0
    } else if (short(current) && !pending) {
      // Only an overflow that outlasts the drawers' and the header's transitions.
      pending = setTimeout(() => {
        pending = undefined
        if (!row.value || need.value !== current || !short(current)) {
          return
        }
        if (current.crowded === 0) {
          current.crowded = row.value.scrollWidth + shortfall.value
          // Still too wide once crowded (or nothing to crowd): tight next.
          void nextTick(checkRoom)
        } else {
          current.labels = row.value.scrollWidth
        }
      }, 400)
    }
  }

  // The expanded header's actions keep their labels while the whole title
  // fits beside them, and drop them until the row is as wide as it needed.
  const heading = useTemplateRef<HTMLElement>('heading')
  const heroLabelsNeed = ref(0)
  const heroLabels = computed(() => heroLabelsNeed.value === 0)
  function checkHero () {
    const title = heading.value
    if (!title || !row.value) {
      return
    }
    if (heroLabelsNeed.value > 0) {
      if (row.value.clientWidth >= heroLabelsNeed.value) {
        heroLabelsNeed.value = 0
      }
    } else if (title.scrollWidth > title.clientWidth + 1) {
      heroLabelsNeed.value = row.value.clientWidth + title.scrollWidth - title.clientWidth
    }
  }
  watch(shortfall, checkRoom)
  watch(() => props.title, () => {
    heroLabelsNeed.value = 0
  })

  // Whether the page puts something after the tab bar (PageViewTabs), which
  // grows to the row's end otherwise; the bar narrows when it does.
  const trailing = ref(false)
  function checkTrailing () {
    const bar = tabs.value?.querySelector('[data-tab-bar]')
    trailing.value = Boolean(bar && tabs.value && bar.getBoundingClientRect().right < tabs.value.getBoundingClientRect().right - 1)
  }

  // The row's width follows the window; the tabs' follows what they need.
  let observer: ResizeObserver | undefined
  onMounted(() => {
    observer = new ResizeObserver(() => {
      checkRoom()
      checkHero()
      checkTrailing()
    })
    for (const element of [row.value, tabs.value, tabs.value?.querySelector('[data-tab-bar]')]) {
      if (element) {
        observer.observe(element)
      }
    }
  })
  // The title narrows when the actions gain a label or an action.
  watch(heading, (title, old) => {
    if (old) {
      observer?.unobserve(old)
    }
    if (title) {
      observer?.observe(title)
    }
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    clearTimeout(pending)
  })
</script>
