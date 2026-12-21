<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-card data-test="properties">
    <div class="d-flex align-center flex-wrap ga-2 pa-3">
      <span class="text-title-small ps-1">{{ t('aid.properties') }}</span>
      <v-chip :text="String(count)" />

      <v-spacer />

      <v-text-field-search v-model="search" data-test="property-search" :label="t('editor.searchProperties')" max-width="260" />

      <template v-if="canEdit">
        <v-menu v-if="item.binding === 'modbus' || item.binding === 'mqtt'">
          <template #activator="{ props: menuProps }">
            <v-btn
              append-icon="mdi-chevron-down"
              data-test="import-properties"
              prepend-icon="mdi-file-import-outline"
              :text="t('editor.import')"
              v-bind="menuProps"
            />
          </template>

          <v-list>
            <v-list-item
              v-if="item.binding === 'modbus'"
              data-test="import-csv"
              prepend-icon="mdi-file-delimited-outline"
              :subtitle="t('import.csvSubtitle')"
              :title="t('import.csv')"
              @click="emit('import', 'csv')"
            />

            <v-list-item
              v-if="item.binding === 'mqtt'"
              data-test="import-topics"
              prepend-icon="mdi-format-list-bulleted"
              :subtitle="t('import.topicsSubtitle')"
              :title="t('import.topics')"
              @click="emit('import', 'topics')"
            />
          </v-list>
        </v-menu>

        <!-- OPC UA nodes or MQTT topics through DataLink (ADR 0062), where one is bound. -->
        <v-btn
          v-if="browse"
          data-test="browse-datalink"
          prepend-icon="mdi-file-tree-outline"
          :text="t('datalink.browse')"
          @click="emit('browse')"
        />

        <v-btn-primary data-test="add-property" prepend-icon="mdi-plus" :text="t('editor.addProperty')" @click="emit('add', item.path)" />
      </template>
    </div>

    <v-divider />

    <v-empty-state
      v-if="item.properties.length === 0"
      data-test="no-properties"
      icon="mdi-format-list-bulleted-type"
      size="48"
      :text="canEdit ? t('editor.noPropertiesEdit') : t('editor.noPropertiesText')"
      :title="t('aid.noProperties')"
    />

    <div v-else-if="rows.length === 0" class="pa-6 text-body-medium text-medium-emphasis text-center">{{ t('editor.noMatch', { search }) }}</div>

    <v-table v-else hover>
      <thead>
        <tr>
          <th>{{ t('aid.name') }}</th>
          <th>{{ t('aid.type') }}</th>
          <th>{{ t('aid.unit') }}</th>
          <th>{{ t(`editor.href.${item.binding ?? 'other'}`) }}</th>
          <th v-if="canEdit" />
        </tr>
      </thead>

      <tbody>
        <tr
          v-for="row in rows"
          :key="row.property.path"
          :aria-selected="row.property.path === selected"
          class="cursor-pointer"
          :class="row.property.path === selected ? 'bg-surface-light' : undefined"
          data-test="property-row"
          tabindex="0"
          @click="emit('select', row.property.path)"
          @keydown.enter.self.prevent="emit('select', row.property.path)"
          @keydown.space.self.prevent="emit('select', row.property.path)"
        >
          <td class="py-2" :class="`ps-${4 + 6 * Math.min(row.depth, 2)}`">
            <div class="d-flex align-center ga-3">
              <v-avatar :color="row.property.path === selected ? 'primary' : undefined" rounded="lg" size="32" variant="tonal">
                <v-icon :icon="typeIcon(row.property.type)" size="18" />
              </v-avatar>

              <div>
                <div class="text-body-medium font-weight-medium" :class="row.property.path === selected ? 'text-primary' : undefined">
                  {{ row.property.title || row.property.idShort }}
                </div>

                <div class="text-body-small text-medium-emphasis text-mono">{{ row.property.key ?? row.property.idShort }}</div>
              </div>

              <v-chip
                v-if="states.has(row.property.path)"
                color="warning"
                data-test="property-state"
                :text="t(`changes.${states.get(row.property.path)}`)"
              />

              <v-icon
                v-if="row.problem"
                v-tooltip="row.problem"
                aria-hidden="false"
                :aria-label="row.problem"
                color="error"
                icon="mdi-alert-circle-outline"
                role="img"
                size="small"
              />

              <v-icon
                v-if="row.property.observable"
                v-tooltip="t('aid.observable')"
                aria-hidden="false"
                :aria-label="t('aid.observable')"
                class="text-medium-emphasis"
                icon="mdi-eye-outline"
                role="img"
                size="small"
              />
            </div>
          </td>

          <td class="text-body-medium">{{ row.property.type ?? '—' }}</td>
          <td class="text-body-medium">{{ row.property.unit ?? '' }}</td>
          <td class="text-body-medium text-mono text-break">{{ address(row.property) }}</td>

          <td v-if="canEdit" class="text-end">
            <v-menu>
              <template #activator="{ props: menuProps }">
                <v-btn
                  :aria-label="t('editor.actions')"
                  data-test="property-menu"
                  icon="mdi-dots-vertical"
                  size="small"
                  v-bind="menuProps"
                  @click.stop
                />
              </template>

              <v-list>
                <v-list-item v-if="row.property.type === 'object' && (item.binding !== 'can' || row.depth === 0)" prepend-icon="mdi-plus-box-outline" :title="t('editor.addNested')" @click="emit('add', row.property.path)" />
                <v-list-item :disabled="row.first" prepend-icon="mdi-arrow-up" :title="t('editor.moveUp')" @click="emit('change', submodel => moveProperty(submodel, row.property.path, -1))" />
                <v-list-item :disabled="row.last" prepend-icon="mdi-arrow-down" :title="t('editor.moveDown')" @click="emit('change', submodel => moveProperty(submodel, row.property.path, 1))" />
                <v-list-item data-test="duplicate-property" prepend-icon="mdi-content-copy" :title="t('editor.duplicate')" @click="emit('change', submodel => duplicateProperty(submodel, row.property.path))" />
                <v-divider />

                <v-list-item
                  base-color="error"
                  data-test="remove-property"
                  prepend-icon="mdi-delete-outline"
                  :title="t('editor.removeProperty')"
                  @click="emit('change', submodel => removeElement(submodel, row.property.path))"
                />
              </v-list>
            </v-menu>
          </td>
        </tr>
      </tbody>
    </v-table>
  </v-card>
