<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column ga-4" data-test="interface-pane">
    <div class="d-flex align-center ga-4">
      <v-avatar color="primary" rounded="lg" size="40" variant="tonal">
        <v-icon :icon="item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline'" size="22" />
      </v-avatar>

      <div class="flex-grow-1 overflow-hidden">
        <!-- The title opens the list of all interfaces. -->
        <v-btn
          ref="title"
          append-icon="mdi-chevron-down"
          class="text-title-large px-2"
          data-test="list-menu"
          max-width="100%"
          min-width="0"
        >
          <span class="text-truncate" data-test="interface-title">{{ item.title || item.idShort }}</span>
        </v-btn>

        <!-- In line with the title's text, inside its button. -->
        <div class="d-flex align-center ga-2 mt-1 ps-2">
          <v-chip color="primary" :text="item.binding ? bindingOf(item.binding).label : t('aid.unknownBinding')" />
          <span class="text-body-medium text-medium-emphasis text-mono text-truncate">{{ item.base || t('editor.noEndpoint') }}</span>
        </div>
      </div>

      <findings-button :findings="findings" @show="path => emit('show', path)" />

      <v-btn data-test="export-td" prepend-icon="mdi-file-export-outline" :text="t('editor.exportTd')" @click="emit('export', item.path)" />

      <v-menu v-if="canEdit">
        <template #activator="{ props: menuProps }">
          <v-btn :aria-label="t('editor.actions')" data-test="interface-menu" icon="mdi-dots-vertical" v-bind="menuProps" />
        </template>

        <v-list>
          <v-list-item
            base-color="error"
            data-test="remove-interface"
            prepend-icon="mdi-delete-outline"
            :title="t('editor.removeInterface')"
            @click="confirmRemove = true"
          />
        </v-list>
      </v-menu>
    </div>

    <!-- Set once for the interface and true for every property below:
         where it is reached and how a client signs in. Edit opens them in
         the side sheet. -->
    <div class="d-flex flex-wrap ga-3">
      <v-card class="flex-1-1" data-test="connection-summary" min-width="280">
        <v-card-item prepend-icon="mdi-link-variant" :title="t('editor.connection')">
          <template #append>
            <v-btn data-test="edit-connection" :prepend-icon="canEdit ? 'mdi-pencil-outline' : 'mdi-eye-outline'" :text="canEdit ? t('editor.edit') : t('editor.show')" @click="emit('section', 'connection')" />
          </template>
        </v-card-item>

        <v-card-text class="pt-0">
          <dl class="ma-0 d-flex flex-column ga-1 text-body-medium">
            <div v-for="row in connectionRows" :key="row.label" class="d-flex ga-3">
              <dt class="text-medium-emphasis flex-0-0 w-33 text-truncate">{{ row.label }}</dt>
              <dd :class="['ma-0 text-truncate', row.mono ? 'text-mono' : undefined]">{{ row.value }}</dd>
            </div>
          </dl>
        </v-card-text>
      </v-card>

      <v-card class="flex-1-1" data-test="security-summary" min-width="280">
        <v-card-item prepend-icon="mdi-lock-outline" :title="t('aid.security')">
          <template #append>
            <v-btn data-test="edit-security" :prepend-icon="canEdit ? 'mdi-pencil-outline' : 'mdi-eye-outline'" :text="canEdit ? t('editor.edit') : t('editor.show')" @click="emit('section', 'security')" />
          </template>
        </v-card-item>

        <v-card-text class="pt-0">
          <dl class="ma-0 d-flex flex-column ga-1 text-body-medium">
            <div class="d-flex ga-3">
              <dt class="text-medium-emphasis flex-0-0 w-33 text-truncate">{{ t('editor.endpointSecurity') }}</dt>
              <dd class="ma-0 text-truncate">{{ required || t('editor.noScheme') }}</dd>
            </div>

            <div class="d-flex ga-3">
              <dt class="text-medium-emphasis flex-0-0 w-33 text-truncate">{{ t('editor.definedSchemes') }}</dt>
              <dd class="ma-0 text-truncate text-mono">{{ item.securitySchemes.map(scheme => scheme.name).join(', ') || '—' }}</dd>
            </div>
          </dl>

          <p class="text-body-small text-medium-emphasis mt-2">{{ t('editor.setOnce') }}</p>
        </v-card-text>
      </v-card>
    </div>

    <property-table
      :browse="browse"
      :can-edit="canEdit"
      :findings="findings"
      :item="item"
      :selected="selected"
      :states="states"
      @add="parentPath => emit('add', parentPath)"
      @browse="emit('browse')"
      @change="apply => emit('change', apply)"
      @import="kind => emit('import', kind)"
      @select="path => emit('select', path)"
    />

    <v-dialog v-model="confirmRemove" max-width="480">
      <v-card>
        <v-card-header>
          <v-card-title>{{ t('editor.removeInterfaceTitle') }}</v-card-title>
        </v-card-header>

        <v-divider />

        <v-card-text class="pa-4">{{ t('editor.removeInterfaceText', { name: item.title || item.idShort }) }}</v-card-text>

        <v-divider />

        <v-card-actions>
          <v-spacer />
          <v-btn :text="t('editor.cancel')" @click="confirmRemove = false" />
          <v-btn-primary data-test="confirm-remove" :text="t('editor.remove')" @click="remove" />
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script lang="ts" setup>
  import type { AidInterface } from '../model/aid'
  import type { Finding } from '../model/validate'
  import type { ChangeState } from './changes'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed, ref, useTemplateRef } from 'vue'
  import FindingsButton from '../FindingsButton.vue'
  import { useI18n } from '../i18n'
  import { bindingOf } from '../model/bindings'
  import PropertyTable from './PropertyTable.vue'

  // One interface: a header with its protocol, title and endpoint and the
  // findings about the interface itself, its connection and security as
  // two summaries, set once for all properties, and its properties.

  const props = defineProps<{ item: AidInterface, canEdit: boolean, selected: string | null, findings: Finding[], states: Map<string, ChangeState>, browse?: boolean }>()
  const emit = defineEmits<{
    browse: []
    change: [apply: (submodel: JsonObject) => void]
    export: [path: string]
    import: [kind: 'csv' | 'topics']
    remove: [path: string]
    select: [path: string]
    add: [parentPath: string]
    show: [path: string]
    section: [section: 'connection' | 'security']
  }>()
  const { t } = useI18n()
  /** The title, which opens the list of all interfaces (ListBar). */
  const title = useTemplateRef<{ $el: HTMLElement }>('title')
  defineExpose({ title: computed(() => title.value?.$el) })

  const confirmRemove = ref(false)

  /** The endpoint, its content type and the binding's own settings that have a value. */
  const connectionRows = computed(() => [
    { label: t('aid.base'), value: props.item.base || t('editor.noEndpoint'), mono: true },
    { label: t('aid.contentType'), value: props.item.contentType || '—', mono: false },
    ...props.item.endpointTerms.filter(term => term.value).map(term => ({ label: term.idShort.replace(/^[a-z]+v_/, ''), value: term.value!, mono: true })),
  ])

  const required = computed(() => props.item.security.filter(Boolean)
    .map(name => t(`scheme.${props.item.securitySchemes.find(scheme => scheme.name === name)?.scheme ?? 'undefined'}`))
    .join(', '))

  function remove () {
    confirmRemove.value = false
    emit('remove', props.item.path)
  }
</script>
