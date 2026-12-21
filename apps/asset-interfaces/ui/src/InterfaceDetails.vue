<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column ga-4">
    <v-table-details data-test="interface-details">
      <tbody>
        <tr v-for="row in rows" :key="row.label">
          <td class="text-medium-emphasis text-no-wrap align-top py-2">{{ row.label }}</td>

          <td class="text-break align-top py-2 w-100">
            <div v-if="row.chips" class="d-flex flex-wrap ga-1">
              <v-chip v-for="chip in row.chips" :key="chip" :text="chip" />
            </div>

            <template v-else>{{ row.value }}</template>
          </td>
        </tr>
      </tbody>
    </v-table-details>

    <div>
      <div class="text-title-small mb-2">{{ t('aid.properties') }}</div>

      <div v-if="properties.length === 0" class="text-body-medium text-medium-emphasis">{{ t('aid.noProperties') }}</div>

      <!-- Five columns where the frame is wide; one where it is narrow, with
           type, unit, address and terms below the name. -->
      <v-table-sheet v-else data-test="properties">
        <thead v-if="smAndUp">
          <tr>
            <th>{{ t('aid.name') }}</th>
            <th>{{ t('aid.type') }}</th>
            <th>{{ t('aid.unit') }}</th>
            <th>{{ t('aid.address') }}</th>
            <th>{{ t('aid.details') }}</th>
          </tr>
        </thead>

        <tbody>
          <tr
            v-for="row in properties"
            :key="row.property.path"
            :class="row.property.path === shown ? 'bg-surface-light' : undefined"
            :data-path="row.property.path"
            data-test="property"
          >
            <td class="py-2" :class="`ps-${4 + 4 * Math.min(row.depth, 3)}`">
              <div class="d-flex align-center ga-1">
                <v-icon v-if="row.depth > 0" icon="mdi-subdirectory-arrow-right" size="small" />
                <span>{{ row.property.title || row.property.idShort }}</span>

                <v-icon
                  v-if="row.property.observable"
                  v-tooltip="t('aid.observable')"
                  aria-hidden="false"
                  :aria-label="t('aid.observable')"
                  icon="mdi-eye-outline"
                  role="img"
                  size="small"
                />
              </div>

              <div v-if="row.property.title" class="text-body-small text-medium-emphasis">{{ row.property.key ?? row.property.idShort }}</div>

              <template v-if="!smAndUp">
                <div class="text-body-small">{{ [row.property.type, row.property.unit].filter(Boolean).join(' · ') }}</div>
                <div class="text-body-small text-medium-emphasis text-break">{{ address(row.property) }}</div>

                <div v-if="termChips(row.property).length > 0" class="d-flex flex-wrap ga-1 pt-1">
                  <v-chip v-for="term in termChips(row.property)" :key="term" :text="term" />
                </div>
              </template>
            </td>

            <template v-if="smAndUp">
              <td>{{ row.property.type ?? '' }}</td>
              <td>{{ row.property.unit ?? '' }}</td>
              <td class="text-break">{{ address(row.property) }}</td>

              <td>
                <div class="d-flex flex-wrap ga-1 py-1">
                  <v-chip v-for="term in termChips(row.property)" :key="term" :text="term" />
                </div>
              </td>
            </template>
          </tr>
        </tbody>
      </v-table-sheet>
    </div>

    <div v-if="item.actionCount > 0 || item.eventCount > 0" class="text-body-medium text-medium-emphasis">
      {{ [item.actionCount > 0 ? t('aid.actions', { count: item.actionCount }) : '', item.eventCount > 0 ? t('aid.events', { count: item.eventCount }) : ''].filter(Boolean).join(' · ') }}
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { AidInterface, AidProperty, TermValue } from './model/aid'
  import { computed } from 'vue'
  import { useDisplay } from 'vuetify'
  import { useI18n } from './i18n'
  import { addressOf } from './model/aid'
  import { bindingOf } from './model/bindings'
  import { canDisplayAddress, canTerms } from './model/can'

  // An interface's endpoint, security and binding terms, and its properties
  // with type, unit, address in the asset and the terms of their forms.

  /** `shown`: the property a chosen finding is about, marked. */
  const props = defineProps<{ item: AidInterface, shown?: string }>()
  const { t } = useI18n()
  const { smAndUp } = useDisplay()

  function address (property: AidProperty) {
    const item = props.item
    return item.binding === 'can' ? canDisplayAddress(item, property) : addressOf(item.binding, item.base, property.form) ?? ''
  }

  /** `mqv_qos` → `qos`: the binding's prefix is shown once, as the protocol. */
  function termLabel (term: TermValue): string {
    const prefix = props.item.binding ? bindingOf(props.item.binding).prefix : ''
    return prefix && term.idShort.startsWith(prefix) ? term.idShort.slice(prefix.length) : term.idShort
  }

  /** Terms with a value, as `name: value`; the HTTP method is part of the address. */
  function termChips (property: AidProperty): string[] {
    const terms = props.item.binding === 'can' ? canTerms(props.item, property) : property.form?.terms
    return (terms ?? [])
      .filter(term => term.value !== undefined && term.value !== '' && term.idShort !== 'htv_methodName')
      .map(term => `${termLabel(term)}: ${term.value}`)
  }

  const rows = computed(() => {
    const item = props.item
    const schemes = new Map(item.securitySchemes.map(scheme => [scheme.name, scheme.scheme]))
    const list: Array<{ label: string, value?: string, chips?: string[] }> = [
      { label: t('aid.interface'), value: item.idShort },
      { label: t('aid.protocol'), value: item.binding ? bindingOf(item.binding).label : t('aid.unknownBinding') },
      { label: t('aid.base'), value: item.base ?? '—' },
      { label: t('aid.contentType'), value: item.contentType ?? '—' },
    ]
    if (item.protocolVersion) {
      list.push({ label: t('aid.protocolVersion'), value: item.protocolVersion })
    }
    list.push({
      label: t('aid.security'),
      chips: item.security.length > 0
        ? item.security.map(name => name ? `${name} (${schemes.get(name) ?? t('aid.undefinedScheme')})` : t('aid.invalidSecurity'))
        : [t('aid.noSecurity')],
    })
    for (const term of item.endpointTerms.filter(entry => entry.value !== undefined)) {
      list.push({ label: termLabel(term), value: term.value })
    }
    if (item.support) {
      list.push({ label: t('aid.support'), value: item.support })
    }
    return list
  })

  const properties = computed(() => {
    const flat: Array<{ property: AidProperty, depth: number }> = []
    const walk = (list: AidProperty[], depth: number) => {
      for (const property of list) {
        flat.push({ property, depth })
        walk(property.properties, depth + 1)
      }
    }
    walk(props.item.properties, 0)
    return flat
  })
</script>
