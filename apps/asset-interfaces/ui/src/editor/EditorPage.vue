<template>
  <interfaces-editor v-if="selectedId" :key="selectedId" :client="client" :submodel-id="selectedId">
    <template #context>
      <v-select
        v-if="descriptions.length > 1"
        v-model="selectedId"
        data-test="description-select"
        hide-details
        :items="descriptions.map(item => ({ title: item.idShort ?? item.id, value: item.id }))"
        :label="t('editor.description')"
        max-width="280"
      />

      <v-btn
        v-if="canEdit"
        class="ms-2"
        data-test="new-description"
        :loading="creating"
        prepend-icon="mdi-plus"
        :text="t('editor.newDescription')"
        @click="create"
      />
    </template>
  </interfaces-editor>

  <v-layout v-else class="h-screen" data-test="editor-page">
    <v-main class="bg-background">
      <v-toolbar class="bg-surface">
        <v-toolbar-title>
          <span class="text-title-large">{{ t('editor.pageTitle') }}</span>
        </v-toolbar-title>
      </v-toolbar>

      <v-divider />

      <v-progress-linear v-if="loading" />

      <v-alert v-else-if="error" class="ma-6" :text="error" type="error" />

      <v-empty-state
        v-else
        data-test="no-description"
        icon="mdi-connection"
        size="64"
        :text="canEdit ? t('editor.noDescriptionEdit') : t('editor.noDescription')"
        :title="t('editor.noDescriptionTitle')"
      >
        <template v-if="canEdit" #actions>
          <v-btn-primary
            data-test="new-description"
            :loading="creating"
            prepend-icon="mdi-plus"
            :text="t('editor.newDescription')"
            @click="create"
          />
        </template>
      </v-empty-state>
    </v-main>
  </v-layout>
</template>

<script lang="ts" setup>
  import type { StudioClient, SubmodelSummary } from '@basyx/studio-sdk'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onMounted, ref } from 'vue'
  import { useI18n } from '../i18n'
  import { aidVersionOf } from '../model/aid'
  import { newAidSubmodel } from '../model/templates'
  import InterfacesEditor from './InterfacesEditor.vue'

  // The app's page for a shell: the shell's Asset Interfaces Descriptions in
  // the editor, and a new one where it has none yet. AID submodels are found
  // by their semantic ID in every version.

  const props = defineProps<{ client: StudioClient }>()
  const { t } = useI18n()

  const loading = ref(true)
  const creating = ref(false)
  const error = ref<string | null>(null)
  const descriptions = ref<SubmodelSummary[]>([])
  const selectedId = ref<string | null>(null)

  const context = ref(props.client.context)
  props.client.onContext(value => (context.value = value))
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit')

  async function load () {
    const shell = props.client.context.shell
    if (!shell) {
      error.value = t('editor.noShell')
      loading.value = false
      return
    }
    try {
      const { items } = await props.client.aas.listSubmodels(shell.id)
      descriptions.value = items.filter(item => item.status === 'available' && item.semanticId && aidVersionOf(item.semanticId))
      selectedId.value ??= descriptions.value[0]?.id ?? null
    } catch (error_) {
      error.value = error_ instanceof StudioError ? error_.message : String(error_)
    } finally {
      loading.value = false
    }
  }

  async function create () {
    const shell = props.client.context.shell
    if (!shell) {
      return
    }
    creating.value = true
    try {
      const { submodelId } = await props.client.aas.createSubmodel({ submodel: newAidSubmodel(`urn:uuid:${crypto.randomUUID()}`), shellId: shell.id })
      await load()
      selectedId.value = submodelId
    } catch (error_) {
      await props.client.ui.notify(error_ instanceof Error ? error_.message : String(error_), 'error')
    } finally {
      creating.value = false
    }
  }

  onMounted(load)
</script>
