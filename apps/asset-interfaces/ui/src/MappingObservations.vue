<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="text-body-small">
    <v-icon icon="mdi-lan-connect" />
    {{ t('status.connection') }}
  </div>

  <div v-if="sources.length === 0 && outputs.length === 0" class="text-body-small">{{ t('status.noEvidence') }}</div>

  <v-table-sheet v-if="sources.length > 0">
    <thead>
      <tr>
        <th>{{ t('aimc.source') }}</th>
        <th>{{ t('status.freshness') }}</th>
        <th>{{ t('status.quality') }}</th>
        <th>{{ t('status.times') }}</th>
      </tr>
    </thead>

    <tbody>
      <template v-for="{ id, last, stale, failure } in sources" :key="id">
        <tr data-test="source-observation">
          <td class="py-2 text-break">
            <strong>{{ id }}</strong>
            <div>{{ t('status.last') }} · {{ last?.value === undefined ? unknown : traceText(last.value) }}</div>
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
          <template v-else>{{ evaluatedFreshness(id, output) }}</template>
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
  import type { MappingStatus, Output, SourceMetadata } from './datalink'
  import { computed, onScopeDispose, ref } from 'vue'
  import { traceText } from './editor/test-inputs'
  import { useI18n } from './i18n'

  const props = defineProps<{ status: MappingStatus }>()
  const { t } = useI18n()
  const unknown = computed(() => t('status.results.unknown'))
  const delivery = ['pending', 'active', 'failed'] as const
  const outputs = computed(() => Object.entries(props.status.outputs ?? {}).filter(([, output]) => output && typeof output === 'object'))
  const sources = computed(() => {
    const { sourceValues, sourceFreshness, sourceFailures } = props.status
    const ids = new Set([sourceValues, sourceFreshness, sourceFailures].flatMap(map => Object.keys(map ?? {})))
    return [...ids].map(id => ({
      id,
      last: sourceValues?.[id],
      stale: sourceFreshness?.[id],
      failure: sourceFailures?.[id],
    }))
  })

  function quality (source?: SourceMetadata) {
    const code = source?.statusCode
    const severity = source?.severity ?? unknown.value
    return typeof code === 'number' ? severity + ' · 0x' + code.toString(16).padStart(8, '0') : severity
  }

  function times (source?: SourceMetadata) {
    return [
      t('status.sourceTime') + ' · ' + (source?.sourceTimestamp ?? unknown.value),
      t('status.serverTime') + ' · ' + (source?.serverTimestamp ?? unknown.value),
      t('status.received') + ' · ' + (source?.receivedAt ?? unknown.value),
      t('status.runner') + ' · ' + (source?.at ?? unknown.value),
    ]
  }

  // The runtime reports the age of a breached limit. Otherwise only receipt age is known.
  const now = ref(Date.now())
  const timer = setInterval(() => (now.value = Date.now()), 1000)
  onScopeDispose(() => clearInterval(timer))

  function receiptAge (at?: string) {
    const ms = at ? now.value - Date.parse(at) : Number.NaN
    return ms >= 0 ? t('status.received') + ' · ' + Math.floor(ms / 1000) + ' s' : unknown.value
  }

  // DataLink supplies no live deadline here. Describe only the completed evaluation.
  function evaluatedFreshness (sink: string, output: Output) {
    const { sourceValues, sourceFailures, sourceFreshness } = props.status
    const inputs = output.inputs
    if (!Array.isArray(inputs) || inputs.length === 0 || new Set(inputs).size !== inputs.length) {
      return unknown.value
    }
    if (output.dependencies === 'direct' && (inputs.length !== 1 || inputs[0] !== sink)) {
      return unknown.value
    }
    // A filtered source or dependency list cannot establish coverage of the whole plan.
    if (output.dependencies === 'all' && (inputs.length !== props.status.sources || inputs.length !== sources.value.length)) {
      return unknown.value
    }
    const complete = inputs.every(id => {
      const source = sourceValues?.[id]
      return typeof id === 'string' && source?.value != null && validTime(source.receivedAt) && validTime(source.at)
        && (source.severity === undefined || source.severity === 'Good')
        && (source.statusCode === undefined || (Number.isInteger(source.statusCode) && source.statusCode >= 0 && source.statusCode < 0x40_00_00_00))
        && !sourceFailures?.[id] && !sourceFreshness?.[id]
    })
    return output.freshness === 'fresh' && validTime(output.evaluatedAt) && validTime(output.receivedAt) && ['Good', 'Unknown'].includes(output.quality) && ['direct', 'verified', 'all'].includes(output.dependencies) && complete && !output.reason
      ? t('status.atEvaluation')
      : unknown.value
  }

  function validTime (time?: string) {
    return typeof time === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(time) && Number.isFinite(Date.parse(time))
  }

  function written (id: string) {
    const value = props.status.sinkValues?.[id]?.value
    return value === undefined ? unknown.value : traceText(value)
  }
</script>
