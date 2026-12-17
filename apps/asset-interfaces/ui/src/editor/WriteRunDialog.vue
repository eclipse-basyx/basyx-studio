<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog max-width="720" :model-value="true" scrollable @update:model-value="emit('close')">
    <v-card data-test="write-run">
      <v-card-header>
        <v-card-title>{{ t('datalink.run') }}</v-card-title>
        <v-card-subtitle>{{ t('writeRun.subtitle') }}</v-card-subtitle>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4 d-flex flex-column ga-4">
        <v-alert data-test="write-run-nothing-sent" density="compact" :text="t('writeRun.nothingSent')" type="info" />

        <section class="d-flex flex-column ga-2">
          <span class="text-label-large font-weight-semibold">{{ t('writeRun.inputs') }}</span>
          <p class="text-body-small text-medium-emphasis">{{ t('writeRun.inputsHint') }}</p>

          <v-text-field
            v-for="source in sources"
            :key="source.id"
            v-model="inputs[source.id]"
            class="text-mono"
            data-test="write-run-input"
            :hint="source.hint"
            :label="source.id"
            persistent-hint
            placeholder="nil"
          />

          <p v-if="sources.length === 0" class="text-body-medium text-medium-emphasis">{{ t('writeRun.noInputs') }}</p>
        </section>

        <v-alert
          v-if="errors"
          data-test="write-run-error"
          density="compact"
          :text="errors"
          type="error"
        />

        <section v-if="run" class="d-flex flex-column ga-2" data-test="write-run-requests">
          <span class="text-label-large font-weight-semibold">{{ t('writeRun.requests') }}</span>

          <v-table-sheet>
            <tbody>
              <tr v-for="sink in run.sinks" :key="sink.id" data-test="write-run-request">
                <td class="text-mono text-body-medium text-no-wrap">{{ sink.id }}</td>

                <td class="py-2 w-100">
                  <div v-if="sink.request" class="text-body-medium text-break">{{ requestText(t, sink.request) }}</div>
                  <!-- A Modbus request carries registers or coils, so the value stands for it. -->
                  <div v-if="sink.request && (sink.request.payload !== undefined || sink.value !== undefined)" class="text-mono text-body-small text-break">{{ sink.request.payload ?? traceText(sink.value) }}</div>
                  <div v-if="sink.error" class="text-body-small text-error text-break">{{ sink.error }}</div>
                  <div v-if="!sink.request && !sink.error" class="text-body-small text-medium-emphasis">{{ t('writeRun.noRequest') }}</div>
                </td>
              </tr>
            </tbody>
          </v-table-sheet>
        </section>
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('editor.close')" @click="emit('close')" />

        <v-btn-primary
          data-test="write-run-start"
          :loading="live.running"
          prepend-icon="mdi-play-network-outline"
          :text="t('writeRun.run')"
          @click="start"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { MappingConfiguration } from '../model/aimc'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { LiveRun } from './MappingPane.vue'
  import { computed, reactive } from 'vue'
  import { requestText } from '../datalink'
  import { useI18n } from '../i18n'
  import { describeEndpoint } from './presentation'
  import { parseInput, traceText } from './test-inputs'

  // Run with live data of a mapping that writes to assets (ADR 0064): the
  // values of its AAS sources, filled from what the app has read and
  // editable as in the Lua test, go with the dry run; DataLink reads the
  // device sources and answers with the request each device sink would
  // send. Nothing is sent, and there is no button that would.

  const props = defineProps<{
    configuration: MappingConfiguration
    resolve: (reference: Reference | null) => Resolved
    live: { running: boolean, result?: LiveRun }
  }>()
  const emit = defineEmits<{ run: [values: Record<string, unknown>], close: [] }>()
  const { t } = useI18n()

  /** The AAS sources: elements of submodels, not properties of an asset's interface. */
  const sources = computed(() => props.configuration.sources.filter(source => source.sourceId && !props.resolve(source.reference).aid).map(source => {
    const resolved = props.resolve(source.reference)
    return { id: source.sourceId, hint: describeEndpoint(t, resolved).title, element: resolved.element }
  }))

  // Text as in the Lua test: a string value quoted, so that `230` stays text.
  const inputs = reactive<Record<string, string>>(Object.fromEntries(sources.value.map(({ id, element }) => [
    id,
    typeof element?.value === 'string' ? (element.valueType === 'xs:string' ? JSON.stringify(element.value) : element.value) : '',
  ])))

  const run = computed(() => props.live.result?.run)
  const errors = computed(() => {
    const result = props.live.result
    const failed = (result?.run?.sources ?? []).filter(entry => entry.error).map(entry => `${entry.id}: ${entry.error}`)
    return [result?.problem, result?.run?.error, ...failed].filter(Boolean).join('; ')
  })

  /** A source without a value is left out, as DataLink leaves it out of the evaluation. */
  function start () {
    const values = sources.value.map(source => [source.id, parseInput(inputs[source.id])] as const).filter(([, value]) => value !== null)
    emit('run', Object.fromEntries(values))
  }
</script>
