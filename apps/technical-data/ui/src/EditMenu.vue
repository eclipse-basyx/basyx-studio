<template>
  <!-- A value, or the elements of one the view combines (an address), changed
       in a form at its pencil; the view stays as it is (ADR 0059). No form
       element: app frames may not submit forms (sandbox without allow-forms). -->
  <v-menu v-model="open" :close-on-content-click="false" location="bottom end">
    <template #activator="{ props: activator }">
      <v-btn
        v-bind="activator"
        :aria-label="t('edit.edit', { label })"
        data-test="edit"
        icon
        :size="small ? 'x-small' : 'small'"
      >
        <v-icon icon="mdi-pencil-outline" :size="small ? 14 : 16" />
        <v-tooltip activator="parent" location="bottom" :text="t('edit.edit', { label })" />
      </v-btn>
    </template>

    <v-card data-test="edit-menu" max-width="480" min-width="320">
      <v-card-text v-if="drafts" class="pa-3 d-flex flex-column ga-3">
        <div v-for="(draft, index) in drafts" :key="draft.field.path" data-test="edit-field">
          <div v-if="draft.field.modelType === 'Range'" class="d-flex flex-wrap ga-2">
            <v-text-field
              v-model="draft.value"
              :autofocus="index === 0"
              data-test="edit-min"
              :label="t('edit.min')"
              @keydown.enter="editor.save"
            />

            <v-text-field
              v-model="draft.max"
              data-test="edit-max"
              :label="t('edit.max')"
              @keydown.enter="editor.save"
            />
          </div>

          <v-text-field
            v-else
            v-model="draft.value"
            :autofocus="index === 0"
            :hint="draft.language ? t('edit.language', { language: draft.language }) : undefined"
            :label="draft.label"
            :persistent-hint="Boolean(draft.language)"
            @keydown.enter="editor.save"
          />

          <v-alert
            v-if="draft.error"
            class="mt-2"
            data-test="edit-error"
            density="compact"
            :text="draft.error"
            type="warning"
          />
        </div>
      </v-card-text>

      <v-progress-linear v-else />

      <v-card-actions v-if="drafts">
        <v-spacer />

        <v-btn :text="t('edit.cancel')" @click="open = false" />
        <v-btn-primary data-test="edit-save" :loading="editor.saving.value" :text="t('edit.save')" @click="editor.save" />
      </v-card-actions>
    </v-card>
  </v-menu>
</template>

<script lang="ts" setup>
  import type { EditableField } from '@basyx/studio-app-kit/aas'
  import { useRowActions } from '@basyx/studio-app-kit/editing'
  import { computed, ref, watch } from 'vue'
  import { useI18n } from './i18n'

  // The pencil beside a value. Opening it reads the fields for their
  // revisions; one Save writes those that changed, and closes it unless a
  // write failed. Escape or a click outside drops the changes.
  const props = defineProps<{ label: string, fields: Array<{ field: EditableField, label: string }>, small?: boolean }>()

  const { t } = useI18n()
  const editor = useRowActions().fields!
  const open = ref(false)
  /** The form's drafts, while this pencil's fields are the ones being changed. */
  const drafts = computed(() => {
    const current = editor.drafts.value
    return current?.length === props.fields.length && current.every((draft, index) => draft.field.path === props.fields[index]!.field.path) ? current : null
  })

  watch(open, async value => {
    if (!value) {
      if (drafts.value) {
        editor.cancel()
      }
      return
    }
    await editor.start(props.fields)
    // They could not be read: the app's notice says why.
    if (!drafts.value) {
      open.value = false
    }
  })
  watch(drafts, value => {
    if (!value) {
      open.value = false
    }
  })
</script>
