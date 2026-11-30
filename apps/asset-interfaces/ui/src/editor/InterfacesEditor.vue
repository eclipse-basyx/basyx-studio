<template>
  <v-layout class="h-screen bg-surface" data-test="interfaces-editor">
    <!-- The list, the whole height of the page; its toggle is at the start of the bar. -->
    <v-navigation-drawer :model-value="list.open.value" permanent width="300">
      <div class="d-flex flex-column h-100">
        <div v-if="canEdit && !loading && !loadError" class="px-3 pt-3">
          <v-menu>
            <template #activator="{ props: menuProps }">
              <v-btn-secondary
                append-icon="mdi-chevron-down"
                block
                data-test="add-interface"
                prepend-icon="mdi-plus"
                :text="t('editor.addInterface')"
                v-bind="menuProps"
              />
            </template>

            <v-list>
              <v-list-item
                v-for="binding in bindings"
                :key="binding.id"
                :data-test="`add-${binding.id}`"
                :prepend-icon="binding.icon"
                :title="binding.label"
                @click="addNewInterface(binding.id)"
              />

              <v-divider />

              <v-list-item
                data-test="import-td"
                prepend-icon="mdi-file-import-outline"
                :subtitle="t('import.tdSubtitle')"
                :title="t('import.td')"
                @click="importKind = 'td'"
              />
            </v-list>
          </v-menu>
        </div>

        <v-list class="flex-grow-1 overflow-y-auto" color="primary" nav>
          <v-list-subheader>{{ t('editor.interfaces') }}</v-list-subheader>

          <v-list-item
            v-for="item in model.interfaces"
            :key="item.path"
            :active="item.path === selectedPath"
            data-test="interface-item"
            lines="two"
            :subtitle="`${item.binding ? bindingOf(item.binding).label : t('aid.unknownBinding')} · ${t('aid.propertyCount', { count: flatProperties(item.properties).length })}`"
            :title="item.title || item.idShort"
            @click="selectInterface(item.path)"
          >
            <template #prepend>
              <v-avatar
                class="me-3"
                :color="item.path === selectedPath ? 'primary' : undefined"
                rounded="lg"
                size="36"
                variant="tonal"
              >
                <v-icon :icon="item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline'" size="20" />
              </v-avatar>
            </template>

            <template v-if="severityOf.has(item.path)" #append>
              <v-icon
                v-tooltip="severityOf.get(item.path) === 'error' ? t('editor.hasErrors') : t('editor.hasWarnings')"
                aria-hidden="false"
                :aria-label="severityOf.get(item.path) === 'error' ? t('editor.hasErrors') : t('editor.hasWarnings')"
                :color="severityOf.get(item.path)"
                :icon="severityOf.get(item.path) === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
                role="img"
                size="small"
              />
            </template>
          </v-list-item>
        </v-list>
      </div>
    </v-navigation-drawer>

    <!-- Right of the list. On the module's page: its title, tabs and
         switcher. Opened from the AID view without Studio's header: the
         dialog's header, with a close button. -->
    <v-app-bar>
      <!-- The list's toggle comes first, as in Studio's bar (not in #prepend,
           whose automatic margin would push the title and tabs to the middle).
           On Studio's page, Studio's bar has it instead (context.listOpen). -->
      <v-btn
        v-if="list.ownToggle.value"
        v-tooltip="t('editor.toggleList')"
        :aria-label="t('editor.toggleList')"
        class="ms-1"
        data-test="toggle-list"
        :icon="list.open.value ? listOpenIcon : listClosedIcon"
        @click="list.toggle"
      />

      <v-app-bar-title :class="dialog ? undefined : 'flex-0-0 me-4'">
        <div v-if="dialog" class="d-flex align-center ga-2">
          <span class="text-title-large text-truncate">{{ submodelName || t('aid.title') }}</span>
          <v-chip v-if="model.version" v-tooltip="t('aid.title')" :text="`AID ${model.version}`" />
        </div>

        <span v-else class="text-title-large">{{ t('editor.pageTitle') }}</span>
      </v-app-bar-title>

      <!-- On the page: the tabs and the switcher of the shell's submodels. -->
      <slot v-if="!dialog" name="context" />

      <template #append>
        <editor-actions
          :can-edit="canEdit"
          :dialog="dialog"
          :dirty="dirty"
          :findings="submodelFindings"
          :saving="saving"
          @discard="discard"
          @save="save"
          @show="show"
        />

        <v-btn
          v-if="dialog"
          :aria-label="t('editor.close')"
          class="ms-2"
          data-test="close-editor"
          icon="mdi-close"
          @click="requestClose"
        />
      </template>
    </v-app-bar>

    <!-- The selected property, as Studio's details drawer shows an element. -->
    <v-navigation-drawer v-if="panel && selected" location="end" permanent width="420">
      <property-panel
        :key="panelKey"
        :can-edit="canEdit"
        :item="selected"
        :target="panel"
        @apply="applyProperty"
        @close="panel = null"
        @dirty="value => (panelDirty = value)"
      />
    </v-navigation-drawer>

    <v-main class="bg-background">
      <div class="h-100 overflow-y-auto">
        <v-progress-linear v-if="loading" />

        <div class="pa-6 d-flex flex-column ga-4">
          <v-alert v-if="loadError" :text="loadError" type="error" />

          <v-alert
            v-if="!canEdit && !loading"
            data-test="edit-hint"
            density="compact"
            :text="t('editor.editHint')"
            type="info"
          />

          <interface-pane
            v-if="selected"
            :key="selected.path"
            :can-edit="canEdit"
            :findings="findings.filter(finding => finding.path === selected!.path || finding.path.startsWith(`${selected!.path}.`))"
            :item="selected"
            :selected="panel?.mode === 'edit' ? panel.path : null"
            @add="parentPath => (panel = { mode: 'add', parentPath })"
            @change="change"
            @export="exportThingDescription"
            @import="kind => (importKind = kind)"
            @remove="removeInterface"
            @select="path => (panel = { mode: 'edit', path })"
            @show="show"
          />

          <v-empty-state
            v-else-if="!loading && !loadError"
            data-test="no-interface"
            icon="mdi-connection"
            size="64"
            :text="canEdit ? t('editor.noInterfaceEdit') : t('editor.noInterfaceText')"
            :title="t('editor.noInterface')"
          >
            <template v-if="canEdit" #actions>
              <v-btn-primary prepend-icon="mdi-file-import-outline" :text="t('import.td')" @click="importKind = 'td'" />
            </template>
          </v-empty-state>
        </div>
      </div>
    </v-main>

    <import-dialog v-if="importKind" :kind="importKind" @apply="applyImport" @close="importKind = null" />

    <conflict-dialog v-if="conflict" @close="conflict = false" @reload="reloadAfterConflict" />

    <v-dialog v-model="confirmClose" max-width="480">
      <v-card>
        <v-card-header>
          <v-card-title>{{ t('editor.closeTitle') }}</v-card-title>
        </v-card-header>

        <v-divider />

        <v-card-text class="pa-4">{{ t('editor.closeText') }}</v-card-text>

        <v-divider />

        <v-card-actions>
          <v-spacer />
          <v-btn :text="t('editor.keepEditing')" @click="confirmClose = false" />
          <v-btn-primary data-test="confirm-close" :text="t('editor.discardAndClose')" @click="close" />
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-layout>
</template>

