<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog
    max-width="720"
    :model-value="true"
    :persistent="!entered || creating"
    :scrim="false"
    scrollable
    @after-enter="entered = true"
    @update:model-value="emit('close')"
  >
    <v-card data-test="create-targets">
      <v-card-header class="flex-shrink-0">
        <v-card-title>{{ t('targets.title') }}</v-card-title>
        <v-card-subtitle>{{ t('targets.subtitle') }}</v-card-subtitle>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4 d-flex flex-column ga-3">
        <v-select
          v-model="submodelChoice"
          data-test="targets-submodel"
          :items="submodelItems"
          :label="t('targets.submodel')"
          :loading="loading"
        />

        <v-text-field
          v-if="submodelChoice === newSubmodel"
          v-model="newIdShort"
          data-test="targets-new-name"
          :hint="t('targets.newNameHint')"
          :label="t('targets.newName')"
          persistent-hint
        />

        <v-select
          v-else
          v-model="containerPath"
          data-test="targets-container"
          :hint="t('targets.containerHint')"
          :items="containers"
          :label="t('targets.container')"
          persistent-hint
        />

        <div class="text-title-small mt-2">{{ t('targets.properties') }}</div>

        <v-table-sheet>
          <thead>
            <tr>
              <th />
              <th>{{ t('mapping.source') }}</th>
              <th>{{ t('targets.name') }}</th>
              <th>{{ t('targets.valueType') }}</th>
            </tr>
          </thead>

          <tbody>
            <tr v-for="row in rows" :key="row.position" data-test="targets-row">
              <td class="pe-0"><v-checkbox-btn v-model="row.selected" :aria-label="row.title" /></td>

              <td class="text-body-medium">
                <div>{{ row.title }}</div>
                <div class="text-body-small text-medium-emphasis">{{ row.subtitle }}</div>
              </td>

              <td><v-text-field v-model="row.name" density="compact" hide-details :label="t('targets.name')" /></td>
              <td class="text-body-medium text-mono">{{ row.valueType }}</td>
            </tr>
          </tbody>
        </v-table-sheet>

        <v-alert density="compact" :text="t('targets.writesNow')" type="info" />
        <v-alert v-if="error" data-test="targets-error" :text="error" type="error" />
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="creating" :text="t('editor.cancel')" @click="emit('close')" />

        <v-btn-primary
          data-test="targets-create"
          :disabled="!ready"
          :loading="creating"
          :text="t('targets.create', { count: chosen.length })"
          @click="create"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { Reference } from '../model/references'
  import type { Catalog } from './catalog'
  import type { JsonObject, StudioClient, SubmodelSummary } from '@basyx/studio-sdk'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onMounted, reactive, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { aidVersionOf } from '../model/aid'
  import { aimcVersionOf } from '../model/aimc'
  import { children, clone, joinPath } from '../model/elements'
  import { referenceTo } from '../model/references'
  import { addTargetProperty } from '../model/targets'

  /** A source without a target, and the value type its target gets. */
  export interface TargetRequest {
    position: number
    name: string
    title: string
    subtitle: string
    valueType: string
  }

  // Creates a Property for each chosen source that has no target yet, in a
  // submodel of the shell (in a collection of it, or at its top) or in a new
  // submodel, and hands the new properties back to be paired. The submodel
  // is written right away, as Studio's editor applies elements; the mapping
  // itself is written with the editor's Save.

  const props = defineProps<{ client: StudioClient, catalog: Catalog, shellId: string, sources: TargetRequest[] }>()
  const emit = defineEmits<{ created: [targets: Array<{ position: number, reference: Reference, name: string }>], close: [] }>()
  const { t } = useI18n()
  const entered = ref(false)

  const newSubmodel = '__new__'
  const loading = ref(true)
  const creating = ref(false)
  const error = ref<string | null>(null)
  const submodels = ref<SubmodelSummary[]>([])
  const submodelChoice = ref<string | null>(null)
  const newIdShort = ref('OperationalData')
  const containerPath = ref('')
  const content = ref<JsonObject | null>(null)

  const rows = reactive(props.sources.map(source => ({ ...source, selected: true })))
  const chosen = computed(() => rows.filter(row => row.selected && row.name.trim()))
  const ready = computed(() => chosen.value.length > 0 && submodelChoice.value !== null && (submodelChoice.value !== newSubmodel || /^[a-z][\w-]*$/i.test(newIdShort.value.trim())))

  const submodelItems = computed(() => [
    ...submodels.value.map(item => ({ title: item.idShort ?? item.id, value: item.id })),
    { title: t('targets.newSubmodel'), value: newSubmodel },
  ])

  /** The collections of the chosen submodel, to put the properties in. */
  const containers = computed(() => {
    const list = [{ title: t('targets.top'), value: '' }]
    const walk = (element: JsonObject, path: string) => {
      for (const child of children(element)) {
        if (child.modelType === 'SubmodelElementCollection') {
          const childPath = joinPath(path, String(child.idShort))
          list.push({ title: childPath, value: childPath })
          walk(child, childPath)
        }
      }
    }
    if (content.value) {
      walk(content.value, '')
    }
    return list
  })

  watch(submodelChoice, async id => {
    containerPath.value = ''
    content.value = null
    const loaded = id && id !== newSubmodel ? await props.catalog.submodel(id) : null
    // A submodel chosen in the meantime wins.
    if (submodelChoice.value === id) {
      content.value = loaded
    }
  })

  async function create () {
    creating.value = true
    error.value = null
    try {
      const created: Array<{ position: number, reference: Reference, name: string }> = []
      let submodel: JsonObject
      if (submodelChoice.value === newSubmodel) {
        submodel = { modelType: 'Submodel', id: `urn:uuid:${crypto.randomUUID()}`, idShort: newIdShort.value.trim(), kind: 'Instance' }
        for (const row of chosen.value) {
          created.push({ position: row.position, reference: referenceTo(submodel, addTargetProperty(submodel, '', row.name.trim(), row.valueType))!, name: row.name.trim() })
        }
        await props.client.aas.createSubmodel({ submodel, shellId: props.shellId })
        props.catalog.forgetShell(props.shellId)
      } else {
        const id = submodelChoice.value!
        const snapshot = await props.client.aas.getSubmodelSnapshot(id)
        submodel = clone(snapshot.submodel)
        for (const row of chosen.value) {
          created.push({ position: row.position, reference: referenceTo(submodel, addTargetProperty(submodel, containerPath.value, row.name.trim(), row.valueType))!, name: row.name.trim() })
        }
        await props.client.aas.putSubmodel({ submodelId: id, submodel, revision: snapshot.revision })
        props.catalog.forget(id)
      }
      emit('created', created)
    } catch (error_) {
      error.value = error_ instanceof StudioError || error_ instanceof Error ? error_.message : String(error_)
    } finally {
      creating.value = false
    }
  }

  onMounted(async () => {
    try {
      const list = await props.catalog.submodelsOf(props.shellId)
      submodels.value = list.filter(item => item.status === 'available' && !(item.semanticId && (aidVersionOf(item.semanticId) || aimcVersionOf(item.semanticId))))
      submodelChoice.value = submodels.value[0]?.id ?? newSubmodel
    } finally {
      loading.value = false
    }
  })
</script>
