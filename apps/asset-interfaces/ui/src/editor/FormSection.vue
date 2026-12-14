<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- Sections are divided from the next one; the form's last has nothing below to divide from. -->
  <section :class="['py-4', last ? undefined : 'border-b']">
    <div class="d-flex align-center ga-2">
      <span class="text-label-large font-weight-semibold">{{ title }}</span>
      <v-chip v-if="badge !== undefined" :text="String(badge)" />
      <v-spacer />
      <slot name="actions" />
    </div>

    <p v-if="hint" class="text-body-small text-medium-emphasis mt-1">{{ hint }}</p>

    <!-- One rhythm for everything in a group: fields, rows and buttons are 12 px apart. -->
    <div class="d-flex flex-column ga-3 mt-3">
      <slot />
    </div>
  </section>
</template>

<script lang="ts" setup>
  // A titled group of fields, as Studio's forms have them: flat, divided by a
  // line, no nested cards.
  defineProps<{
    title: string
    hint?: string
    badge?: string | number
    /** The form's last section, without the divider below. */
    last?: boolean
  }>()
</script>
