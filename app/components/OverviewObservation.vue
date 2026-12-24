<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div v-if="status" class="px-4 pb-2 text-body-small text-break" data-test="overview-observation">
    <div>{{ t('overview.scalarUnknown') }}</div>
    <div v-if="offline">{{ t('overview.offlineReading') }}</div>

    <div class="d-flex align-center ga-1 my-1" role="status">
      <v-icon :icon="expiry ? 'mdi-clock-alert-outline' : 'mdi-help-circle-outline'" />
      <strong>{{ t('overview.' + state) }}</strong>
    </div>

    <template v-if="snapshot">
      <div>{{ t('overview.snapshot') }} · {{ snapshot.value }} · {{ snapshot.observation.Quality }}</div>
      <div>{{ t('overview.observed') }} · {{ snapshot.observation.ReceivedAt ?? unknown }}</div>
      <div>{{ t('overview.expires') }} · {{ snapshot.observation.ValidUntil ?? unknown }}</div>
      <div>{{ t('overview.written') }} · {{ snapshot.writtenAt }}</div>
      <div v-if="snapshot.reason">{{ t('overview.blocked') }} · {{ snapshot.reason }}</div>
      <v-divider class="my-1" />
      <div>RequireGood · {{ snapshot.policy.RequireGood }}</div>
      <div v-if="snapshot.policy.MaxInputSkewNs">MaxInputSkew · {{ duration(snapshot.policy.MaxInputSkewNs) }}</div>

      <div v-for="(input, index) in snapshot.observation.Inputs" :key="index">
        [{{ index }}] {{ input.Quality }}
        <span v-if="input.MaxSilenceNs"> · MaxSilence {{ duration(input.MaxSilenceNs) }}</span>
        <span v-if="input.MaxSourceAgeNs"> · MaxSourceAge {{ duration(input.MaxSourceAgeNs) }}</span>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
  import type { SnapshotStatus } from '~/composables/useOverviewQuality'
  import { snapshotExpiry } from '~/utils/observation'

  const props = defineProps<{
    status?: SnapshotStatus
    value: string | null
    valueType?: string | null
    offline: boolean
  }>()
  const { t } = useI18n()
  const unknown = computed(() => t('overview.unknownEvidence'))
  const snapshot = computed(() => {
    const s = props.status
    return typeof s === 'object' && s.valueType === props.valueType && s.value === props.value ? s : undefined
  })
  function duration (value: string) {
    return value.endsWith('000000000') ? value.slice(0, -9) + ' s' : value + ' ns'
  }
  const now = ref(Date.now())
  const expiry = computed(() => snapshot.value && snapshotExpiry(snapshot.value, now.value))
  const state = computed(() => {
    if (expiry.value) {
      return expiry.value
    }
    if (snapshot.value) {
      return 'unverifiedSnapshot'
    }
    return props.status === 'unknown' || props.value === null ? 'unknownEvidence' : 'inconsistentSnapshot'
  })

  // Expiry continues with auto-refresh off and in an offline AASX.
  watch(snapshot, (value, _, cleanup) => {
    if (value?.reportedStale || !value?.observation.ValidUntil) {
      return
    }
    now.value = Date.now()
    const timer = setInterval(() => (now.value = Date.now()), 1000)
    cleanup(() => clearInterval(timer))
  }, { immediate: true })
</script>
