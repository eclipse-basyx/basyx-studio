<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog max-width="520" :model-value="true" persistent>
    <v-card data-test="conflict-dialog">
      <v-card-header>
        <v-card-title>{{ t('editor.conflictTitle') }}</v-card-title>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4">{{ t('editor.conflict') }}</v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('editor.keepEditing')" @click="emit('close')" />
        <v-btn-primary data-test="conflict-reload" :text="t('editor.reload')" @click="emit('reload')" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import { useI18n } from '../i18n'

  // Someone else saved the submodel since the editor read it: reload it and
  // lose the draft, or keep editing (and copy what matters first).

  const emit = defineEmits<{ reload: [], close: [] }>()
  const { t } = useI18n()
</script>
