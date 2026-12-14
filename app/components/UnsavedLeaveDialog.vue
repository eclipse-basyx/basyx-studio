<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- Asked before a navigation leaves a page with unsaved changes (ADR 0060). -->
  <v-dialog max-width="560" :model-value="question !== null" @update:model-value="open => { if (!open) stay() }">
    <DialogCard v-if="question" data-test="unsaved-leave" flush :title="t('unsaved.leaveTitle')">
      <p class="pa-4 pb-2">{{ t('unsaved.leaveText') }}</p>

      <v-list>
        <template v-for="source in question.sources" :key="source.title">
          <v-list-item
            v-for="(change, index) in source.changes"
            :key="index"
            prepend-icon="mdi-circle-medium"
            :subtitle="change.detail ?? source.title"
            :title="change.title"
          />
        </template>
      </v-list>

      <template #actions-start>
        <v-btn
          base-color="error"
          data-test="unsaved-discard"
          :disabled="saving"
          :text="t('unsaved.discardAndLeave')"
          @click="leave"
        />
      </template>

      <template #actions>
        <v-btn data-test="unsaved-stay" :disabled="saving" :text="t('unsaved.stay')" @click="stay" />

        <v-btn-primary
          v-if="canSave"
          data-test="unsaved-save"
          :loading="saving"
          :text="t('unsaved.saveAndLeave')"
          @click="saveAndLeave"
        />
      </template>
    </DialogCard>
  </v-dialog>
</template>

<script lang="ts" setup>
  const { t } = useI18n()
  const unsaved = useUnsavedStore()
  const question = computed(() => unsaved.question)
  const saving = ref(false)

  /** Saving for the user is offered only where every source can save. */
  const canSave = computed(() => question.value?.sources.every(source => source.canSave) ?? false)

  function stay () {
    if (!saving.value) {
      question.value?.answer(false)
    }
  }

  function leave () {
    question.value?.answer(true)
  }

  /** Saves each source in turn; one that does not save keeps the user on the page, where it shows why. */
  async function saveAndLeave () {
    const current = question.value
    if (!current) {
      return
    }
    saving.value = true
    try {
      for (const source of current.sources) {
        if (!(await source.act('save'))) {
          current.answer(false)
          return
        }
      }
      current.answer(true)
    } finally {
      saving.value = false
    }
  }
</script>
