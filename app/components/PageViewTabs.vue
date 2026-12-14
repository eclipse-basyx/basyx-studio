<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- A page's tab bar (ADR 0060): its views, then, set apart by a
       divider, the apps' tabs and what `append` adds (the shell page's
       Add app tab). Tabs that do not fit go into a "More" tab's menu, as
       the rail folds its items: the secondary views (`more`) first, then
       the apps, then the main views from the last; the open tab stays.
       The bar keeps the room for the first tab, the open one and More, so it never
       scrolls; where the
       header has not even that, the tabs show only their icons, without
       the tabs' minimum width. Its width is that room, so the row around
       it does not count the tabs shown as its minimum; the page lets it
       grow from there (flex-1-1-0). On
       phones all views and apps are in that menu, which names the open
       one, as icons alone do not say where one is, and Add app tab. -->
  <v-sheet
    ref="bar"
    class="d-flex"
    color="transparent"
    data-tab-bar
    :min-width="minimum"
    :width="minimum"
  >
    <!-- Not `force`d: folding unmounts tabs, and a forced group would then
         select its first tab, while the open one is always shown anyway.
         No scroll arrows: the bar never scrolls, and arrows shown for a
         moment while the row settles would keep the room of the tabs. -->
    <v-tabs
      center-active
      class="flex-grow-1"
      mandatory
      :model-value="model"
      show-arrows="never"
      @update:model-value="select"
    >
      <v-tab
        v-for="view in shown.views"
        :key="view.value"
        v-tooltip="{ text: view.title, disabled: !icons }"
        :aria-label="icons ? view.title : undefined"
        :data-tab="view.value"
        :data-test="view.dataTest"
        :min-width="icons ? 0 : undefined"
        :prepend-icon="view.icon"
        :value="view.value"
      >
        <template v-if="!icons">{{ view.title }}</template>
        <v-badge-unsaved v-if="view.unsaved" />
      </v-tab>

      <v-menu v-if="menuShown" ref="menu" v-model="menuOpen">
        <template #activator="{ props: menuProps }">
          <!-- Selecting it changes nothing (`more` is no view); its menu does. -->
          <v-tab
            v-bind="menuProps"
            append-icon="mdi-chevron-down"
            :aria-label="moreIcon ? moreTitle : undefined"
            data-tab-more
            data-test="tab-more"
            :min-width="moreIcon ? 0 : undefined"
            :prepend-icon="open?.icon ?? (moreIcon ? 'mdi-dots-horizontal' : undefined)"
            :value="open?.value ?? 'more'"
          >
            <template v-if="!moreIcon">{{ moreTitle }}</template>
            <!-- An app in its menu has unsaved changes; on phones, also the open one. -->
            <v-badge-unsaved v-if="moreUnsaved" />
          </v-tab>
        </template>

        <v-list>
          <template v-for="(group, index) in menuGroups" :key="index">
            <v-divider v-if="index > 0" />

            <v-list-item
              v-for="view in group"
              :key="view.value"
              :active="view.value === model"
              :data-test="view.dataTest"
              :prepend-icon="view.icon"
              :title="view.title"
              @click="select(view.value)"
            >
              <template v-if="view.unsaved" #append>
                <v-badge-unsaved />
              </template>
            </v-list-item>
          </template>

          <template v-if="phone && addTitle">
            <v-divider />

            <v-list-item data-test="tab-add" prepend-icon="mdi-plus" :title="addTitle" @click="emit('add')" />
          </template>
        </v-list>
      </v-menu>

      <template v-if="shown.apps.length > 0 || $slots.append">
        <v-divider-tabs v-if="!phone" />

        <v-tab
          v-for="app in shown.apps"
          :key="app.value"
          v-tooltip="{ text: app.title, disabled: !icons }"
          :aria-label="icons ? app.title : undefined"
          :data-tab="app.value"
          :data-test="app.dataTest"
          :min-width="icons ? 0 : undefined"
          :prepend-icon="app.icon"
          :value="app.value"
        >
          <template v-if="!icons">{{ app.title }}</template>
          <v-badge-unsaved v-if="app.unsaved" />
        </v-tab>

        <slot :labelled="labelled" name="append" :phone="phone" />
      </template>
    </v-tabs>
  </v-sheet>
