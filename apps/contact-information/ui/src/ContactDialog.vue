<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- In the frame Studio shows alone over its dimmed page (openFullscreen without
       header), so the dialog has the whole window; Studio dims, so it does not.
       The card as Studio's dialogs (DialogCard): the title in a tinted header,
       the body, and the actions, which close it. -->
  <v-dialog
    max-width="720"
    :model-value="true"
    :persistent="!entered"
    :scrim="false"
    scrollable
    @after-enter="entered = true"
    @update:model-value="emit('close')"
  >
    <v-card data-test="contact-dialog">
      <v-card-header class="flex-shrink-0">
        <!-- The name, role, company and department the heading shows, beside it. -->
        <div class="d-flex align-center ga-1">
          <v-card-title class="text-wrap text-break" data-test="contact-dialog-name">{{ heading.title }}</v-card-title>

          <EditMenu v-if="canEdit" :fields="headingFields(contact, formatLocale)" :label="heading.title" small />
        </div>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4 d-flex flex-column ga-3">
        <div v-if="heading.subtitle || heading.role" class="d-flex flex-wrap align-center ga-2">
          <span v-if="heading.subtitle" class="text-body-medium text-medium-emphasis">{{ heading.subtitle }}</span>
          <v-chip v-if="heading.role" prepend-icon="mdi-account-tie-outline" :text="heading.role" />
        </div>

        <v-alert
          v-if="notice"
          closable
          data-test="notice"
          density="compact"
          :text="notice.text"
          :type="notice.type"
          @click:close="emit('dismiss')"
        />

        <DetailList :rows="rows" />
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-btn-secondary
          data-test="save-vcard"
          prepend-icon="mdi-card-account-details-outline"
          :text="t('contact.save')"
          @click="emit('save')"
        />

        <v-spacer />

        <v-btn data-test="contact-dialog-close" :text="t('contacts.close')" @click="emit('close')" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { ContactInformation } from '@basyx/studio-app-kit/contacts'
  import { useRowActions } from '@basyx/studio-app-kit/editing'
  import { computed, ref } from 'vue'
  import DetailList from './DetailList.vue'
  import EditMenu from './EditMenu.vue'
  import { useI18n } from './i18n'
  import { contactHeading, editableContactRows, headingFields } from './presentation'

  // A contact's details: address with map, every channel and link, languages
  // and further details, and the vCard; a pencil beside a value or the
  // heading changes it.
  const props = defineProps<{ contact: ContactInformation, index: number, notice: { type: 'success' | 'error', text: string } | null }>()
  const emit = defineEmits<{ close: [], save: [], dismiss: [] }>()

  const { t, formatLocale } = useI18n()
  const { canEdit } = useRowActions()
  /** A click while the dialog fades in is not taken for one outside it. */
  const entered = ref(false)

  const heading = computed(() => contactHeading(t, props.contact, props.index, formatLocale.value))
  /** Without what the heading shows, whose pencil changes it. */
  const rows = computed(() => {
    const heading = new Set(headingFields(props.contact, formatLocale.value).map(entry => entry.field))
    return editableContactRows(props.contact, formatLocale.value, canEdit.value)
      .filter(row => !['role', 'company', 'department'].includes(row.key) && !(row.field && heading.has(row.field)))
  })
</script>
