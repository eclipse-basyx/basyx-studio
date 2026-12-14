<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-table-details>
    <tbody>
      <tr v-for="row in rows" :key="row.key" :data-field="row.field?.path" data-test="detail-row">
        <td class="text-medium-emphasis text-no-wrap align-top py-2">
          <v-icon v-if="row.icon" class="me-2" :icon="row.icon" size="16" />
          {{ row.label }}
        </td>

        <td class="text-break align-top py-2 w-100">
          <div class="d-flex align-start ga-1">
            <div class="flex-grow-1">
              <div class="d-flex flex-wrap align-center ga-2">
                <!-- The frame cannot open links itself: Studio opens them in the browser, mail or phone app. -->
                <v-btn-link
                  v-if="row.url"
                  :append-icon="linkIcon(row.url)"
                  data-test="detail-link"
                  :text="row.value"
                  @click="open(row.url)"
                />

                <v-btn-link
                  v-else-if="row.file && !row.field"
                  append-icon="mdi-eye-outline"
                  data-test="detail-file"
                  :text="row.value"
                  @click="preview?.(row.file)"
                />

                <template v-else-if="row.chips">
                  <v-chip
                    v-for="chip in row.chips"
                    :key="chip.key"
                    data-test="detail-chip"
                    :prepend-icon="chip.icon"
                    :text="chip.text"
                  />
                </template>

                <div v-else-if="row.value">
                  <div v-for="(line, index) in row.value.split('\n')" :key="index">{{ line }}</div>
                </div>

                <span v-else class="text-medium-emphasis">—</span>

                <v-chip v-if="row.type" data-test="detail-type" size="x-small" :text="row.type" />
              </div>

              <div v-if="row.note" class="text-body-small text-medium-emphasis">{{ row.note }}</div>
            </div>

            <!-- An address opens in Google Maps, in a new browser tab. -->
            <v-btn
              v-if="row.map"
              :aria-label="t('contact.showOnMap')"
              data-test="show-on-map"
              icon
              size="small"
              @click="open(row.map)"
            >
              <v-icon icon="mdi-map-search-outline" size="16" />
              <v-tooltip activator="parent" location="bottom" :text="t('contact.showOnMap')" />
            </v-btn>

            <v-btn
              v-if="row.copy"
              :aria-label="t('contact.copy', { label: row.label })"
              data-test="detail-copy"
              icon
              size="small"
              @click="copy(row.copy)"
            >
              <v-icon icon="mdi-content-copy" size="16" />
              <v-tooltip activator="parent" location="bottom" :text="t('contact.copy', { label: row.label })" />
            </v-btn>

            <EditMenu v-if="canEdit && (row.field || row.fields)" :fields="row.field ? [{ field: row.field, label: row.label }] : row.fields!" :label="row.label" />
          </div>
        </td>
      </tr>
    </tbody>
  </v-table-details>
</template>

<script lang="ts" setup>
  import type { DetailRow } from './presentation'
  import { useRowActions } from '@basyx/studio-app-kit/editing'
  import EditMenu from './EditMenu.vue'
  import { useI18n } from './i18n'

  // Label and value rows, as the Documents app's definition list: links open
  // through Studio, addresses in Google Maps, values copy to the
  // clipboard. Where the target allows it, a value has a pencil that
  // changes it, and a value made of several elements one for them.
  defineProps<{ rows: DetailRow[] }>()

  const { t } = useI18n()
  const { canEdit, open, copy, preview } = useRowActions()

  function linkIcon (url: string): string {
    if (url.startsWith('mailto:')) {
      return 'mdi-email-outline'
    }
    return url.startsWith('tel:') ? 'mdi-phone-outline' : 'mdi-open-in-new'
  }
</script>
