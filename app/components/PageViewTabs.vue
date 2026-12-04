<template>
  <!-- A page's own views, inside its <v-tabs> (ADR 0060): the main ones as
       tabs, the others in a "More" tab's menu, as GitHub folds its tabs.
       While one of those is open, the tab names it. A single other view is
       a tab of its own. -->
  <v-tab
    v-for="view in [...views, ...(more.length > 1 ? [] : more)]"
    :key="view.value"
    :prepend-icon="view.icon"
    :text="view.title"
    :value="view.value"
  />

  <v-menu v-if="more.length > 1">
    <template #activator="{ props: menuProps }">
      <!-- Selecting it changes nothing (`more` is no view); its menu does. -->
      <v-tab
        v-bind="menuProps"
        append-icon="mdi-chevron-down"
        data-test="tab-more"
        :prepend-icon="open?.icon"
        :text="open?.title ?? t('shell.tabs.more')"
        :value="open?.value ?? 'more'"
      />
    </template>

    <v-list>
      <v-list-item
        v-for="view in more"
        :key="view.value"
        :active="view.value === current"
        :prepend-icon="view.icon"
        :title="view.title"
        @click="emit('select', view.value)"
      />
    </v-list>
  </v-menu>
</template>

<script lang="ts" setup>
  export interface PageView {
    value: string
    title: string
    icon: string
  }

  const props = defineProps<{
    views: PageView[]
    more: PageView[]
    /** The open view. */
    current: string
  }>()
  const emit = defineEmits<{ select: [value: string] }>()

  const { t } = useI18n()
  const open = computed(() => props.more.length > 1 ? props.more.find(view => view.value === props.current) : undefined)
</script>
