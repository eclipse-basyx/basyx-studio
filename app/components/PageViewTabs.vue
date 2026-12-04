<template>
  <!-- A page's tab bar (ADR 0060): its main views, a "More" tab whose menu
       holds the other views, then, set apart by a divider, the apps' tabs
       and what `append` adds (the shell page's + button). Tabs that do not
       fit go into the More menu, the last ones first, as the rail folds its
       items; the open tab stays. While a view of the menu is open, the More
       tab names it. A single other view is a tab of its own. -->
  <div ref="bar" class="d-flex">
    <v-tabs center-active class="flex-grow-1" :model-value="model" @update:model-value="select">
      <v-tab
        v-for="view in shown.views"
        :key="view.value"
        :data-tab="view.value"
        :data-test="view.dataTest"
        :prepend-icon="view.icon"
        :value="view.value"
      >
        {{ view.title }}
        <v-badge v-if="view.unsaved" color="warning" dot inline />
      </v-tab>

      <v-menu v-if="menuShown">
        <template #activator="{ props: menuProps }">
          <!-- Selecting it changes nothing (`more` is no view); its menu does. -->
          <v-tab
            v-bind="menuProps"
            append-icon="mdi-chevron-down"
            data-tab-more
            data-test="tab-more"
            :prepend-icon="open?.icon"
            :text="open?.title ?? t('shell.tabs.more')"
            :value="open?.value ?? 'more'"
          />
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
                <v-badge color="warning" dot inline />
              </template>
            </v-list-item>
          </template>
        </v-list>
      </v-menu>

      <template v-if="shown.apps.length > 0 || $slots.append">
        <v-divider-tabs />

        <v-tab
          v-for="app in shown.apps"
          :key="app.value"
          :data-tab="app.value"
          :data-test="app.dataTest"
          :prepend-icon="app.icon"
          :value="app.value"
        >
          {{ app.title }}
          <v-badge v-if="app.unsaved" color="warning" dot inline />
        </v-tab>

        <slot name="append" />
      </template>
    </v-tabs>
  </div>
</template>

<script lang="ts" setup>
  import { fitTabs } from '~/utils/resource-header'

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
    /** Always in the More menu, unless it is a single one. */
    more: PageView[]
    apps?: PageView[]
  }>()
  defineSlots<{ append?: () => unknown }>()
  /** The open view. */
  const model = defineModel<string>({ required: true })

  const { t } = useI18n()

  function select (value: unknown) {
    if (typeof value === 'string' && value !== 'more') {
      model.value = value
    }
  }

  const apps = computed(() => props.apps ?? [])
  /** The views shown as tabs where there is room, in their order. */
  const tabViews = computed(() => [...props.views, ...(props.more.length === 1 ? props.more : [])])
  const menuViews = computed(() => props.more.length > 1 ? props.more : [])

  // The tabs' widths, read with all of them shown; the room, from the bar's own width.
  const bar = useTemplateRef<HTMLElement>('bar')
  const measuring = ref(true)
  const widths = shallowRef(new Map<string, number>())
  const moreWidth = ref(0)
  const overhead = ref(0)
  const room = ref(Number.POSITIVE_INFINITY)

  const fitting = computed(() => measuring.value
    ? null
    : fitTabs(
      [...tabViews.value, ...apps.value].map(view => view.value),
      widths.value,
      room.value - overhead.value,
      model.value,
      { width: moreWidth.value, always: menuViews.value.length > 0 },
    ))
  const shown = computed(() => ({
    views: tabViews.value.filter(view => !fitting.value || fitting.value.has(view.value)),
    apps: apps.value.filter(app => !fitting.value || fitting.value.has(app.value)),
  }))
  const folded = computed(() => [...tabViews.value, ...apps.value].filter(view => fitting.value && !fitting.value.has(view.value)))
  const menuGroups = computed(() => [menuViews.value, folded.value].filter(group => group.length > 0))
  // While measuring, the More tab shows too, for its width.
  const menuShown = computed(() => measuring.value || menuGroups.value.length > 0)
  const open = computed(() => menuViews.value.find(view => view.value === model.value))

  /** Shows every tab, reads their widths and fits them again, before the browser paints. */
  async function measure () {
    measuring.value = true
    await nextTick()
    const content = bar.value?.querySelector('.v-slide-group__content')
    if (content) {
      const next = new Map<string, number>()
      let more = 0
      let rest = 0
      for (const child of content.children) {
        const element = child as HTMLElement
        const style = getComputedStyle(element)
        const width = element.getBoundingClientRect().width + Number.parseFloat(style.marginLeft) + Number.parseFloat(style.marginRight)
        if (element.dataset.tab) {
          next.set(element.dataset.tab, width)
        } else if ('tabMore' in element.dataset) {
          more = width
        } else {
          rest += width
        }
      }
      widths.value = next
      moreWidth.value = more
      overhead.value = rest
    }
    measuring.value = false
  }

  // Titles, badges and the More tab's name change the widths.
  const signature = computed(() => JSON.stringify([props.views, props.more, apps.value, open.value?.value]))
  watch(signature, measure, { flush: 'post' })

  let observer: ResizeObserver | undefined
  onMounted(() => {
    const element = bar.value
    if (element) {
      observer = new ResizeObserver(() => (room.value = element.clientWidth))
      observer.observe(element)
    }
    void measure()
  })
  onBeforeUnmount(() => observer?.disconnect())
</script>
