<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="text-body-small">
    <v-icon icon="mdi-lan-connect" />
    {{ t('status.connection') }}
  </div>

  <div v-if="sources.size === 0 && outputs.length === 0" class="text-body-small">{{ t('status.noEvidence') }}</div>

  <v-table-sheet v-if="sources.size > 0">
    <thead>
      <tr>
        <th>{{ t('aimc.source') }}</th>
        <th>{{ t('status.freshness') }}</th>
        <th>{{ t('status.quality') }}</th>
        <th>{{ t('status.times') }}</th>
      </tr>
    </thead>

    <tbody>
      <template v-for="[id, { last, stale, failure }] in sources" :key="id">
        <tr data-test="source-observation">
          <td class="py-2 text-break">
            <strong>{{ id }}</strong>
            <div>{{ t('status.last') }} · {{ last?.value === undefined ? unknown : readingText(last.value) }}</div>
          </td>

          <td class="py-2">
            <v-chip v-if="stale" prepend-icon="mdi-clock-alert-outline" :text="t('status.stale')" />
            <template v-else>{{ unknown }}</template>
            <div v-if="stale">{{ stale.reason }} · {{ t('status.since', { time: stale.since }) }}</div>
            <div>{{ t('status.age') }} · {{ stale ? stale.age ?? unknown : receiptAge(last?.receivedAt) }}</div>
            <div>{{ t('status.limit') }} · {{ stale?.limit ?? unknown }}</div>
          </td>

          <td>{{ quality(last) }}</td>

          <td class="py-2 text-no-wrap">
            <div v-for="line in times(last)" :key="line">{{ line }}</div>
          </td>
        </tr>

        <tr v-if="failure" data-test="source-failure">
          <td class="py-2 text-break" colspan="2">
            <v-icon color="error" icon="mdi-alert-circle-outline" />
            {{ id }} · {{ t('status.failure') }} · {{ failure.error }}
          </td>

          <td>{{ quality(failure) }}</td>

          <td class="py-2 text-no-wrap">
            <div v-for="line in times(failure)" :key="line">{{ line }}</div>
          </td>
        </tr>
      </template>
    </tbody>
  </v-table-sheet>

  <v-table-sheet v-if="outputs.length > 0">
    <thead>
      <tr>
        <th>{{ t('aimc.sink') }}</th>
        <th>{{ t('status.inputs') }}</th>
        <th>{{ t('status.decision') }}</th>
        <th>{{ t('status.delivery') }}</th>
      </tr>
    </thead>

    <tbody>
      <tr v-for="[id, output] in outputs" :key="id" data-test="output-observation">
        <td class="py-2 text-break"><strong>{{ id }}</strong></td>

        <td class="py-2 text-break">
          {{ output.dependencies ?? unknown }}
          <div>{{ Array.isArray(output.inputs) ? output.inputs.join(', ') : unknown }}</div>
        </td>

        <td class="py-2">
          <v-chip v-if="output.freshness === 'stale'" prepend-icon="mdi-clock-alert-outline" :text="t('status.stale')" />
          <template v-else>{{ freshAtEvaluation(id, output, sources, status.sources) ? t('status.atEvaluation') : unknown }}</template>
          · {{ t('status.outputQuality') }} · {{ output.quality ?? unknown }}
          <div v-if="output.reason">{{ t('status.blocked') }} · {{ output.reason }}</div>
          <div>{{ t('status.received') }} · {{ output.receivedAt ?? unknown }}</div>
          <div>{{ t('status.sourceTime') }} · {{ output.sourceTimestamp ?? unknown }}</div>
          <div>{{ t('status.evaluation') }} · {{ output.evaluatedAt ?? unknown }}</div>
          <div v-if="output.lastUsable">{{ t('status.usable') }} · {{ output.lastUsable.evaluatedAt ?? unknown }}</div>
        </td>

        <td class="py-2 text-break">
          <div>{{ t('status.last') }} · {{ written(id) }} · {{ output.writtenAt ?? unknown }}</div>

          <div v-for="role in delivery" :key="role">
            <template v-if="output[role]">{{ t(`status.${role}`) }} · {{ output[role].evaluatedAt ?? unknown }}</template>
          </div>

          <div v-if="output.publication">DataQuality · {{ output.publication.state }} · {{ output.publication.lastSuccess ?? unknown }}</div>
        </td>
      </tr>
    </tbody>
  </v-table-sheet>
</template>

<script lang="ts" setup>
  import type { MappingStatus, SourceMetadata } from './datalink'
  import { computed, onScopeDispose, ref } from 'vue'
  import { useI18n } from './i18n'
  import { freshAtEvaluation, readingText, sourceRows, utcTime } from './observations'

  const props = defineProps<{ status: MappingStatus }>()
  const { t } = useI18n()
  const unknown = computed(() => t('status.results.unknown'))
  const delivery = ['pending', 'active', 'failed'] as const
  const outputs = computed(() => Object.entries(props.status.outputs ?? {}).filter(([, output]) => output && typeof output === 'object'))
  const sources = computed(() => sourceRows(props.status))

  function quality (source?: SourceMetadata) {
    const code = source?.statusCode
    const severity = source?.severity ?? unknown.value
    return typeof code === 'number' ? severity + ' · 0x' + code.toString(16).padStart(8, '0') : severity
  }

  function times (source?: SourceMetadata) {
    return [
      t('status.sourceTime') + ' · ' + (utcTime(source?.sourceTimestamp) ?? unknown.value),
      t('status.serverTime') + ' · ' + (utcTime(source?.serverTimestamp) ?? unknown.value),
      t('status.received') + ' · ' + (utcTime(source?.receivedAt) ?? unknown.value),
      t('status.runner') + ' · ' + (utcTime(source?.at, true) ?? unknown.value),
    ]
  }

  // The runtime reports the age of a breached limit. Otherwise only receipt age is known.
  const now = ref(Date.now())
  const timer = setInterval(() => (now.value = Date.now()), 1000)
  onScopeDispose(() => clearInterval(timer))

  function receiptAge (at?: string) {
    const ms = at && utcTime(at) ? now.value - Date.parse(at) : Number.NaN
    return ms >= 0 ? t('status.received') + ' · ' + Math.floor(ms / 1000) + ' s' : unknown.value
  }

  function written (id: string) {
    const value = props.status.sinkValues?.[id]?.value
    return value === undefined ? unknown.value : readingText(value)
  }
</script>