<script lang="ts" setup>
  import type { AidModel } from '../model/aid'
  import type { BindingId } from '../model/bindings'
  import type { ImportKind, ImportPayload } from './ImportDialog.vue'
  import type { PanelTarget } from './PropertyPanel.vue'
  import type { JsonObject, StudioClient } from '@basyx/studio-sdk'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
  import { useListToggle, useStudioContext } from '../context'
  import { useI18n } from '../i18n'
  import { listClosedIcon, listOpenIcon } from '../icons'
  import { flatProperties, readAid } from '../model/aid'
  import { addInterface, addProperty, removeElement } from '../model/aid-edit'
  import { bindingOf, bindings } from '../model/bindings'
  import { clone } from '../model/elements'
  import { importThingDescription, toThingDescription } from '../model/td'
  import { validateAid } from '../model/validate'
  import ConflictDialog from './ConflictDialog.vue'
  import EditorActions from './EditorActions.vue'
  import ImportDialog from './ImportDialog.vue'
  import InterfacePane from './InterfacePane.vue'
  import PropertyPanel from './PropertyPanel.vue'

  // The editor of an Asset Interfaces Description, laid out as Studio's
  // pages: the interfaces in a drawer, the selected one on the page, its
  // selected property in a details drawer. Changes go to a draft; Save
  // writes the whole submodel, based on the revision it was read at, so
  // someone else's change in between is not overwritten. Studio allows the
  // write only in its edit mode. In the AID view's full-screen dialog
  // (`dialog`), the editor's bar is the dialog's header.

  const props = defineProps<{ client: StudioClient, submodelId: string, dialog?: boolean }>()
  const emit = defineEmits<{ saved: [], close: [], dirty: [dirty: boolean] }>()
  const { t } = useI18n()
  /** Whether the list drawer is shown. */

  const loading = ref(true)
  const loadError = ref<string | null>(null)
  const saving = ref(false)
  /** Someone else saved the submodel since it was read. */
  const conflict = ref(false)
  const importKind = ref<ImportKind | null>(null)
  const confirmClose = ref(false)

  // Plain JSON, not a reactive proxy, so the changes work on the content
  // itself. `version` makes the model read the draft again after each change.
  const draft = shallowRef<JsonObject | null>(null)
  const saved = ref('')
  const revision = ref('')
  const version = ref(0)
  const selectedPath = ref<string | null>(null)
  const panel = ref<PanelTarget | null>(null)
  /** Bumped when a property is applied, so its panel shows the applied values. */
  const applied = ref(0)

  const context = useStudioContext(props.client)
  const list = useListToggle(context)
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit' && !context.value.embedded)

  const model = computed<AidModel>(() => {
    void version.value
    return draft.value ? readAid(draft.value) : { version: undefined, interfaces: [] }
  })
  const findings = computed(() => draft.value ? validateAid(model.value) : [])
  /** The worst finding of each interface, for its marker in the list. */
  const severityOf = computed(() => {
    const map = new Map<string, 'error' | 'warning'>()
    for (const finding of findings.value) {
      const path = finding.path.split('.', 1)[0]!
      if (path && map.get(path) !== 'error') {
        map.set(path, finding.severity)
      }
    }
    return map
  })
  /** Findings about the whole submodel, for the bar; the others are in each interface's header. */
  const submodelFindings = computed(() => findings.value.filter(finding => !model.value.interfaces.some(item => finding.path === item.path || finding.path.startsWith(`${item.path}.`))))
  const dirty = computed(() => {
    void version.value
    return draft.value !== null && JSON.stringify(draft.value) !== saved.value
  })
  const selected = computed(() => model.value.interfaces.find(item => item.path === selectedPath.value))
  const submodelName = computed(() => String(draft.value?.idShort ?? ''))
  const panelKey = computed(() => `${JSON.stringify(panel.value)}#${applied.value}`)

  watch(() => model.value.interfaces.map(item => item.path), paths => {
    if (!selectedPath.value || !paths.includes(selectedPath.value)) {
      selectedPath.value = paths[0] ?? null
      panel.value = null
    }
  })

  /** Changes in the property panel that Apply has not taken into the draft yet. */
  const panelDirty = ref(false)
  /** What closing or switching would lose: the draft, or the panel's changes. */
  const unsaved = computed(() => dirty.value || panelDirty.value)
  watch([panelKey, () => panel.value !== null && selected.value !== undefined], () => (panelDirty.value = false))

  watch(unsaved, value => emit('dirty', value))

  /** Runs a change on the draft and reads the model again. */
  function change (apply: (submodel: JsonObject) => void) {
    if (!draft.value || !canEdit.value) {
      return
    }
    apply(draft.value)
    version.value++
    // A property that is gone has nothing to show.
    const shown = panel.value
    if (shown?.mode === 'edit' && !flatProperties(selected.value?.properties ?? []).some(property => property.path === shown.path)) {
      panel.value = null
    }
  }

  function selectInterface (path: string) {
    selectedPath.value = path
    panel.value = null
  }

  function applyProperty (apply: (submodel: JsonObject) => string) {
    let path = ''
    change(submodel => {
      path = apply(submodel)
    })
    if (path) {
      panel.value = { mode: 'edit', path }
      applied.value++
    }
  }

  /** Shows what a finding is about: its interface, and its property if it has one. */
  function show (path: string) {
    const interfacePath = path.split('.', 1)[0]
    if (!interfacePath || !model.value.interfaces.some(item => item.path === interfacePath)) {
      return
    }
    selectedPath.value = interfacePath
    const property = flatProperties(selected.value?.properties ?? [])
      .toSorted((a, b) => b.path.length - a.path.length)
      .find(entry => path === entry.path || path.startsWith(`${entry.path}.`))
    panel.value = property ? { mode: 'edit', path: property.path } : null
  }

  async function load () {
    loading.value = true
    loadError.value = null
    try {
      const snapshot = await props.client.aas.getSubmodelSnapshot(props.submodelId)
      draft.value = clone(snapshot.submodel)
      saved.value = JSON.stringify(snapshot.submodel)
      revision.value = snapshot.revision
      version.value++
    } catch (error) {
      loadError.value = error instanceof StudioError ? error.message : String(error)
    } finally {
      loading.value = false
    }
  }

  async function save () {
    if (!draft.value) {
      return
    }
    saving.value = true
    try {
      // What is sent is what counts as saved: edits made while it is on its way stay unsaved.
      const sent = clone(draft.value)
      const snapshot = await props.client.aas.putSubmodel({ submodelId: props.submodelId, submodel: sent, revision: revision.value })
      saved.value = JSON.stringify(sent)
      revision.value = snapshot.revision
      version.value++
      await props.client.ui.notify(t('editor.saved'), 'success')
      emit('saved')
    } catch (error) {
      if (error instanceof StudioError && error.code === 'revision_conflict') {
        conflict.value = true
      } else if (error instanceof StudioError && error.code === 'target_forbidden') {
        await props.client.ui.notify(t('editor.forbidden'), 'error')
      } else {
        await props.client.ui.notify(error instanceof Error ? error.message : String(error), 'error')
      }
    } finally {
      saving.value = false
    }
  }

  function discard () {
    draft.value = JSON.parse(saved.value) as JsonObject
    version.value++
    panel.value = null
  }

  async function reloadAfterConflict () {
    conflict.value = false
    await reload()
  }

  async function reload () {
    panel.value = null
    await load()
  }

  function requestClose () {
    if (unsaved.value) {
      confirmClose.value = true
    } else {
      close()
    }
  }

  function close () {
    confirmClose.value = false
    emit('close')
  }

  /** Escape closes the dialog, as Studio's dialogs do, unless a menu or dialog of the editor is open (a tooltip is not). */
  function onKeydown (event: KeyboardEvent) {
    if (props.dialog && event.key === 'Escape' && !document.querySelector('.v-overlay--active:not(.v-tooltip)')) {
      requestClose()
    }
  }

  function addNewInterface (binding: BindingId) {
    let path = ''
    change(submodel => {
      path = addInterface(submodel, binding, t('editor.newInterfaceTitle', { protocol: bindingOf(binding).label }))
    })
    if (path) {
      selectInterface(path)
    }
  }

  function removeInterface (path: string) {
    change(submodel => removeElement(submodel, path))
  }

  function applyImport (payload: ImportPayload) {
    importKind.value = null
    if (payload.kind === 'td') {
      let created: string[] = []
      change(submodel => {
        const result = importThingDescription(submodel, payload.td)
        created = result.interfaces
        if (result.notes.length > 0) {
          void props.client.ui.notify(result.notes.map(note => t(`import.note.${note.code}`, note.params)).join(' '), 'warning')
        }
      })
      if (created[0]) {
        selectInterface(created[0])
      }
      return
    }
    const target = selected.value
    if (!target) {
      return
    }
    change(submodel => {
      for (const property of payload.properties) {
        addProperty(submodel, target.path, property.name, property.fields, property.form)
      }
    })
  }

  async function exportThingDescription (path: string) {
    const item = model.value.interfaces.find(entry => entry.path === path)
    if (!item) {
      return
    }
    try {
      await props.client.ui.saveFile(`${item.idShort}.td.jsonld`, `${JSON.stringify(toThingDescription(item), null, 2)}\n`, 'application/td+json')
    } catch (error) {
      await props.client.ui.notify(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
    void load()
  })
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>
