<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The Web UI's ChartDownloadMenu with the files Studio can save: text,
       so CSV and SVG, not PNG (studio.ui.saveFile). -->
  <v-btn-group>
    <v-menu location="bottom end">
      <template #activator="{ props: menuProps }">
        <v-btn-group-icon
          v-tooltip="t('chart.download')"
          :aria-label="t('chart.download')"
          data-test="download"
          icon="mdi-download"
          v-bind="menuProps"
        />
      </template>

      <v-list>
        <v-list-item
          data-test="download-csv"
          prepend-icon="mdi-file-delimited-outline"
          :title="t('chart.csv')"
          @click="emit('save', { fileName: `${name}.csv`, text: csv(), contentType: 'text/csv' })"
        />

        <v-list-item
          data-test="download-svg"
          prepend-icon="mdi-svg"
          :title="t('chart.svg')"
          @click="emit('save', { fileName: `${name}.svg`, text: svg(), contentType: 'image/svg+xml' })"
        />
      </v-list>
    </v-menu>
  </v-btn-group>
</template>

<script lang="ts" setup>
  import type { Methods } from '@basyx/studio-sdk'
  import { useI18n } from '../i18n'

  defineProps<{
    /** The file name without extension. */
    name: string
    csv: () => string
    svg: () => string
  }>()

  const emit = defineEmits<{
    save: [file: Methods['studio.ui.saveFile']['params']]
  }>()

  const { t } = useI18n()
</script>
