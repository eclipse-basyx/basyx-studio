<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-select
    v-model="access.mode"
    :hint="t(`admin.modeHelp.${access.mode}`)"
    :items="modes"
    :label="t('admin.securityMode')"
    persistent-hint
    @update:model-value="selectMode"
  />

  <v-alert v-if="signInDetected && access.mode === 'unsecured'" :text="t('targets.add.signInDetected')" type="warning" />
  <v-alert v-if="access.mode === 'deployment_client_credentials'" :text="t('admin.sharingNote')" type="info" />

  <template v-if="access.mode !== 'unsecured'">
    <v-text-field v-model="access.issuer" :label="t('admin.issuer')" :rules="[required, httpUrl]" @update:model-value="selectMode" />
    <v-text-field v-model="access.clientId" :label="t('admin.clientId')" :rules="[required]" @update:model-value="selectMode" />

    <v-text-field
      v-model="access.scopes"
      :hint="t('admin.scopesHint')"
      :label="t('admin.scopes')"
      persistent-hint
      @update:model-value="selectMode"
    />

    <v-text-field
      v-if="session.isDesktop"
      v-model="access.secretValue"
      :hint="t('admin.clientSecretValueHint')"
      :label="t('admin.clientSecretValue')"
      persistent-hint
      type="password"
      @update:model-value="selectMode"
    />

    <v-text-field
      v-else
      v-model="access.secretRef"
      :hint="t('admin.clientSecretRefHint')"
      :label="t('admin.clientSecretRef')"
      persistent-hint
      placeholder="env:AAS_CLIENT_SECRET"
      @update:model-value="selectMode"
    />

    <v-select
      v-if="access.mode === 'delegated_user'"
      v-model="access.loopbackHost"
      :hint="t('admin.loopbackHostHint')"
      :items="['127.0.0.1', 'localhost']"
      :label="t('admin.loopbackHost')"
      persistent-hint
      @update:model-value="selectMode"
    />
  </template>
</template>

<script lang="ts" setup>
  import type { accessFormOf } from '~/utils/infrastructure-form'
  import { securityModes } from '#shared/contract'

  defineProps<{ signInDetected?: boolean }>()
  const emit = defineEmits<{ 'mode-selected': [] }>()
  const access = defineModel<ReturnType<typeof accessFormOf>>({ required: true })
  const { t } = useI18n()
  const session = useSessionStore()
  const { required, httpUrl } = useInfrastructureRules()
  // Editing account details also confirms the suggested mode.
  function selectMode () {
    emit('mode-selected')
  }

  const modes = computed(() => securityModes.map(mode => ({
    value: mode,
    title: t(`security.${mode}`),
    // Selecting the current option emits no model update.
    props: mode === access.value.mode ? { onClick: selectMode } : undefined,
  })))
</script>
