<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <template v-if="registryAndRepository">
    <v-divider />
    <div class="text-title-small">{{ t('admin.listSource') }}</div>

    <div>
      <v-btn-toggle v-model="listSource" class="d-flex" :disabled="readonly" mandatory>
        <v-btn class="flex-grow-1" :text="t('admin.listSources.registry')" value="registry" />
        <v-btn class="flex-grow-1" :text="t('admin.listSources.repository')" value="repository" />
      </v-btn-toggle>

      <div class="text-body-small text-medium-emphasis mt-2">{{ t(`admin.listSourceHelp.${listSource}`) }}</div>
    </div>
  </template>

  <template v-if="hasRegistry || hasDiscovery">
    <v-divider />
    <div class="text-title-small">{{ t('admin.sync') }}</div>

    <div>
      <v-checkbox v-if="hasRegistry" v-model="sync.serverSyncsRegistry" :label="t('admin.serverSyncsRegistry')" />
      <v-checkbox v-if="hasDiscovery" v-model="sync.serverSyncsDiscovery" :label="t('admin.serverSyncsDiscovery')" />
    </div>

    <template v-if="studioSyncs">
      <v-select
        v-model="sync.studioDefault"
        :hint="t('admin.studioDefaultHint')"
        :items="syncModeItems"
        :label="t('admin.studioDefault')"
        persistent-hint
      />

      <v-checkbox v-model="sync.userOverride" :label="t('admin.userOverride')" />
    </template>
  </template>

  <v-divider />
  <div class="text-title-small">{{ t('admin.ids') }}</div>

  <v-select
    v-model="sync.idScheme"
    :hint="t('admin.idSchemeHint')"
    :items="idSchemeItems"
    :label="t('admin.idScheme')"
    persistent-hint
  />

  <v-text-field
    v-if="sync.idScheme === 'iri'"
    v-model="sync.idPrefix"
    :label="t('admin.idPrefix')"
    maxlength="200"
    :rules="[required]"
  />
</template>

<script lang="ts" setup>
  import type { EndpointInput, InfrastructureTemplate, ListSource, SyncSettings } from '#shared/contract'
  import { serviceUrl, syncModes } from '#shared/contract'

  const props = defineProps<{ deployment: { template: InfrastructureTemplate, endpoints: EndpointInput[] }, readonly?: boolean }>()
  const listSource = defineModel<ListSource>('listSource', { required: true })
  const sync = defineModel<SyncSettings>('sync', { required: true })
  const { t } = useI18n()
  const { required } = useInfrastructureRules()
  const idSchemeItems = computed(() => [
    { value: 'iri', title: t('admin.idSchemes.iri') },
    { value: 'uuid', title: t('admin.idSchemes.uuid') },
  ])
  const syncModeItems = computed(() => syncModes.map(mode => ({ value: mode, title: t(`admin.syncModes.${mode}`) })))

  const hasRegistry = computed(() => serviceUrl(props.deployment, 'aasRegistry') !== undefined || serviceUrl(props.deployment, 'submodelRegistry') !== undefined)
  const hasDiscovery = computed(() => serviceUrl(props.deployment, 'aasDiscovery') !== undefined)
  const registryAndRepository = computed(() => serviceUrl(props.deployment, 'aasRegistry') !== undefined && serviceUrl(props.deployment, 'aasRepository') !== undefined)
  const studioSyncs = computed(() => (hasRegistry.value && !sync.value.serverSyncsRegistry) || (hasDiscovery.value && !sync.value.serverSyncsDiscovery))
</script>
