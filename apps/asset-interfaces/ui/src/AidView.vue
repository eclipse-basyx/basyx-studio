<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-view-card>
    <v-card-item>
      <v-card-subtitle data-test="aid-version">{{ version }}</v-card-subtitle>

      <template #append>
        <div class="d-flex align-center ga-2">
          <findings-button :findings="findings" @show="show" />

          <v-chip
            v-if="!loading && !error"
            data-test="interface-count"
            prepend-icon="mdi-connection"
            :text="t('aid.interfaceCount', { count: model.interfaces.length })"
          />

          <!-- The full-screen dialog of this view is the editor (App.vue). -->
          <v-btn-secondary
            v-if="canEdit && !loading && !error"
            data-test="open-editor"
            prepend-icon="mdi-pencil-outline"
            :text="t('aid.edit')"
            @click="client.ui.openFullscreen('editor', { header: false })"
          />
        </div>
      </template>
    </v-card-item>

    <v-progress-linear v-if="loading" />

    <v-alert v-else-if="error" class="ma-4" :text="error" type="error" />

    <v-card-text v-else-if="model.interfaces.length === 0" class="text-medium-emphasis" data-test="aid-empty">
      {{ t('aid.empty') }}
    </v-card-text>

    <div v-else class="d-flex flex-column ga-3 px-4 pb-4">

      <v-expansion-panels v-model="openPanels" multiple>
        <v-expansion-panel
          v-for="item in model.interfaces"
          :key="item.path"
          :data-path="item.path"
          data-test="interface"
          :value="item.path"
        >
          <v-expansion-panel-title>
            <div class="d-flex flex-wrap align-center ga-3 flex-grow-1 me-2">
              <v-icon :icon="item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline'" />

              <div class="flex-grow-1">
                <div class="text-body-large">{{ item.title || item.idShort }}</div>
                <div class="text-body-small text-medium-emphasis text-break">{{ item.base || item.idShort }}</div>
              </div>

              <div class="d-flex ga-2">
                <v-chip color="primary" data-test="binding" :text="item.binding ? bindingOf(item.binding).label : t('aid.unknownBinding')" />
                <v-chip :text="t('aid.propertyCount', { count: flatProperties(item.properties).length })" />
              </div>
            </div>
          </v-expansion-panel-title>

          <v-expansion-panel-text>
            <interface-details :item="item" :shown="shown" />
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </div>
  </v-view-card>
</template>

<script lang="ts" setup>
  import type { AidModel } from './model/aid'
  import type { JsonObject, StudioClient } from '@basyx/studio-sdk'
  import { loadSubmodel } from '@basyx/studio-app-kit'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onMounted, ref, watch } from 'vue'
  import { useStudioContext } from './context'
  import FindingsButton from './FindingsButton.vue'
  import { useI18n } from './i18n'
  import InterfaceDetails from './InterfaceDetails.vue'
  import { flatProperties, readAid } from './model/aid'
  import { bindingOf } from './model/bindings'
  import { validateAid } from './model/validate'
  import { containingPath, useReveal } from './reveal'

  // An Asset Interfaces Description (IDTA 02017): one panel per interface
  // with its protocol, endpoint, security and properties. Read-only; the
  // editor comes with the app's module.

  const props = defineProps<{ client: StudioClient }>()
  const { t } = useI18n()

  const loading = ref(true)
  const error = ref<string | null>(null)
  const submodel = ref<JsonObject | null>(null)

  const context = useStudioContext(props.client)
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit' && !context.value.embedded)

  const model = computed<AidModel>(() => submodel.value ? readAid(submodel.value) : { version: undefined, interfaces: [] })
  const findings = computed(() => submodel.value ? validateAid(model.value) : [])
  const version = computed(() => model.value.version ? t('aid.version', { version: model.value.version }) : t('aid.title'))

  // A finding chosen in the menu: its interface opens, its property is marked.
  const { open: openPanels, shown, reveal } = useReveal()

  function show (path: string) {
    const item = model.value.interfaces.find(entry => containingPath(path, [entry.path]))
    if (item) {
      void reveal(item.path, containingPath(path, flatProperties(item.properties).map(property => property.path)))
    }
  }

  async function load () {
    try {
      submodel.value = await loadSubmodel(props.client)
    } catch (error_) {
      error.value = error_ instanceof StudioError ? error_.message : String(error_)
    } finally {
      loading.value = false
    }
  }

  // What the full-screen editor saved shows once it closes.
  watch(() => context.value.fullscreenOpen, (open, before) => {
    if (before && !open) {
      void load()
    }
  })

  onMounted(load)
</script>
