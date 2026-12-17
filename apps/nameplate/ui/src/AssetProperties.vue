<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-expansion-panels v-if="groups.length > 0" v-model="panel" data-test="asset-specific-properties" static>
    <v-expansion-panel value="open">
      <v-expansion-panel-title data-test="asset-specific-toggle">{{ t('sections.assetSpecific') }}</v-expansion-panel-title>

      <v-expansion-panel-text>
        <div v-for="(group, index) in groups" :key="group.key">
          <v-divider v-if="index > 0" class="my-3" />

          <div class="d-flex align-center ga-1 mb-2 text-body-small text-medium-emphasis" data-test="property-group">
            <v-icon class="me-1" :icon="group.icon" size="16" />
            {{ group.title }}
            <EditMenu v-if="canEdit && group.titleField" :fields="[group.titleField]" :label="group.titleField.label" small />
          </div>

          <DetailList :rows="group.rows" />
        </div>
      </v-expansion-panel-text>
    </v-expansion-panel>
  </v-expansion-panels>
</template>

<script lang="ts" setup>
  import type { DetailGroup } from './presentation'
  import { useRowActions } from '@basyx/studio-app-kit/editing'
  import { computed } from 'vue'
  import DetailList from './DetailList.vue'
  import EditMenu from './EditMenu.vue'
  import { useI18n } from './i18n'

  // IDTA 02006's AssetSpecificProperties, collapsed in an expansion panel, as
  // the technical details of the Documents and 3D Models apps: the properties
  // of each guideline for the declaration of conformity, and any others.
  defineProps<{ groups: DetailGroup[] }>()
  const open = defineModel<boolean>('open', { default: false })

  const { t } = useI18n()
  const { canEdit } = useRowActions()
  const panel = computed({
    get: () => (open.value ? 'open' : undefined),
    set: value => {
      open.value = value === 'open'
    },
  })
</script>
