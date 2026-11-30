<template>
  <div class="d-flex align-center ga-2">
    <v-chip
      v-if="dirty"
      color="warning"
      data-test="unsaved"
      prepend-icon="mdi-circle-medium"
      :text="t('editor.unsaved')"
    />

    <v-menu v-if="findings.length > 0" location="bottom end" max-width="480">
      <template #activator="{ props: menuProps }">
        <v-btn
          :color="errors > 0 ? 'error' : 'warning'"
          data-test="finding-count"
          prepend-icon="mdi-alert-circle-outline"
          :text="t('findings.count', { count: findings.length })"
          v-bind="menuProps"
        />
      </template>

      <v-list>
        <v-list-item
          v-for="(finding, index) in findings"
          :key="index"
          :base-color="finding.severity === 'error' ? 'error' : 'warning'"
          :prepend-icon="finding.severity === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
          :subtitle="finding.path || undefined"
          :title="t(`finding.${finding.code}`, finding.params)"
          @click="emit('show', finding.path)"
        />
      </v-list>
    </v-menu>

    <template v-if="canEdit">
      <v-btn data-test="discard" :disabled="!dirty || saving" :text="t('editor.discard')" @click="emit('discard')" />

      <v-btn-primary
        data-test="save"
        :disabled="!dirty"
        :loading="saving"
        prepend-icon="mdi-content-save-outline"
        :text="t('editor.save')"
        @click="emit('save')"
      />
    </template>

    <v-chip v-else data-test="read-only" prepend-icon="mdi-eye-outline" :text="t('editor.readOnly')" />
  </div>
</template>

<script lang="ts" setup>
  import type { Finding } from '../model/validate'
  import { computed } from 'vue'
  import { useI18n } from '../i18n'

  // The editor's actions in its bar: unsaved state, the findings (each one
  // shows its interface or property), Discard and Save; in view mode a
  // read-only marker instead.

  const props = defineProps<{ findings: Finding[], dirty: boolean, saving: boolean, canEdit: boolean }>()
  const emit = defineEmits<{ save: [], discard: [], show: [path: string] }>()
  const { t } = useI18n()

  const errors = computed(() => props.findings.filter(finding => finding.severity === 'error').length)
</script>
