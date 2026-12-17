<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- A shell's or submodel's actions as a menu's list: link sections such as
       the export formats, then the other actions, then the destructive ones. -->
  <v-list>
    <template v-for="(action, index) in regular" :key="action.id">
      <template v-if="action.items">
        <!-- A section ends with a divider, so only actions above it need one. -->
        <v-divider v-if="index > 0 && !regular[index - 1]!.items" />

        <v-list-subheader :title="action.title" />

        <v-list-item
          v-for="item in action.items"
          :key="item.href"
          :href="item.href"
          :prepend-icon="item.icon"
          :title="item.title"
        />

        <v-divider />
      </template>

      <v-list-item v-else :prepend-icon="action.icon" :title="action.title" @click="action.onClick?.()" />
    </template>

    <slot />

    <template v-if="danger.length > 0">
      <v-divider v-if="regular.length > 0 || divided" />

      <v-list-item
        v-for="action in danger"
        :key="action.id"
        base-color="error"
        :prepend-icon="action.icon"
        :title="action.title"
        @click="action.onClick?.()"
      />
    </template>
  </v-list>
</template>

<script lang="ts" setup>
  import type { HeaderAction } from '~/utils/resource-header'

  const props = defineProps<{
    actions: HeaderAction[]
    /** The default slot has items: a divider separates them from the destructive actions. */
    divided?: boolean
  }>()
  defineSlots<{ default?: () => unknown }>()

  const regular = computed(() => props.actions.filter(action => !action.danger))
  const danger = computed(() => props.actions.filter(action => action.danger))
</script>
