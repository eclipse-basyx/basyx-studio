<template>
  <component
    :is="kind === 'interfaces' ? InterfacesEditor : MappingsEditor"
    v-if="selectedId"
    :key="`${kind}:${selectedId}`"
    :client="client"
    :submodel-id="selectedId"
    @dirty="value => (dirty = value)"
  >
    <template #context>
      <v-tabs class="flex-0-0 me-4" data-test="page-tabs" :model-value="kind" @update:model-value="value => switchTo(value as Kind, null)">
        <v-tab data-test="page-interfaces" :text="t('page.interfaces')" value="interfaces" />
        <v-tab data-test="page-mappings" :text="t('page.mappings')" value="mappings" />
      </v-tabs>

      <v-select
        v-if="submodels.length > 1"
        data-test="submodel-select"
        hide-details
        :items="submodels.map(item => ({ title: item.idShort ?? item.id, value: item.id }))"
        :label="kind === 'interfaces' ? t('editor.description') : t('mapping.configuration')"
        max-width="280"
        :model-value="selectedId"
        @update:model-value="value => switchTo(kind, value)"
      />

      <v-btn
        v-if="canEdit"
        class="ms-2"
        data-test="new-submodel"
        :loading="creating"
        prepend-icon="mdi-plus"
        :text="kind === 'interfaces' ? t('editor.newDescription') : t('mapping.newConfiguration')"
        @click="create"
      />
    </template>
  </component>

  <v-layout v-else class="h-screen" data-test="editor-page">
    <v-main class="bg-background">
      <v-toolbar class="bg-surface">
        <v-toolbar-title class="flex-0-0 me-2">
          <span class="text-title-large">{{ t('editor.pageTitle') }}</span>
        </v-toolbar-title>

        <v-tabs class="flex-0-0" data-test="page-tabs" :model-value="kind" @update:model-value="value => switchTo(value as Kind, null)">
          <v-tab data-test="page-interfaces" :text="t('page.interfaces')" value="interfaces" />
          <v-tab data-test="page-mappings" :text="t('page.mappings')" value="mappings" />
        </v-tabs>
      </v-toolbar>

      <v-divider />

      <v-progress-linear v-if="loading" />

      <v-alert v-else-if="error" class="ma-6" :text="error" type="error" />

      <v-empty-state
        v-else
        data-test="no-submodel"
        :icon="kind === 'interfaces' ? 'mdi-connection' : 'mdi-transit-connection-variant'"
        size="64"
        :text="canEdit ? t(`page.${kind}NoneEdit`) : t(`page.${kind}None`)"
        :title="t(`page.${kind}NoneTitle`)"
      >
        <template v-if="canEdit" #actions>
          <v-btn-primary
            data-test="new-submodel"
            :loading="creating"
            prepend-icon="mdi-plus"
            :text="kind === 'interfaces' ? t('editor.newDescription') : t('mapping.newConfiguration')"
            @click="create"
          />
        </template>
      </v-empty-state>
    </v-main>
  </v-layout>

  <v-dialog v-model="confirmSwitch" max-width="480">
    <v-card>
      <v-card-header>
        <v-card-title>{{ t('editor.closeTitle') }}</v-card-title>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4">{{ t('page.switchText') }}</v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('editor.keepEditing')" @click="confirmSwitch = false" />
        <v-btn-primary data-test="confirm-switch" :text="t('page.discardAndSwitch')" @click="confirmed" />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { StudioClient, SubmodelSummary } from '@basyx/studio-sdk'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onMounted, ref } from 'vue'
  import { useI18n } from '../i18n'
  import { aidVersionOf } from '../model/aid'
  import { aimcVersionOf } from '../model/aimc'
  import { newAidSubmodel, newAimcSubmodel } from '../model/templates'
  import InterfacesEditor from './InterfacesEditor.vue'
  import MappingsEditor from './MappingsEditor.vue'

  type Kind = 'interfaces' | 'mappings'

  // The app's page for a shell: its Asset Interfaces Descriptions and its
  // Asset Interfaces Mapping Configurations, each in its editor, and a new
  // one where it has none yet. The tab is the module's sub-path, so links
  // and the browser's history keep it. Leaving an editor with unsaved
  // changes asks first.

  const props = defineProps<{ client: StudioClient }>()
  const { t } = useI18n()

  const kind = ref<Kind>(props.client.context.subPath.startsWith('mappings') ? 'mappings' : 'interfaces')
  const loading = ref(true)
  const creating = ref(false)
  const error = ref<string | null>(null)
  const all = ref<SubmodelSummary[]>([])
  const selectedId = ref<string | null>(null)
  const dirty = ref(false)
  const confirmSwitch = ref(false)
  const pending = ref<{ kind: Kind, id: string | null } | null>(null)

  const context = ref(props.client.context)
  props.client.onContext(value => (context.value = value))
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit')

  const submodels = computed(() => all.value.filter(item => item.status === 'available' && item.semanticId
    && (kind.value === 'interfaces' ? aidVersionOf(item.semanticId) : aimcVersionOf(item.semanticId))))

  async function load () {
    const shell = props.client.context.shell
    if (!shell) {
      error.value = t('editor.noShell')
      loading.value = false
      return
    }
    try {
      all.value = (await props.client.aas.listSubmodels(shell.id)).items
      if (!selectedId.value || !submodels.value.some(item => item.id === selectedId.value)) {
        selectedId.value = submodels.value[0]?.id ?? null
      }
    } catch (error_) {
      error.value = error_ instanceof StudioError ? error_.message : String(error_)
    } finally {
      loading.value = false
    }
  }

  /** Shows another kind or submodel; asks first while the editor has unsaved changes. */
  function switchTo (next: Kind, id: string | null) {
    if (next === kind.value && id === selectedId.value) {
      return
    }
    if (dirty.value) {
      pending.value = { kind: next, id }
      confirmSwitch.value = true
      return
    }
    apply(next, id)
  }

  function apply (next: Kind, id: string | null) {
    dirty.value = false
    if (next !== kind.value) {
      kind.value = next
      void props.client.ui.navigate(next, { history: 'push' })
    }
    selectedId.value = id ?? submodels.value[0]?.id ?? null
  }

  function confirmed () {
    confirmSwitch.value = false
    if (pending.value) {
      apply(pending.value.kind, pending.value.id)
      pending.value = null
    }
  }

  async function create () {
    const shell = props.client.context.shell
    if (!shell) {
      return
    }
    creating.value = true
    try {
      const id = `urn:uuid:${crypto.randomUUID()}`
      const submodel = kind.value === 'interfaces' ? newAidSubmodel(id) : newAimcSubmodel(id)
      const { submodelId } = await props.client.aas.createSubmodel({ submodel, shellId: shell.id })
      await load()
      selectedId.value = submodelId
    } catch (error_) {
      await props.client.ui.notify(error_ instanceof Error ? error_.message : String(error_), 'error')
    } finally {
      creating.value = false
    }
  }

  // Back and forward change the sub-path: follow it.
  props.client.onContext(value => {
    const next: Kind = value.subPath.startsWith('mappings') ? 'mappings' : 'interfaces'
    if (next !== kind.value && !dirty.value) {
      kind.value = next
      selectedId.value = submodels.value[0]?.id ?? null
    }
  })

  onMounted(load)
</script>