</template>

<script lang="ts" setup>
  import type { AidInterface, AidProperty } from '../model/aid'
  import type { Finding } from '../model/validate'
  import type { ChangeState } from './changes'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed, ref } from 'vue'
  import { useI18n } from '../i18n'
  import { addressOf, flatProperties } from '../model/aid'
  import { duplicateProperty, moveProperty, removeElement } from '../model/aid-edit'
  import { canParent, canTerms } from '../model/can'
  import { typeIcon } from './presentation'

  // An interface's properties as a tree: name with its type's icon, type,
  // unit and address in the asset, a marker where a finding concerns the
  // property. A click selects the property for the details drawer; in edit
  // mode each row's menu adds nested properties to objects, reorders,
  // duplicates and removes (Studio's structure actions sit in row menus).

  const props = defineProps<{ item: AidInterface, canEdit: boolean, selected: string | null, findings: Finding[], states: Map<string, ChangeState>, browse?: boolean }>()
  const emit = defineEmits<{
    change: [apply: (submodel: JsonObject) => void]
    select: [path: string]
    add: [parentPath: string]
    import: [kind: 'csv' | 'topics']
    browse: []
  }>()
  const { t } = useI18n()

  const search = ref('')
  const count = computed(() => flatProperties(props.item.properties).length)

  function address (property: AidProperty): string {
    if (props.item.binding === 'can') {
      const form = canParent(props.item, property)?.form
      return form ? addressOf('can', undefined, { ...form, terms: canTerms(props.item, property) ?? [] }) ?? '' : ''
    }
    if (!property.form) {
      return ''
    }
    // The HTTP method is a term of its own; the column shows where the value is.
    return props.item.binding === 'http' ? (property.form.href ?? '') : (addressOf(props.item.binding, props.item.base, property.form) ?? '')
  }

  const rows = computed(() => {
    const query = search.value.trim().toLowerCase()
    const matches = (property: AidProperty): boolean => !query
      || [property.idShort, property.title, property.key, property.form?.href, address(property), property.unit].some(value => value?.toLowerCase().includes(query))
      || property.properties.some(child => matches(child))
    const flat: Array<{ property: AidProperty, depth: number, first: boolean, last: boolean, problem: string | undefined }> = []
    const walk = (list: AidProperty[], depth: number) => {
      for (const [index, property] of list.entries()) {
        if (!matches(property)) {
          continue
        }
        const finding = props.findings.find(entry => entry.severity === 'error' && (entry.path === property.path || entry.path.startsWith(`${property.path}.forms`)))
        flat.push({ property, depth, first: index === 0, last: index === list.length - 1, problem: finding ? t(`finding.${finding.code}`, finding.params) : undefined })
        walk(property.properties, depth + 1)
      }
    }
    walk(props.item.properties, 0)
    return flat
  })
</script>
