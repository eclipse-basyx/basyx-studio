<template>
  <!-- The header of a shell or submodel (package editing plan, H1 to H4,
       ADR 0060), in the page's header (<v-sheet-page-header>). Above: the
       avatar, the title with a copy button for the main identifier, a muted
       meta line and the actions. Below: the page's tabs, which always stay
       in place, so what is teleported into them stays too. Collapsing folds
       the upper part away and puts a small avatar, the title and the
       actions into the tabs' row. Only the height is animated: the row's
       parts fade in at their width, so the tabs fit once, not per frame. Its layout follows the
       width of the content area, not of the window, as the drawers beside
       it take their share. -->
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
              <slot :collapsed="false" :icon-size="phone ? 24 : 32" name="avatar" :size="phone ? 48 : 64" />
            </div>

            <div class="flex-1-1 overflow-hidden">
              <div class="d-flex align-center ga-1">
                <!-- On phones it wraps, as a truncated name says too little. -->
                <h1 class="text-title-large ma-0" :class="{ 'text-truncate': !phone }" :title="title">{{ title }}</h1>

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

            <ResourceHeaderActions :actions="actions" :identifiers="identifiers">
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
         More (PageViewTabs). The title keeps some width before the tabs
         fold, then gives way to the first tab, the open one and More, down
         to the thumbnail (titleRoom); only then do the thumbnail and title
         leave, the tabs drop their labels and the actions go into ⋮. -->
    <div ref="row" class="d-flex align-center">
      <v-fade-transition hide-on-leave>
        <!-- At least the thumbnail and its gap, never a part of it. 8 px from
             the edge, about as far as from the row's top and bottom (the
             header's inset is 16 px). -->
        <v-sheet
          v-if="collapsed && !tight"
          ref="titleSheet"
          class="flex-0-1 overflow-hidden ms-n2"
          color="transparent"
          :max-width="titleMax"
          min-width="48"
        >
          <v-sheet
            v-tooltip="{ text: title, openDelay: 500 }"
            class="d-flex align-center ga-3 me-4"
            color="transparent"
          >
            <slot :collapsed="true" :icon-size="20" name="avatar" :size="32" />

            <!-- Not a letter or two of it, only the thumbnail. -->
            <span v-if="titleMax >= titleTextRoom" class="text-truncate text-title-medium">{{ title }}</span>
          </v-sheet>
        </v-sheet>
      </v-fade-transition>

      <div ref="tabs" class="flex-1-1-0">
        <slot name="tabs" />
      </div>

      <!-- Not on phones, where the row keeps the thumbnail instead and the
           actions are one tap away, in the expanded header. -->
      <v-fade-transition hide-on-leave>
        <div v-if="collapsed && !phone" class="flex-shrink-0">
          <ResourceHeaderActions
            :actions="actions"
            class="ms-2"
            :identifiers="identifiers"
            :menu-only="tight"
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

      <!-- Set apart from ⋮, as it is no menu. -->
      <v-divider-tabs />

      <v-btn
        v-tooltip="toggleLabel"
        :aria-expanded="!collapsed"
        :aria-label="toggleLabel"
        class="flex-shrink-0"
        data-test="header-toggle"
        :icon="collapsed ? 'mdi-chevron-down' : 'mdi-chevron-up'"
        size="small"
        @click="emit('toggle')"
      />
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { ComponentPublicInstance } from 'vue'
  import type { HeaderAction, HeaderIdentifier, HeaderMeta } from '~/utils/resource-header'
  import { useDisplay } from 'vuetify'
  import { headerTabsKey, titleRoom } from '~/utils/resource-header'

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
    'avatar': (props: { collapsed: boolean, size: number, iconSize: number }) => unknown
    /** Before the actions, at every width, e.g. the shells that reference a submodel. */
    'actions-prepend'?: (props: { compact: boolean }) => unknown
    /** Beside the actions, before ⋮, from medium width up, e.g. the QR code's button. */
    'actions-append'?: () => unknown
    /** The page's tabs, with the open tab's own actions at their end. */
    'tabs': () => unknown
  }>()

  const { t } = useI18n()
  const copy = useClipboard()
  const { xs: phone, mobile: touch } = useDisplay()
  const touchDefaults = { VBtn: { density: 'default' }, VBtnPrimary: { density: 'default' }, VBtnSecondary: { density: 'default' } }

  const metaText = computed(() => props.meta.map(item => item.text).join(' · '))
  const toggleLabel = computed(() => props.collapsed ? t('shell.expandHeader') : t('shell.collapseHeader'))

  // Where the row overflows even with the title gone, the tabs show only
  // their icons and the actions move into ⋮, until the row is as wide as
  // it needed before.
  const row = useTemplateRef<HTMLElement>('row')
  const tabs = useTemplateRef<HTMLElement>('tabs')
  const titleSheet = useTemplateRef<ComponentPublicInstance>('titleSheet')
  const labelsNeed = ref(0)
  const tight = computed(() => labelsNeed.value > 0)
  const tabWidths = ref({ all: 0, essential: 0 })
  provide(headerTabsKey, { icons: tight, collapsed: computed(() => props.collapsed), widths: tabWidths })

  // The title and the tabs share what the actions leave.
  const shared = ref(Number.POSITIVE_INFINITY)
  const titleMax = computed(() => Math.floor(titleRoom(shared.value, tabWidths.value)))
  /** The thumbnail, the gaps and a word or two: less says nothing. */
  const titleTextRoom = 140
  function measureShared () {
    const title = titleSheet.value?.$el as HTMLElement | undefined
    if (title && tabs.value) {
      shared.value = title.offsetWidth + tabs.value.offsetWidth
    }
  }

  const overflow = () => row.value ? row.value.scrollWidth - row.value.clientWidth : 0
  let pending: ReturnType<typeof setTimeout> | undefined
  function checkRoom () {
    const element = row.value
    if (!element) {
      return
    }
    if (labelsNeed.value > 0 && element.clientWidth >= labelsNeed.value) {
      labelsNeed.value = 0
    } else if (labelsNeed.value === 0 && overflow() > 1 && !pending) {
      // Only an overflow that outlasts the drawers' and the header's transitions.
      pending = setTimeout(() => {
        pending = undefined
        if (row.value && overflow() > 1) {
          labelsNeed.value = row.value.scrollWidth
        }
      }, 400)
    }
  }

  // The row's width follows the window; the tabs' follows what they need.
  let observer: ResizeObserver | undefined
  onMounted(() => {
    observer = new ResizeObserver(() => {
      checkRoom()
      measureShared()
    })
    for (const element of [row.value, tabs.value]) {
      if (element) {
        observer.observe(element)
      }
    }
  })
  watch(titleSheet, (sheet, old) => {
    if (old?.$el) {
      observer?.unobserve(old.$el)
    }
    if (sheet?.$el) {
      observer?.observe(sheet.$el)
    }
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    clearTimeout(pending)
  })
</script>
