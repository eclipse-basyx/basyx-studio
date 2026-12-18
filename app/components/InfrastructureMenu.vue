<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- What administrators do with an infrastructure, on its card and its row. -->
  <v-menu ref="actions" location="bottom end" width="264">
    <template #activator="{ props: menu }">
      <v-btn
        v-bind="menu"
        :aria-label="t('targets.card.manage', { name: infrastructure.name })"
        icon="mdi-dots-vertical"
        @click.stop.prevent
      />
    </template>

    <v-list>
      <v-list-item prepend-icon="mdi-refresh" :title="t('targets.menu.check')" @click="emit('check')" />
      <v-list-item prepend-icon="mdi-tune-variant" :title="t('targets.menu.settings')" @click="emit('manage', actions?.activatorEl)" />
      <v-list-item v-if="changeable" prepend-icon="mdi-pencil-outline" :title="t('admin.edit')" @click="emit('edit')" />
      <v-list-item v-else prepend-icon="mdi-eye-outline" :title="t('details.view')" @click="emit('edit')" />
      <v-list-item prepend-icon="mdi-content-copy" :title="t('admin.copyYaml')" @click="emit('copy-yaml')" />
      <v-divider />

      <v-list-item
        :disabled="!changeable"
        prepend-icon="mdi-delete-outline"
        :subtitle="changeable ? undefined : (infrastructure.managed ? t('targets.menu.managedDelete') : t('admin.fixedByDeployment'))"
        :title="t('admin.delete')"
        @click="emit('remove')"
      />
    </v-list>
  </v-menu>
</template>

<script lang="ts" setup>
  import type { Infrastructure } from '#shared/contract'

  const props = defineProps<{
    infrastructure: Infrastructure
    /** Whether infrastructures may be changed here (not fixed by the deployment). */
    editable?: boolean
  }>()
  const emit = defineEmits<{ 'manage': [trigger?: HTMLElement], 'check': [], 'edit': [], 'copy-yaml': [], 'remove': [] }>()

  const actions = useTemplateRef<{ activatorEl?: HTMLElement }>('actions')
  const { t } = useI18n()
  const changeable = computed(() => Boolean(props.editable && !props.infrastructure.managed))
</script>
