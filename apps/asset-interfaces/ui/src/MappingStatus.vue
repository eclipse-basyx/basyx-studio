<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column ga-2" data-test="mapping-status">
    <div v-if="!status" class="text-body-medium text-medium-emphasis" data-test="status-not-run">{{ t('status.notRun') }}</div>

    <template v-else>
      <div class="d-flex flex-wrap align-center ga-2">
        <v-chip
          :color="stateColors[status.state]"
          data-test="status-state"
          prepend-icon="mdi-sync"
          :text="t('status.title', { state: t(`status.state.${status.state}`) })"
        />

        <span v-if="status.since" class="text-body-small text-medium-emphasis">{{ t('status.since', { time: time(status.since) }) }}</span>
      </div>

      <v-alert
        v-if="problems"
        data-test="status-error"
        density="compact"
        :text="problems"
        type="error"
      />

      <MappingObservations :status="status" />

      <v-table-sheet v-if="sinks.length > 0" data-test="status-sinks">
        <thead>
          <tr>
            <th>{{ t('aimc.sink') }}</th>
            <th>{{ t('status.last') }}</th>
            <th>{{ t('status.result') }}</th>
            <th>{{ t('status.pending') }}</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="sink in sinks" :key="sink.id" data-test="status-sink">
            <td class="py-2">
              <div class="text-mono text-body-medium">{{ sink.id }}</div>
              <div class="text-body-small text-medium-emphasis text-break">{{ [sink.target, sink.node, sink.topic].filter(Boolean).join(' · ') }}</div>
            </td>

            <td class="py-2">
              <template v-if="sink.last">
                <div class="text-mono text-body-medium text-break">{{ readingText(sink.last.value) }}</div>
                <div class="text-body-small text-medium-emphasis">{{ time(sink.last.at) }}</div>
              </template>
            </td>

            <td class="py-2">
              <template v-if="sink.result">
                <v-chip :color="resultColors[sink.result]" :text="t(`status.results.${sink.result}`)" />
                <div v-if="sink.resultAt" class="text-body-small text-medium-emphasis">{{ time(sink.resultAt) }}</div>
              </template>

              <div v-if="sink.result === 'refused' && sink.answer" class="text-body-small text-break">{{ t('status.answer', { answer: sink.answer }) }}</div>
              <div v-if="sink.error" class="text-body-small text-error text-break">{{ sink.error }}</div>
            </td>

            <td class="py-2">
              <template v-if="sink.pending">
                <div class="text-mono text-body-medium text-break">{{ readingText(sink.pending.value) }}</div>
                <div class="text-body-small text-medium-emphasis">{{ time(sink.pending.at) }}</div>
              </template>
            </td>
          </tr>
        </tbody>
      </v-table-sheet>
    </template>
  </div>
</template>

<script lang="ts" setup>
  import type { DeviceSinkStatus, MappingStatus } from './datalink'
  import { computed } from 'vue'
  import { useI18n } from './i18n'
  import MappingObservations from './MappingObservations.vue'
  import { readingText } from './observations'

  // DataLink's status of one mapping (ADR 0064): the plan's state since when,
  // why it fails or is invalid, and for each device sink its target, the
  // last value with its result and a pending value. A mapping the answering
  // DataLink does not run has no status.

  const props = defineProps<{ status: MappingStatus | undefined }>()
  const { t, locale } = useI18n()

  const stateColors: Record<MappingStatus['state'], string | undefined> = { starting: undefined, running: 'success', degraded: 'warning', failing: 'error', invalid: 'error' }
  const resultColors: Record<NonNullable<DeviceSinkStatus['result']>, string> = { written: 'success', sent: 'success', refused: 'error', failed: 'error', unknown: 'warning', loop: 'error' }

  /** The error with the source or sink it is about, which DataLink's text does not name. */
  const error = computed(() => {
    const { error, source, sink } = props.status ?? {}
    if (!error) {
      return undefined
    }
    if (sink) {
      return t('status.ofSink', { id: sink, error })
    }
    return source ? t('status.ofSource', { id: source, error }) : error
  })
  const problems = computed(() => [error.value, ...props.status?.findings ?? []].filter(Boolean).join(' '))
  const sinks = computed(() => Object.entries(props.status?.deviceSinks ?? {}).map(([id, sink]) => ({ id, ...sink })))

  function time (at: string): string {
    const date = new Date(at)
    return Number.isNaN(date.getTime()) ? at : date.toLocaleString(locale.value)
  }
</script>