</template>

<script lang="ts" setup>
  import type { ComponentPublicInstance } from 'vue'
  import { useDisplay } from 'vuetify'
  import { fitTabs, headerTabsKey } from '~/utils/resource-header'

  export interface PageView {
    value: string
    title: string
    icon: string
    dataTest?: string
    /** The app has unsaved changes (ADR 0060). */
    unsaved?: boolean
  }

  const props = defineProps<{
    views: PageView[]
    /** Secondary views, after `views`: the first to go into More. */
    more: PageView[]
    apps?: PageView[]
    /** On phones, an item of the menu that emits `add` (the shell page's Add app tab). */
    addTitle?: string
  }>()
  const emit = defineEmits<{ add: [] }>()
  defineSlots<{
    /**
     * After the apps' tabs: `labelled` where the expanded header has room for
     * a label, `phone` where the bar is one tab (then the menu has `addTitle`).
     */
    append?: (props: { labelled: boolean, phone: boolean }) => unknown
  }>()
  /** The open view. */
  const model = defineModel<string>({ required: true })

  const { t } = useI18n()
  /** From the header (ResourceHeader), if the tabs are in one. */
  const header = inject(headerTabsKey, undefined)
  const icons = computed(() => header?.icons.value ?? false)
  const { xs: phone } = useDisplay()
  /** The More tab shows only its icon; on phones, where it is the only tab, never. */
  const moreIcon = computed(() => icons.value && !phone.value)
  const menuOpen = ref(false)
  const menu = useTemplateRef<{ activatorEl?: HTMLElement, updateLocation?: () => void }>('menu')
  useMenuFollow(() => menu.value, menuOpen)

  function select (value: unknown) {
    if (typeof value === 'string' && value !== 'more') {
      model.value = value
    }
  }

  const apps = computed(() => props.apps ?? [])
  const tabViews = computed(() => [...props.views, ...props.more])

  // The tabs' widths, read with all of them shown; the room, from the bar's own width.
  const bar = useTemplateRef<ComponentPublicInstance>('bar')
  const measuring = ref(true)
  const widths = shallowRef(new Map<string, number>())
  const moreWidth = ref(0)
  /** What is not a tab (the divider, `append`), with `append` labelled and not. */
  const overheads = ref({ labelled: 0, plain: 0 })
  const room = ref(Number.POSITIVE_INFINITY)
  /** Set while measuring, which reads both. */
  const measuringLabel = ref<boolean>()
  // A label only where every tab still fits with it: it never costs a tab.
  const labelled = computed(() => measuringLabel.value ?? (!icons.value && !phone.value
    && [...tabViews.value, ...apps.value].reduce((sum, view) => sum + (widths.value.get(view.value) ?? 0), 0) + overheads.value.labelled <= room.value))
  const overhead = computed(() => labelled.value ? overheads.value.labelled : overheads.value.plain)

  const fitting = computed(() => measuring.value
    ? null
    : (phone.value
      ? new Set<string>()
      : fitTabs(
        // By what stays longest: the main views, the apps, the secondary views.
        [...props.views, ...apps.value, ...props.more].map(view => view.value),
        widths.value,
        room.value - overhead.value,
        model.value,
        { width: moreWidth.value, always: false },
      )))
  const shown = computed(() => ({
    views: tabViews.value.filter(view => !fitting.value || fitting.value.has(view.value)),
    apps: apps.value.filter(app => !fitting.value || fitting.value.has(app.value)),
  }))
  const isFolded = (view: PageView) => Boolean(fitting.value && !fitting.value.has(view.value))
  const menuGroups = computed(() => (phone.value ? [tabViews.value, apps.value] : [tabViews.value.filter(view => isFolded(view)), apps.value.filter(view => isFolded(view))])
    .filter(group => group.length > 0))
  // While measuring, the More tab shows too, for its width.
  const menuShown = computed(() => measuring.value || menuGroups.value.length > 0)
  // Its menu follows it while the header moves (useMenuFollow), and closes only with it.
  watch(menuShown, shown => {
    if (!shown) {
      menuOpen.value = false
    }
  })
  // Measured with the dot where any view could show it.
  const moreUnsaved = computed(() => (measuring.value || phone.value ? [...tabViews.value, ...apps.value] : menuGroups.value.flat())
    .some(view => view.unsaved))
  // Elsewhere the open tab is always shown itself.
  const open = computed(() => phone.value ? [...tabViews.value, ...apps.value].find(view => view.value === model.value) : undefined)
  const moreTitle = computed(() => open.value?.title ?? t('shell.tabs.more'))
  /**
   * The first tab, the open one and, where there are others, More: what the
   * bar never folds, so the way back to the tree stays one click. The row
   * around it makes room first (ResourceHeader).
   */
  const minimum = computed(() => {
    if (phone.value) {
      return Math.ceil(moreWidth.value + overhead.value)
    }
    const kept = new Set([tabViews.value[0]?.value, model.value])
    const others = [...tabViews.value, ...apps.value].some(view => !kept.has(view.value))
    const keptWidth = [...kept].reduce((sum, value) => sum + (value ? widths.value.get(value) ?? 0 : 0), 0)
    return Math.ceil(keptWidth + (others ? moreWidth.value : 0) + overhead.value)
  })
  // How much more room the bar needs for none to fold, so the header makes
  // room by putting its actions into ⋮ first (ResourceHeader).
  const shortfall = computed(() => {
    const all = [...tabViews.value, ...apps.value]
    if (measuring.value || phone.value || !all.some(view => isFolded(view))) {
      return 0
    }
    const width = all.reduce((sum, view) => sum + (widths.value.get(view.value) ?? 0), 0)
    return Math.max(0, Math.ceil(width + overheads.value.plain - room.value))
  })
  watchEffect(() => {
    if (header) {
      header.shortfall.value = shortfall.value
    }
  })
  /** Reads the shown tabs' widths, More's and the rest's. */
  function read () {
    const content = (bar.value?.$el as HTMLElement | undefined)?.querySelector('.v-slide-group__content')
    const tabs = new Map<string, number>()
    let more = 0
    let rest = 0
    for (const child of content?.children ?? []) {
      const element = child as HTMLElement
      const style = getComputedStyle(element)
      const width = element.getBoundingClientRect().width + Number.parseFloat(style.marginLeft) + Number.parseFloat(style.marginRight)
      if (element.dataset.tab) {
        tabs.set(element.dataset.tab, width)
      } else if ('tabMore' in element.dataset) {
        more = width
      } else {
        rest += width
      }
    }
    return { tabs, more, rest }
  }

  /** Shows every tab, reads their widths, with `append` labelled and not, and fits them again, before the browser paints. */
  async function measure () {
    measuring.value = true
    measuringLabel.value = true
    await nextTick()
    const labelledPass = read()
    measuringLabel.value = false
    await nextTick()
    widths.value = labelledPass.tabs
    moreWidth.value = labelledPass.more
    overheads.value = { labelled: labelledPass.rest, plain: read().rest }
    measuringLabel.value = undefined
    measuring.value = false
  }

  // Titles, badges and the More tab's name change the widths.
  const signature = computed(() => JSON.stringify([props.views, props.more, apps.value, open.value?.value, icons.value, phone.value]))
  watch(signature, measure, { flush: 'post' })

  let observer: ResizeObserver | undefined
  onMounted(() => {
    const element = bar.value?.$el as HTMLElement | undefined
    if (element) {
      observer = new ResizeObserver(() => (room.value = element.clientWidth))
      observer.observe(element)
    }
    void measure()
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    if (header) {
      header.shortfall.value = 0
    }
  })
</script>
