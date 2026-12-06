<template>
  <v-layout class="h-screen bg-surface" data-test="interfaces-editor">
    <list-drawer
      :count="model.interfaces.length"
      :current="selected ? { title: selected.title || selected.idShort, icon: selected.binding ? bindingOf(selected.binding).icon : 'mdi-help-network-outline' } : undefined"
      :folded="sheet.foldsList.value"
      :label="t('editor.interfaces')"
      :list="list"
      :tight="sheet.over.value"
    >
      <template #top="{ rail, header }">
        <!-- On the page: Interfaces and Mappings. -->
        <slot v-if="!dialog" :header="header" name="switch" :rail="rail" />

        <v-menu v-if="canEdit && !loading && !loadError">
          <template #activator="{ props: menuProps }">
            <v-btn
              v-if="rail"
              v-tooltip="t('editor.addInterface')"
              :aria-label="t('editor.addInterface')"
              data-test="add-interface"
              icon="mdi-plus"
              v-bind="menuProps"
            />

            <v-btn-secondary
              v-else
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
              @click="newInterface = binding.id"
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
      </template>

      <template #default="{ rail, query }">
        <v-list color="primary" nav>
          <v-list-subheader v-if="!rail">{{ t('editor.interfaces') }}</v-list-subheader>

          <v-list-item
            v-for="item in model.interfaces.filter(entry => matchesQuery(query, entry.title, entry.idShort, entry.base, entry.binding && bindingOf(entry.binding).label))"
            :key="item.path"
            v-tooltip="rail ? item.title || item.idShort : undefined"
            :active="item.path === selectedPath"
            :aria-label="rail ? item.title || item.idShort : undefined"
            data-test="interface-item"
            lines="two"
            :subtitle="rail ? undefined : `${item.binding ? bindingOf(item.binding).label : t('aid.unknownBinding')} · ${t('aid.propertyCount', { count: flatProperties(item.properties).length })}`"
            :title="rail ? undefined : item.title || item.idShort"
            @click="selectInterface(item.path)"
          >
            <template #prepend>
              <v-badge color="warning" dot :model-value="rail && interfaceStates.has(item.idShort)">
                <v-avatar
                  :class="rail ? undefined : 'me-3'"
                  :color="item.path === selectedPath ? 'primary' : undefined"
                  rounded="lg"
                  size="36"
                  variant="tonal"
                >
                  <v-icon :icon="item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline'" size="20" />
                </v-avatar>
              </v-badge>
            </template>

            <template v-if="!rail" #append>
              <div class="d-flex align-center ga-1">
                <v-badge
                  v-if="interfaceStates.has(item.idShort)"
                  v-tooltip="t('editor.unsaved')"
                  :aria-label="t('editor.unsaved')"
                  color="warning"
                  data-test="item-unsaved"
                  dot
                  inline
                  role="img"
                />

                <v-icon
                  v-if="severityOf.has(item.path)"
                  v-tooltip="severityOf.get(item.path) === 'error' ? t('editor.hasErrors') : t('editor.hasWarnings')"
                  aria-hidden="false"
                  :aria-label="severityOf.get(item.path) === 'error' ? t('editor.hasErrors') : t('editor.hasWarnings')"
                  :color="severityOf.get(item.path)"
                  :icon="severityOf.get(item.path) === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
                  role="img"
                  size="small"
                />
              </div>
            </template>
          </v-list-item>
        </v-list>
      </template>

      <template #foot="{ rail, header }">
        <!-- On the page: the shell's descriptions. Findings about the whole
             submodel sit here where there is no bar of the editor's own. -->
        <slot v-if="!dialog" name="submodel" :rail="rail" />

        <findings-button v-if="!bar && (!rail || header)" :findings="submodelFindings" @show="show" />
      </template>
    </list-drawer>

    <!-- The editor's own bar only where Studio shows no Save and Discard for
         it: in the full-screen dialog (with its title and a close button)
         and with an older Studio. -->
    <v-app-bar v-if="bar">
      <v-app-bar-title v-if="dialog">
        <div class="d-flex align-center ga-2">
          <span class="text-title-large text-truncate">{{ submodelName || t('aid.title') }}</span>
          <v-chip v-if="model.version" v-tooltip="t('aid.title')" :text="`AID ${model.version}`" />
        </div>
      </v-app-bar-title>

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

    <!-- The side sheet: the selected property, or the interface's
         connection or security, as Studio's details drawer shows an element. -->
    <v-navigation-drawer
      v-if="sheetOpen"
      location="end"
      :model-value="true"
      :order="sheet.over.value ? -1 : 0"
      :permanent="!sheet.over.value"
      :scrim="false"
      :temporary="sheet.over.value"
      :width="sheet.sheetWidth(420)"
      @update:model-value="closeSheet"
    >
      <property-panel
        v-if="panel && selected"
        :key="panelKey"
        :can-edit="canEdit"
        :item="selected"
        :target="panel"
        @apply="applyProperty"
        @close="panel = null"
        @dirty="value => (panelDirty = value)"
      />

      <div v-else-if="section && selected" class="d-flex flex-column h-100" data-test="section-sheet">
        <v-toolbar class="px-1 flex-shrink-0">
          <v-toolbar-title class="text-title-medium">{{ section === 'connection' ? t('editor.connection') : t('aid.security') }}</v-toolbar-title>

          <v-btn
            :aria-label="t('editor.close')"
            data-test="section-close"
            icon="mdi-close"
            size="small"
            @click="section = null"
          />
        </v-toolbar>

        <v-divider />

        <div class="flex-grow-1 overflow-y-auto">
          <connection-tab v-if="section === 'connection'" :can-edit="canEdit" :item="selected" @change="change" />
          <security-tab v-else :can-edit="canEdit" :item="selected" @change="change" />
        </div>
      </div>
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
            :states="propertyStates"
            @add="parentPath => openPanel({ mode: 'add', parentPath })"
            @change="change"
            @export="exportThingDescription"
            @import="kind => (importKind = kind)"
            @remove="removeInterface"
            @section="value => openSection(value)"
            @select="path => openPanel({ mode: 'edit', path })"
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

    <new-interface-dialog
      v-if="newInterface && draft"
      :binding="newInterface"
      :submodel="draft"
      @close="newInterface = null"
      @create="createInterface"
    />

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
  import { StudioError, unsavedChangesMax } from '@basyx/studio-sdk'
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
  import { matchesQuery, useListToggle, useSideSheet, useStudioContext, useUnsavedChanges } from '../context'
  import FindingsButton from '../FindingsButton.vue'
  import { useI18n } from '../i18n'
  import { flatProperties, readAid } from '../model/aid'
  import { addProperty, removeElement } from '../model/aid-edit'
  import { bindingOf, bindings } from '../model/bindings'
  import { clone } from '../model/elements'
  import { importThingDescription, toThingDescription } from '../model/td'
  import { validateAid } from '../model/validate'
  import { changedItems, stateByKey } from './changes'
  import ConflictDialog from './ConflictDialog.vue'
  import ConnectionTab from './ConnectionTab.vue'
  import EditorActions from './EditorActions.vue'
  import ImportDialog from './ImportDialog.vue'
  import InterfacePane from './InterfacePane.vue'
  import ListDrawer from './ListDrawer.vue'
  import NewInterfaceDialog from './NewInterfaceDialog.vue'
  import PropertyPanel from './PropertyPanel.vue'
  import SecurityTab from './SecurityTab.vue'

  // The editor of an Asset Interfaces Description, laid out as Studio's
  // pages: the interfaces in a drawer, the selected one on the page, its
  // selected property, connection or security in a side sheet. Changes go
  // to a draft; Save writes the whole submodel, based on the revision it was
  // read at, so someone else's change in between is not overwritten. Studio
  // allows the write only in its edit mode. On a shell's tab Studio shows
  // Save and Discard; in the AID view's full-screen dialog (`dialog`) the
  // editor's bar is the dialog's header, with its own.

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
  /** The interface's connection or security in the side sheet, instead of a property. */
  const section = ref<'connection' | 'security' | null>(null)
  /** The protocol of the interface the New interface dialog sets up. */
  const newInterface = ref<BindingId | null>(null)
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
  /** The editor's own bar, where Studio shows no Save and Discard for it. */
  const bar = computed(() => props.dialog === true || !context.value.unsavedControl)
  const sheetOpen = computed(() => selected.value !== undefined && (panel.value !== null || section.value !== null))
  const sheet = useSideSheet(() => sheetOpen.value)

  // What changed against the saved submodel: dots in the list, markers on
  // the rows, and what Studio lists before the user leaves.
  const savedModel = computed<AidModel>(() => saved.value ? readAid(JSON.parse(saved.value) as JsonObject) : { version: undefined, interfaces: [] })
  const interfaceChanges = computed(() => changedItems(savedModel.value.interfaces, model.value.interfaces, item => item.idShort, item => item.title || item.idShort))
  const interfaceStates = computed(() => stateByKey(interfaceChanges.value))
  const propertyStates = computed(() => {
    const before = savedModel.value.interfaces.find(item => item.idShort === selected.value?.idShort)
    return stateByKey(changedItems(flatProperties(before?.properties ?? []), flatProperties(selected.value?.properties ?? []), property => property.path, property => property.idShort))
  })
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
    section.value = null
  }

  /** Esc closes the sheet laid over the page, unless a property has unapplied edits. */
  function closeSheet () {
    if (panel.value && panelDirty.value) {
      return
    }
    panel.value = null
    section.value = null
  }

  function openPanel (target: PanelTarget) {
    section.value = null
    panel.value = target
  }

  function openSection (value: 'connection' | 'security') {
    panel.value = null
    section.value = value
  }

  /** The New interface dialog's result: the submodel with the interface set up. */
  function createInterface (submodel: JsonObject, path: string) {
    newInterface.value = null
    if (!canEdit.value) {
      return
    }
    draft.value = submodel
    version.value++
    selectInterface(path)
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

  /** Saves the draft; `false` if it was not saved, e.g. for a conflict. */
  async function save (): Promise<boolean> {
    if (!draft.value) {
      return false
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
      return true
    } catch (error) {
      if (error instanceof StudioError && error.code === 'revision_conflict') {
        conflict.value = true
      } else if (error instanceof StudioError && error.code === 'target_forbidden') {
        await props.client.ui.notify(t('editor.forbidden'), 'error')
      } else {
        await props.client.ui.notify(error instanceof Error ? error.message : String(error), 'error')
      }
      return false
    } finally {
      saving.value = false
    }
  }

  function discard () {
    draft.value = JSON.parse(saved.value) as JsonObject
    version.value++
    panel.value = null
    section.value = null
  }

  useUnsavedChanges(props.client, {
    active: () => !props.dialog && !context.value.embedded,
    changes: () => {
      if (!dirty.value) {
        return []
      }
      const changes = interfaceChanges.value.map(item => ({ title: item.title, detail: t(`changes.${item.state}`) }))
      return changes.length > 0 ? changes.slice(0, unsavedChangesMax) : [{ title: submodelName.value || t('aid.title') }]
    },
    save,
    discard,
  })

  async function reloadAfterConflict () {
    conflict.value = false
    await reload()
  }

  async function reload () {
    panel.value = null
    section.value = null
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
