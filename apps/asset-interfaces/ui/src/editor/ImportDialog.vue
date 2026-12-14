<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog
    max-width="820"
    :model-value="true"
    :persistent="!entered"
    :scrim="false"
    scrollable
    @after-enter="entered = true"
    @update:model-value="emit('close')"
  >
    <v-card data-test="import-dialog">
      <v-card-header class="flex-shrink-0">
        <v-card-title>{{ t(`import.${kind}`) }}</v-card-title>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4 d-flex flex-column ga-3">
        <div class="text-body-medium text-medium-emphasis">{{ t(`import.${kind}Help`) }}</div>

        <!-- No form: app frames may not submit forms (sandbox without allow-forms). -->
        <v-file-input
          v-model="file"
          :accept="kind === 'td' ? '.json,.jsonld,application/json,application/td+json' : '.csv,.txt,text/csv,text/plain'"
          data-test="import-file"
          :label="t('import.file')"
          prepend-icon=""
          prepend-inner-icon="mdi-paperclip"
          @update:model-value="readFile"
        />

        <v-textarea
          v-model="input"
          data-test="import-text"
          :label="t('import.paste')"
          :placeholder="placeholder"
          rows="8"
        />

        <v-alert v-if="parseError" data-test="import-error" :text="parseError" type="error" />

        <v-alert v-if="result && result.errors.length > 0" data-test="import-line-errors" :title="t('import.lineErrors', { count: result.errors.length })" type="warning">
          <div v-for="error in result.errors" :key="error.line" class="text-body-medium">
            {{ t('import.line', { line: error.line }) }}: {{ t(`import.error.${error.code}`, error.params) }}
          </div>
        </v-alert>

        <template v-if="preview.length > 0">
          <div class="text-title-small">{{ t('import.preview', { count: preview.length }) }}</div>

          <v-table-sheet data-test="import-preview">
            <thead>
              <tr>
                <th v-if="kind === 'td'">{{ t('aid.protocol') }}</th>
                <th>{{ t('aid.name') }}</th>
                <th>{{ t('aid.type') }}</th>
                <th>{{ t('aid.unit') }}</th>
                <th>{{ t('aid.address') }}</th>
              </tr>
            </thead>

            <tbody>
              <tr v-for="(row, index) in preview" :key="index">
                <td v-if="kind === 'td'">{{ row.protocol }}</td>
                <td>{{ row.name }}</td>
                <td>{{ row.type ?? '' }}</td>
                <td>{{ row.unit ?? '' }}</td>
                <td class="text-break">{{ row.address ?? '' }}</td>
              </tr>
            </tbody>
          </v-table-sheet>
        </template>
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('editor.cancel')" @click="emit('close')" />
        <v-btn-primary data-test="import-apply" :disabled="!payload" :text="t('import.apply', { count: preview.length })" @click="payload && emit('apply', payload)" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { ImportedProperty, ImportResult } from '../model/imports'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed, ref } from 'vue'
  import { useI18n } from '../i18n'
  import { addressOf, readAid } from '../model/aid'
  import { bindingOf } from '../model/bindings'
  import { parseModbusCsv, parseTopics } from '../model/imports'
  import { importThingDescription } from '../model/td'
  import { newAidSubmodel } from '../model/templates'

  export type ImportKind = 'td' | 'csv' | 'topics'
  export type ImportPayload = { kind: 'td', td: JsonObject } | { kind: 'csv' | 'topics', properties: ImportedProperty[] }

  // Imports into an AID draft: a W3C WoT Thing Description as new
  // interfaces, a Modbus register list or MQTT topics as properties of the
  // selected interface. The file or pasted text is read in the frame; the
  // preview shows what will be added before anything changes.

  const props = defineProps<{ kind: ImportKind }>()
  const emit = defineEmits<{ apply: [payload: ImportPayload], close: [] }>()
  const { t } = useI18n()
  const entered = ref(false)

  const file = ref<File | File[] | null>(null)
  const input = ref('')

  const placeholder = computed(() => ({
    td: '{ "title": "Meter", "base": "https://meter.local/", "properties": { … } }',
    csv: 'name;address;type;unit\nvoltage_l1;3000;float;V',
    topics: 'plant/meter/power\nplant/meter/energy;energy_total;number;kWh',
  })[props.kind])

  // The last file chosen wins, even if an earlier one takes longer to read.
  let reading = 0

  async function readFile (value: File | File[] | null) {
    const chosen = Array.isArray(value) ? value[0] : value
    const current = ++reading
    if (chosen) {
      const text = await chosen.text()
      if (current === reading) {
        input.value = text
      }
    }
  }

  /** An object is taken as a Thing Description when it has what one is made of. */
  function isThing (value: unknown): value is JsonObject {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return false
    }
    const candidate = value as JsonObject
    return '@context' in candidate || typeof candidate.title === 'string'
      || (typeof candidate.properties === 'object' && candidate.properties !== null && !Array.isArray(candidate.properties))
  }

  /** The parsed Thing Description, or the reason it could not be read. */
  const thing = computed<{ td?: JsonObject, error?: string }>(() => {
    if (props.kind !== 'td' || input.value.trim() === '') {
      return {}
    }
    try {
      const value = JSON.parse(input.value) as unknown
      return isThing(value) ? { td: value } : { error: t('import.notAThing') }
    } catch (error) {
      return { error: t('import.invalidJson', { message: error instanceof Error ? error.message : String(error) }) }
    }
  })

  const result = computed<ImportResult | null>(() => {
    if (props.kind === 'td' || input.value.trim() === '') {
      return null
    }
    return props.kind === 'csv' ? parseModbusCsv(input.value) : parseTopics(input.value)
  })

  const parseError = computed(() => thing.value.error ?? null)

  const preview = computed(() => {
    if (props.kind === 'td') {
      if (!thing.value.td) {
        return []
      }
      // A trial import into an empty description shows what the real one will add.
      const trial = newAidSubmodel('urn:preview')
      importThingDescription(trial, thing.value.td)
      return readAid(trial).interfaces.flatMap(item => item.properties.map(property => ({
        protocol: item.binding ? bindingOf(item.binding).label : '—',
        name: property.title || property.idShort,
        type: property.type,
        unit: property.unit,
        address: addressOf(item.binding, item.base, property.form),
      })))
    }
    return (result.value?.properties ?? []).map(property => ({
      protocol: '',
      name: property.name,
      type: property.fields.type,
      unit: property.fields.unit,
      address: property.form.href,
    }))
  })

  const payload = computed<ImportPayload | null>(() => {
    if (props.kind === 'td') {
      return thing.value.td ? { kind: 'td', td: thing.value.td } : null
    }
    return result.value && result.value.properties.length > 0 ? { kind: props.kind, properties: result.value.properties } : null
  })
</script>
