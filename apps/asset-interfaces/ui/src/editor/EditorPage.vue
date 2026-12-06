<template>
  <component
    :is="kind === 'interfaces' ? InterfacesEditor : MappingsEditor"
    v-if="selectedId"
    :key="`${kind}:${selectedId}`"
    :client="client"
    :submodel-id="selectedId"
    @dirty="value => (dirty = value)"
  >
    <!-- The page's two halves at the top of the list, and the switcher of
         the shell's descriptions or configurations at its foot, as a
         project switcher; folded, icons. -->
    <template #switch="{ rail, header }">
      <v-btn-toggle
        :aria-label="t('page.label')"
        data-test="page-tabs"
        :direction="rail && !header ? 'vertical' : 'horizontal'"
        mandatory
        :model-value="kind"
        @update:model-value="value => switchTo(value as Kind, null)"
      >
        <template v-if="rail">
          <v-btn-toggle-icon
            v-tooltip="t('page.interfaces')"
            :aria-label="t('page.interfaces')"
            data-test="page-interfaces"
            :icon="icons.interfaces"
            value="interfaces"
          />

          <v-btn-toggle-icon
            v-tooltip="t('page.mappings')"
            :aria-label="t('page.mappings')"
            data-test="page-mappings"
            :icon="icons.mappings"
            value="mappings"
          />
        </template>

        <template v-else>
          <v-btn
            class="flex-grow-1"
            data-test="page-interfaces"
            :prepend-icon="icons.interfaces"
            :text="t('page.interfaces')"
            value="interfaces"
          />

          <v-btn
            class="flex-grow-1"
            data-test="page-mappings"
            :prepend-icon="icons.mappings"
            :text="t('page.mappings')"
            value="mappings"
          />
        </template>
      </v-btn-toggle>
    </template>

    <template #submodel="{ rail }">
      <v-menu>
        <template #activator="{ props: menuProps }">
          <v-btn
            v-if="rail"
            v-tooltip="selected?.idShort ?? selected?.id"
            :aria-label="t('page.submodel', { name: selected?.idShort ?? selected?.id ?? '' })"
            data-test="submodel-select"
            :icon="icons[kind]"
            :loading="creating"
            v-bind="menuProps"
          />

          <v-btn
            v-else
            v-tooltip="selected?.id"
            append-icon="mdi-menu-down"
            class="flex-grow-1 flex-shrink-1 justify-start"
            data-test="submodel-select"
            :loading="creating"
            min-width="0"
            :prepend-icon="icons[kind]"
            v-bind="menuProps"
          >
            <span class="text-truncate">{{ selected?.idShort ?? selected?.id }}</span>
          </v-btn>
        </template>

        <v-list>
          <v-list-subheader :title="kind === 'interfaces' ? t('page.descriptions') : t('page.configurations')" />

          <v-list-item
            v-for="item in submodels"
            :key="item.id"
            :active="item.id === selectedId"
            data-test="submodel-item"
            :prepend-icon="icons[kind]"
            :subtitle="item.id"
            :title="item.idShort ?? item.id"
            @click="switchTo(kind, item.id)"
          />

          <template v-if="canEdit">
            <v-divider />

            <v-list-item
              data-test="new-submodel"
              prepend-icon="mdi-plus"
              :title="kind === 'interfaces' ? t('editor.newDescription') : t('mapping.newConfiguration')"
              @click="requestCreate"
            />
          </template>
        </v-list>
      </v-menu>
    </template>
  </component>

  <v-layout v-else class="h-screen" data-test="editor-page">
    <v-app-bar>
      <v-btn-toggle
        :aria-label="t('page.label')"
        class="ms-3"
        data-test="page-tabs"
        mandatory
        :model-value="kind"
        @update:model-value="value => switchTo(value as Kind, null)"
      >
        <v-btn data-test="page-interfaces" :prepend-icon="icons.interfaces" :text="t('page.interfaces')" value="interfaces" />
        <v-btn data-test="page-mappings" :prepend-icon="icons.mappings" :text="t('page.mappings')" value="mappings" />
      </v-btn-toggle>
    </v-app-bar>

    <v-main class="bg-background">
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
  import { onStudioContext, useStudioContext } from '../context'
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
  /** What waits for the confirmation to drop unsaved changes: a switch, or a new submodel. */
  const pending = ref<{ kind: Kind, id: string | null } | { create: true } | null>(null)

  const context = useStudioContext(props.client)
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit')

  const icons: Record<Kind, string> = { interfaces: 'mdi-connection', mappings: 'mdi-transit-connection-variant' }

  const submodels = computed(() => all.value.filter(item => item.status === 'available' && item.semanticId
    && (kind.value === 'interfaces' ? aidVersionOf(item.semanticId) : aimcVersionOf(item.semanticId))))

  const selected = computed(() => submodels.value.find(item => item.id === selectedId.value))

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
    // The editor is replaced; the next one reports its own changes.
    dirty.value = false
    if (next !== kind.value) {
      kind.value = next
      void props.client.ui.navigate(next, { history: 'push' })
    }
    selectedId.value = id ?? submodels.value[0]?.id ?? null
  }

  function confirmed () {
    confirmSwitch.value = false
    const next = pending.value
    pending.value = null
    if (next && 'create' in next) {
      void create()
    } else if (next) {
      apply(next.kind, next.id)
    }
  }

  /** A new submodel replaces the editor: unsaved changes are confirmed first. */
  function requestCreate () {
    if (dirty.value) {
      pending.value = { create: true }
      confirmSwitch.value = true
      return
    }
    void create()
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
      dirty.value = false
      selectedId.value = submodelId
    } catch (error_) {
      await props.client.ui.notify(error_ instanceof Error ? error_.message : String(error_), 'error')
    } finally {
      creating.value = false
    }
  }

  // Back and forward change the sub-path: follow it. With unsaved changes the
  // tab stays and the address goes back to it, so both always agree.
  onStudioContext(props.client, value => {
    const next: Kind = value.subPath.startsWith('mappings') ? 'mappings' : 'interfaces'
    if (next === kind.value) {
      return
    }
    if (dirty.value) {
      void props.client.ui.navigate(kind.value, { history: 'replace' })
      return
    }
    dirty.value = false
    kind.value = next
    selectedId.value = submodels.value[0]?.id ?? null
  })

  onMounted(load)
</script>
