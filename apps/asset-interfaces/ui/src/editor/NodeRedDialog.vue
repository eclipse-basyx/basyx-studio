<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog max-width="600" :model-value="true" @update:model-value="emit('close')">
    <v-card data-test="node-red-dialog">
      <v-card-header>
        <v-card-title>{{ t('nodeRed.title') }}</v-card-title>
        <v-card-subtitle>{{ t('nodeRed.subtitle', { count: tabs }) }}</v-card-subtitle>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4 d-flex flex-column ga-4">
        <section class="d-flex flex-column ga-2">
          <span class="text-label-large font-weight-semibold">{{ t('nodeRed.environment') }}</span>
          <p class="text-body-small text-medium-emphasis">{{ t('nodeRed.environmentHint') }}</p>

          <v-table-sheet>
            <tbody>
              <tr>
                <td class="text-mono text-body-medium text-no-wrap">AAS_REPOSITORY_URL</td>
                <td class="text-body-medium">{{ t('nodeRed.repositoryUrl') }}</td>
              </tr>

              <tr>
                <td class="text-mono text-body-medium text-no-wrap">AAS_TOKEN</td>
                <td class="text-body-medium">{{ t('nodeRed.token') }}</td>
              </tr>
            </tbody>
          </v-table-sheet>
        </section>

        <section class="d-flex flex-column ga-2" data-test="node-red-requirements">
          <span class="text-label-large font-weight-semibold">{{ t('nodeRed.requirements') }}</span>

          <div v-if="exported.requirements.length > 0" class="d-flex flex-wrap ga-2">
            <v-chip
              v-for="requirement in exported.requirements"
              :key="requirement"
              class="text-mono"
              prepend-icon="mdi-package-variant-closed"
              :text="requirement"
            />
          </div>

          <p class="text-body-small text-medium-emphasis">{{ exported.requirements.length > 0 ? t('nodeRed.requirementsHint') : t('nodeRed.coreOnly') }}</p>
        </section>

        <section v-if="exported.notes.length > 0" class="d-flex flex-column ga-2" data-test="node-red-notes">
          <span class="text-label-large font-weight-semibold">{{ t('nodeRed.notes') }}</span>

          <div v-for="(note, index) in exported.notes" :key="index" class="d-flex align-start ga-2" data-test="node-red-note">
            <v-icon aria-hidden="true" :color="note.code.startsWith('lua') || note.code.endsWith('Unresolved') || note.code === 'deviceSinks' ? 'warning' : undefined" :icon="noteIcons[note.code]" />
            <div class="text-body-medium">{{ noteText(note) }}</div>
          </div>
        </section>

        <p class="text-body-small text-medium-emphasis">{{ t('nodeRed.about') }}</p>
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('nodeRed.cancel')" @click="emit('close')" />

        <v-btn-primary
          data-test="save-node-red"
          :loading="saving"
          prepend-icon="mdi-download-outline"
          :text="t('nodeRed.save')"
          @click="save"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { AimcModel } from '../model/aimc'
  import type { NodeRedNoteCode } from '../model/node-red'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { StudioClient } from '@basyx/studio-sdk'
  import { computed, ref } from 'vue'
  import { useI18n } from '../i18n'
  import { noteText as describeNote, exportNodeRed, flowFileName } from '../model/node-red'

  // The Node-RED export: what the flow needs to run (the environment
  // variables of the repository and the contrib nodes) and what it could
  // not carry over, before the file is saved.

  const props = defineProps<{
    client: StudioClient
    model: AimcModel
    resolve: (reference: Reference | null) => Resolved
    /** The submodel's idShort: the tabs' label and the file's name. */
    name: string
  }>()
  const emit = defineEmits<{ close: [] }>()
  const { t } = useI18n()

  const exported = computed(() => exportNodeRed(props.model, props.resolve, props.name))
  /** Mappings that write to assets are left out of the flow. */
  const tabs = computed(() => props.model.configurations.length - exported.value.notes.filter(note => note.code === 'deviceSinks').length)
  const saving = ref(false)

  const noteIcons: Record<NodeRedNoteCode, string> = {
    luaKept: 'mdi-language-lua',
    luaBlock: 'mdi-language-lua',
    bindingUnsupported: 'mdi-help-network-outline',
    sourceUnresolved: 'mdi-link-variant-off',
    sinkUnresolved: 'mdi-link-variant-off',
    pollingAssumed: 'mdi-timer-outline',
    unpaired: 'mdi-link-variant-off',
    deviceSinks: 'mdi-pencil-off-outline',
  }

  function noteText (note: Parameters<typeof describeNote>[0]): string {
    return describeNote(note, t)
  }

  async function save () {
    saving.value = true
    try {
      await props.client.ui.saveFile(flowFileName(props.name), `${JSON.stringify(exported.value.flow, null, 2)}\n`, 'application/json')
      emit('close')
    } catch (error) {
      await props.client.ui.notify(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      saving.value = false
    }
  }
</script>
