<template>
  <!-- An inline action of ResourceHeader: a button, or a button with a menu
       of links; the view's main action is the primary one. Compact, only its
       icon, with its title in the tooltip. -->
  <v-menu v-if="action.items">
    <template #activator="{ props: activator }">
      <v-btn-primary v-if="action.primary" v-tooltip="tooltip" v-bind="{ ...activator, ...button }" />

      <v-btn-secondary v-else v-tooltip="tooltip" v-bind="{ ...activator, ...button }" />
    </template>

    <v-card>
      <v-list>
        <v-list-item
          v-for="item in action.items"
          :key="item.href"
          :href="item.href"
          :prepend-icon="item.icon"
          :subtitle="item.subtitle"
          :title="item.title"
        />
      </v-list>
    </v-card>
  </v-menu>

  <v-btn-primary v-else-if="action.primary" v-tooltip="tooltip" v-bind="button" @click="action.onClick?.()" />

  <v-btn-secondary v-else v-tooltip="tooltip" v-bind="button" @click="action.onClick?.()" />
</template>

<script lang="ts" setup>
  import type { HeaderAction } from '~/utils/resource-header'

  const props = defineProps<{ action: HeaderAction, compact: boolean }>()

  const tooltip = computed(() => ({ text: props.action.title, disabled: !props.compact }))
  const button = computed(() => props.compact
    // As high as a button with text beside it.
    ? { 'icon': props.action.icon, 'aria-label': props.action.title, 'size': 'small' }
    : { prependIcon: props.action.icon, text: props.action.title, appendIcon: props.action.items ? 'mdi-chevron-down' : undefined })
</script>
