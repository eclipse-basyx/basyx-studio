<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex align-center ga-2">
    <v-chip
      v-if="dirty"
      color="warning"
      data-test="unsaved"
      prepend-icon="mdi-circle-medium"
      :text="t('editor.unsaved')"
    />

    <findings-button :findings="findings" @show="path => emit('show', path)" />

    <slot />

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

    <!-- In view mode, in the full-screen dialog, which covers Studio's bar and
         its mode switch: why there is nothing to change, in the chip's tooltip.
         On the page, Studio's bar shows the mode right above. -->
    <v-chip
      v-else-if="dialog"
      v-tooltip="hint ?? t('editor.editHint')"
      data-test="read-only"
      prepend-icon="mdi-eye-outline"
      :text="t('editor.readOnly')"
    />
  </div>
</template>

<script lang="ts" setup>
  import type { Finding } from '../model/validate'
  import FindingsButton from '../FindingsButton.vue'
  import { useI18n } from '../i18n'

  // The editor's actions in its bar: unsaved state, the findings (each one
  // shows its interface, mapping or element), the editor's own actions in
  // the slot, Discard and Save; in view mode in the dialog a read-only marker
  // instead.

  defineProps<{ findings: Finding[], dirty: boolean, saving: boolean, canEdit: boolean, dialog?: boolean, hint?: string }>()
  const emit = defineEmits<{ save: [], discard: [], show: [path: string] }>()
  const { t } = useI18n()
</script>
