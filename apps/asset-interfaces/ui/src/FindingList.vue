<template>
  <v-alert
    v-if="findings.length > 0"
    data-test="findings"
    :text="summary"
    :title="t('findings.title')"
    :type="errors > 0 ? 'error' : 'warning'"
  >
    <v-list class="mt-2 pa-0">
      <v-list-item
        v-for="(finding, index) in findings"
        :key="index"
        class="px-0"
        data-test="finding"
        :prepend-icon="finding.severity === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
        :subtitle="finding.path || undefined"
        :title="t(`finding.${finding.code}`, finding.params)"
      />
    </v-list>
  </v-alert>
</template>

<script lang="ts" setup>
  import type { Finding } from './model/validate'
  import { computed } from 'vue'
  import { useI18n } from './i18n'

  // The findings of a submodel: what makes it invalid or keeps a mapping
  // from running (errors), and likely mistakes (warnings), each with the
  // path of the element it is about.

  const props = defineProps<{ findings: Finding[] }>()
  const { t } = useI18n()

  const errors = computed(() => props.findings.filter(finding => finding.severity === 'error').length)
  const warnings = computed(() => props.findings.length - errors.value)
  const summary = computed(() => [
    errors.value > 0 ? t('findings.errors', { count: errors.value }) : '',
    warnings.value > 0 ? t('findings.warnings', { count: warnings.value }) : '',
  ].filter(Boolean).join(' · '))
</script>
