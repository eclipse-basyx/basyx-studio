<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- IFC: the picked element's attributes and property sets. -->
  <v-card v-if="viewer.result.value?.pickable" data-test="model-view-element">
    <v-progress-linear v-if="viewer.selecting.value" indeterminate />

    <template v-else-if="viewer.selected.value">
      <v-card-item
        :subtitle="[`#${viewer.selected.value.expressId}`, viewer.selected.value.type, viewer.selected.value.globalId].filter(Boolean).join(' · ')"
        :title="viewer.selected.value.name ?? viewer.selected.value.type"
      >
        <template #append>
          <v-btn :aria-label="t('model3d.clearSelection')" icon="mdi-close" size="small" @click="viewer.clearSelection()" />
        </template>
      </v-card-item>

      <v-card-text class="d-flex flex-wrap align-center ga-2">
        <v-text-field
          v-if="viewer.selected.value.groups.length > 0"
          v-model="query"
          clearable
          hide-details
          :label="t('model3d.searchProperties')"
          min-width="180"
          prepend-inner-icon="mdi-magnify"
        />

        <v-btn-group>
          <v-btn v-if="groups.length > 0" @click="opened = allOpen ? [] : groupIds">
            {{ t(allOpen ? 'model3d.collapseAll' : 'model3d.expandAll') }}
          </v-btn>

          <v-btn v-if="copyText" @click="copy">{{ t('model3d.copyTsv') }}</v-btn>
        </v-btn-group>

        <span v-if="copyFailed" class="text-error" role="alert">{{ t('model3d.copyFailed') }}</span>
      </v-card-text>

      <v-expansion-panels
        v-if="groups.length > 0"
        v-model="opened"
        multiple
        static
        variant="accordion"
      >
        <v-expansion-panel v-for="(group, index) in groups" :key="index" :title="groupTitle(group)" :value="index">
          <v-expansion-panel-text>
            <v-table class="bg-transparent" density="compact">
              <tbody>
                <tr v-for="(property, row) in group.properties" :key="row">
                  <td class="text-medium-emphasis text-no-wrap align-top py-1">{{ property.name }}</td>
                  <td class="text-break align-top py-1">{{ property.value }} {{ property.unit }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>

      <v-card-text v-else class="text-medium-emphasis">{{ t(query?.trim() ? 'model3d.noMatches' : 'model3d.noProperties') }}</v-card-text>
    </template>

    <v-card-text v-else class="text-medium-emphasis">{{ t('model3d.pickHint') }}</v-card-text>
  </v-card>
</template>

<script lang="ts" setup>
  import type { ModelView } from '../model-view.ts'
  import { computed, ref, watch } from 'vue'
  import { VBtn } from 'vuetify/components/VBtn'
  import { VBtnGroup } from 'vuetify/components/VBtnGroup'
  import { VCard, VCardItem, VCardText } from 'vuetify/components/VCard'
  import { VExpansionPanel, VExpansionPanels, VExpansionPanelText } from 'vuetify/components/VExpansionPanel'
  import { VProgressLinear } from 'vuetify/components/VProgressLinear'
  import { VTable } from 'vuetify/components/VTable'
  import { VTextField } from 'vuetify/components/VTextField'
  import { useFileViewerContext } from '../i18n.ts'
  import { filterProperties, groupTitle, ifcPropertiesTsv } from '../model/properties.ts'

  // The IFC element picked in the 3D view, as the 3D Models app shows it:
  // its type and GlobalId, then its property sets as label and value rows.
  const props = defineProps<{ view: ModelView }>()

  const { t, copyText } = useFileViewerContext()
  const viewer = props.view.viewer
  const query = ref<string | null>('')
  const opened = ref<number[]>([])
  const copyFailed = ref(false)
  const groups = computed(() => filterProperties(viewer.selected.value?.groups ?? [], query.value ?? ''))
  const groupIds = computed(() => groups.value.map((_, index) => index))
  const allOpen = computed(() => opened.value.length === groups.value.length)

  watch(viewer.selected, () => {
    query.value = ''
    opened.value = []
    copyFailed.value = false
  })
  watch(query, value => {
    opened.value = value?.trim() ? groupIds.value : []
  })

  async function copy () {
    const element = viewer.selected.value
    if (element && copyText) {
      copyFailed.value = false
      try {
        await copyText(ifcPropertiesTsv(element, groups.value))
      } catch {
        copyFailed.value = true
      }
    }
  }
</script>
