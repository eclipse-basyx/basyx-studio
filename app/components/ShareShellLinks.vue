<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-list-subheader class="px-0" :title="t('share.shellLinks.heading')" />
  <p class="text-body-small text-medium-emphasis mt-0 mb-3">{{ t('share.shellLinks.notice') }}</p>

  <v-card class="pa-3">
    <v-row dense>
      <v-col cols="12" sm>
        <v-text-field v-model="aasId" :disabled="disabled" :label="t('share.shellLinks.aasId')" @keydown.enter.prevent="link(aasId)" />
      </v-col>

      <v-col cols="12" sm="auto">
        <v-btn-primary
          block
          :disabled="disabled || !aasId.trim()"
          prepend-icon="mdi-link-variant"
          :text="t('share.shellLinks.link')"
          @click="link(aasId)"
        />
      </v-col>
    </v-row>

    <v-btn
      v-if="contextShellId && !linkedIds.includes(contextShellId)"
      v-tooltip="contextShellId"
      class="mt-1"
      :disabled="disabled"
      prepend-icon="mdi-link-variant-plus"
      :text="t('share.shellLinks.linkContext')"
      @click="link(contextShellId)"
    />
  </v-card>

  <v-list-subheader class="px-0 mt-4" :title="t('share.shellLinks.linkedHeading')" />

  <p v-if="links.length === 0" class="text-body-medium text-medium-emphasis my-0">{{ t('share.shellLinks.none') }}</p>

  <v-card v-else>
    <v-list-records>
      <template v-for="(shellLink, index) in links" :key="shellLink.aasId">
        <v-divider v-if="index > 0" />

        <RecordListItem
          icon="$aas"
          :subtitle="shellLink.approvedAt ? t('share.shellLinks.linkedAt', { date: new Date(shellLink.approvedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) }) : undefined"
        >
          <template #title>
            <span class="text-break">{{ shellLink.aasId }}</span>
          </template>

          <template #actions>
            <v-btn
              v-tooltip="t('share.shellLinks.unlink')"
              :aria-label="t('share.shellLinks.unlinkFrom', { id: shellLink.aasId })"
              :disabled="disabled"
              icon="mdi-link-variant-off"
              @click="confirmUnlink(shellLink.aasId)"
            />
          </template>
        </RecordListItem>
      </template>
    </v-list-records>
  </v-card>
</template>

<script lang="ts" setup>
  import type { InheritanceLink } from '#shared/contract'
  import type { PendingConfirmation } from '~/utils/access-roles'
  import { decodeResourceKey } from '~/utils/aas'

  const props = defineProps<{ links: InheritanceLink[], disabled?: boolean }>()
  const emit = defineEmits<{ update: [aasIds: string[]], confirm: [confirmation: PendingConfirmation] }>()

  const { t, locale } = useI18n()
  const route = useRoute()

  const aasId = ref('')
  const linkedIds = computed(() => props.links.map(link => link.aasId))
  /** The shell open on this page, offered as the obvious link. */
  const contextShellId = computed(() => typeof route.params.shellKey === 'string' ? decodeResourceKey(route.params.shellKey) : null)

  // The typed ID stays until the target has accepted the link, so a refused one can be corrected.
  watch(linkedIds, ids => {
    if (ids.includes(aasId.value.trim())) {
      aasId.value = ''
    }
  })

  function link (identifier: string) {
    const trimmed = identifier.trim()
    if (!trimmed || props.disabled) {
      return
    }
    emit('update', [...new Set([...linkedIds.value, trimmed])])
  }

  function confirmUnlink (id: string) {
    emit('confirm', {
      title: t('share.shellLinks.unlinkTitle'),
      text: t('share.shellLinks.unlinkText', { id }),
      confirm: t('share.shellLinks.unlinkConfirm'),
      run: () => emit('update', linkedIds.value.filter(other => other !== id)),
    })
  }
</script>
