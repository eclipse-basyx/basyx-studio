<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-menu v-if="findings.length > 0" v-model="open" location="bottom end" max-width="520">
    <template #activator="{ props: menuProps }">
      <v-btn
        :color="errors > 0 ? 'error' : 'warning'"
        data-test="findings"
        :prepend-icon="errors > 0 ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
        :text="label"
        v-bind="menuProps"
      />
    </template>

    <v-list>
      <v-list-item
        v-for="(finding, index) in findings"
        :key="index"
        :base-color="finding.severity"
        data-test="finding"
        :prepend-icon="finding.severity === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
        :subtitle="finding.path || undefined"
        :title="t(`finding.${finding.code}`, finding.params)"
        @click="emit('show', finding.path)"
      />
    </v-list>
  </v-menu>
</template>

<script lang="ts" setup>
  import type { Finding } from './model/validate'
  import { computed, ref } from 'vue'
  import { closeOnBlur } from './closeOnBlur'
  import { useI18n } from './i18n'

  // The findings of a submodel or of a part of it as a button that lists
  // them in a menu: it takes the same room whether there are none, a few or
  // many, so nothing below it moves. A finding in the list can show what it
  // is about.

  const props = defineProps<{ findings: Finding[] }>()
  const emit = defineEmits<{ show: [path: string] }>()
  const { t } = useI18n()
  const open = ref(false)
  closeOnBlur(open)

  const errors = computed(() => props.findings.filter(finding => finding.severity === 'error').length)
  const warnings = computed(() => props.findings.length - errors.value)
  const label = computed(() => [
    errors.value > 0 ? t('findings.errors', { count: errors.value }) : '',
    warnings.value > 0 ? t('findings.warnings', { count: warnings.value }) : '',
  ].filter(Boolean).join(' · '))
</script>
