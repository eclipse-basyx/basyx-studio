<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- Labels and values in two columns, the labels as wide as `labelWidth`. -->
  <dl class="d-flex flex-column my-0" :class="gap">
    <div v-for="row in rows" :key="row.label" class="d-flex" :class="columnGap">
      <v-sheet class="flex-0-0 text-medium-emphasis" color="transparent" tag="dt" :width="labelWidth">{{ row.label }}</v-sheet>
      <dd class="flex-1-1 text-break" :class="{ 'text-mono text-body-small': row.mono }">{{ row.value }}</dd>
    </div>
  </dl>
</template>

<script lang="ts" setup>
  withDefaults(defineProps<{
    rows: Array<{ label: string, value: string, mono?: boolean }>
    labelWidth: number
    /** The gaps between rows and between label and value, utility classes. */
    gap?: string
    columnGap?: string
  }>(), { gap: 'gr-2-5', columnGap: 'gc-4' })
</script>
