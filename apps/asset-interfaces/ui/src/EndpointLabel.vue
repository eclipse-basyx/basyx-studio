<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex align-center ga-2" data-test="endpoint">
    <v-icon aria-hidden="true" :color="resolved.found ? undefined : 'error'" :icon="icon" size="small" />

    <div class="flex-grow-1 text-break">
      <div>{{ title }}</div>
      <div class="text-body-small text-medium-emphasis">{{ subtitle }}</div>
    </div>

    <v-btn
      v-if="canOpen"
      v-tooltip="t('aimc.open')"
      :aria-label="t('aimc.open')"
      data-test="open-endpoint"
      icon="mdi-arrow-top-right"
      size="small"
      @click="emit('open', resolved.location!.submodelId)"
    />
  </div>
</template>

<script lang="ts" setup>
  import type { Resolved } from './model/resolve'
  import { computed } from 'vue'
  import { describeEndpoint } from './editor/presentation'
  import { useI18n } from './i18n'

  // A source or sink of a mapping: an AID property with its interface and
  // protocol, or an AAS element with its submodel and current value.

  const props = defineProps<{ resolved: Resolved, canOpen: boolean }>()
  const emit = defineEmits<{ open: [submodelId: string] }>()
  const { t } = useI18n()

  const text = computed(() => describeEndpoint(t, props.resolved))
  const icon = computed(() => text.value.icon)
  const title = computed(() => text.value.title)
  const subtitle = computed(() => text.value.subtitle)
</script>
