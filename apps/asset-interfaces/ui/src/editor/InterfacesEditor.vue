<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-layout class="h-screen bg-surface" data-test="interfaces-editor">
    <list-bar
      :activator="pane?.title"
      :heading="t('editor.interfaces')"
      item-test="interface-item"
      :items="listItems"
      @select="selectInterface"
    >
      <template #start>
        <!-- On the page: Interfaces and Mappings. In the full-screen dialog:
             its title. -->
        <slot v-if="!dialog" name="switch" />

        <div v-else class="d-flex align-center ga-2 overflow-hidden">
          <span class="text-title-large text-truncate">{{ submodelName || t('aid.title') }}</span>
          <v-chip v-if="model.version" v-tooltip="t('aid.title')" :text="`AID ${model.version}`" />
        </div>

        <v-menu v-if="canEdit && !loading && !loadError">
          <template #activator="{ props: menuProps }">
            <v-btn-secondary
              v-tooltip="{ text: t('editor.addInterface'), disabled: !layout.compact.value }"
              :append-icon="layout.compact.value ? undefined : 'mdi-chevron-down'"
              :aria-label="t('editor.addInterface')"
              class="flex-shrink-0"
              data-test="add-interface"
              :icon="layout.compact.value ? 'mdi-plus' : undefined"
              :prepend-icon="layout.compact.value ? undefined : 'mdi-plus'"
              :text="layout.compact.value ? undefined : t('editor.addInterface')"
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

      <template #end>
        <!-- The shell's descriptions, and findings about the whole submodel.
             Save and Discard only where Studio shows none for the editor: in
             the full-screen dialog (with a close button) and with an older
             Studio. -->
        <slot v-if="!dialog" name="submodel" />

        <editor-actions
          v-if="bar"
          :can-edit="canEdit"
          :dialog="dialog"
          :dirty="dirty"
          :findings="submodelFindings"
          :saving="saving"
          @discard="discard"
          @save="save"
          @show="show"
        />

        <findings-button v-else :findings="submodelFindings" @show="show" />

        <v-btn
          v-if="dialog"
          :aria-label="t('editor.close')"
          data-test="close-editor"
          icon="mdi-close"
          @click="requestClose"
        />
      </template>

    </list-bar>

    <!-- The side sheet: the selected property, or the interface's
         connection or security, as Studio's details drawer shows an element. -->
    <v-navigation-drawer
      v-if="sheetOpen"
      location="end"
      :model-value="true"
      temporary
      :width="layout.sheetWidth(420)"
      @update:model-value="closeSheet"
    >
      <property-panel
        v-if="panel && selected"
        :key="panelKey"
        :can-edit="canEdit"
        :item="selected"
        :read="readState"
        :target="panel"
        @apply="applyProperty"
        @close="panel = null"
        @dirty="value => (panelDirty = value)"
        @read="requestRead"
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
          <connection-section v-if="section === 'connection'" :can-edit="canEdit" :item="selected" @change="change" />
          <security-section v-else :can-edit="canEdit" :item="selected" @change="change" />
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
            ref="pane"
            :browse="datalink && browsable(selected)"
            :can-edit="canEdit"
            :findings="findings.filter(finding => finding.path === selected!.path || finding.path.startsWith(`${selected!.path}.`))"
            :item="selected"
            :selected="panel?.mode === 'edit' ? panel.path : null"
            :states="propertyStates"
            @add="parentPath => openPanel({ mode: 'add', parentPath })"
            @browse="requestBrowse"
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

    <browse-topics-dialog
      v-if="browsing && selected?.base && selected.binding === 'mqtt'"
      :base="selected.base"
      :client="client"
      :target="browsing"
      @apply="applyBrowsed"
      @close="browsing = null"
    />

    <browse-dialog
      v-else-if="browsing && selected?.base"
      :base="selected.base"
      :client="client"
      :target="browsing"
      @apply="applyBrowsed"
      @close="browsing = null"
    />

    <import-dialog v-if="importKind" :kind="importKind" @apply="applyImport" @close="importKind = null" />

    <!-- DataLink reads and browses the stored AID: unsaved changes are saved first. -->
    <v-dialog max-width="480" :model-value="saveFirst !== null" @update:model-value="saveFirst = null">
      <v-card>
        <v-card-header>
          <v-card-title>{{ t('datalink.saveFirstTitle') }}</v-card-title>
        </v-card-header>

        <v-divider />

        <v-card-text class="pa-4">{{ saveFirst?.kind === 'browse' ? t('datalink.saveFirstBrowse') : t('datalink.saveFirstRead') }}</v-card-text>

        <v-divider />

        <v-card-actions>
          <v-spacer />
          <v-btn :text="t('editor.cancel')" @click="saveFirst = null" />

          <v-btn-primary
            v-if="saveFirst?.kind === 'browse'"
            data-test="save-and-browse"
            :loading="saving"
            :text="t('datalink.saveAndBrowse')"
            @click="saveThen(startBrowse)"
          />

          <v-btn-primary
            v-else
            data-test="save-and-read"
            :loading="saving"
            :text="t('datalink.saveAndRead')"
            @click="saveThen(read)"
          />
        </v-card-actions>
      </v-card>
    </v-dialog>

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
  import type { BrowseTarget } from '../datalink'
  import type { AidModel } from '../model/aid'
  import type { BindingId } from '../model/bindings'
  import type { ImportedProperty } from '../model/imports'
  import type { ImportKind, ImportPayload } from './ImportDialog.vue'
  import type { ListBarItem } from './ListBar.vue'
  import type { PanelTarget } from './PropertyPanel.vue'
  import type { JsonObject, StudioClient } from '@basyx/studio-sdk'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
  import { useEditorLayout, useStudioContext, useUnsavedChanges } from '../context'
  import { browsable, datalinkAvailable, problemText, readable, readOnce, secured } from '../datalink'
  import FindingsButton from '../FindingsButton.vue'
  import { useI18n } from '../i18n'
  import { flatProperties, readAid } from '../model/aid'
  import { addProperty, removeElement } from '../model/aid-edit'
  import { bindingOf, bindings } from '../model/bindings'
  import { clone } from '../model/elements'
  import { referenceTo } from '../model/references'
  import { importThingDescription, InvalidCanSignalError, toThingDescription } from '../model/td'
  import { validateAid } from '../model/validate'
  import BrowseDialog from './BrowseDialog.vue'
  import BrowseTopicsDialog from './BrowseTopicsDialog.vue'
  import { changedItems, stateByKey } from './changes'
  import ConflictDialog from './ConflictDialog.vue'
  import ConnectionSection from './ConnectionSection.vue'
  import EditorActions from './EditorActions.vue'
  import ImportDialog from './ImportDialog.vue'
  import InterfacePane from './InterfacePane.vue'
  import ListBar from './ListBar.vue'
  import NewInterfaceDialog from './NewInterfaceDialog.vue'
  import PropertyPanel from './PropertyPanel.vue'
  import SecuritySection from './SecuritySection.vue'
  import { traceText } from './test-inputs'

  // The editor of an Asset Interfaces Description: a bar on top, the
  // selected interface on the page, whose title opens the list of all of
  // them, and its selected property, connection or security in a side sheet
  // over the page. Changes go
  // to a draft; Save writes the whole submodel, based on the revision it was
  // read at, so someone else's change in between is not overwritten. Studio
  // allows the write only in its edit mode. On a shell's tab Studio shows
  // Save and Discard; in the AID view's full-screen dialog (`dialog`) the
  // editor's bar is the dialog's header, with its own.

  const props = defineProps<{ client: StudioClient, submodelId: string, dialog?: boolean }>()
  const emit = defineEmits<{ saved: [], close: [], dirty: [dirty: boolean] }>()
  const { t } = useI18n()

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
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit' && !context.value.embedded)
  /** DataLink's browse and read (ADR 0062), where one is bound and the user may edit. */
  const datalink = computed(() => canEdit.value && datalinkAvailable(context.value))
  /**
   * What is being browsed: the base, or the saved interface with its
   * security. Shallow, as a reactive proxy can not be posted to Studio.
   */
  const browsing = shallowRef<BrowseTarget | null>(null)
  /** What waits for unsaved changes to be saved; dismissing the dialog drops it. */
  const saveFirst = shallowRef<{ kind: 'read' | 'browse', path: string } | null>(null)

  /** Saves, then runs the waiting request unless the dialog was dismissed meanwhile. */
  async function saveThen (run: (path: string) => unknown) {
    const request = saveFirst.value
    if (request && await save() && saveFirst.value === request) {
      saveFirst.value = null
      await run(request.path)
    }
  }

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
  const layout = useEditorLayout()
  const pane = useTemplateRef('pane')

  // What changed against the saved submodel: dots in the list, markers on
  // the rows, and what Studio lists before the user leaves.
  const savedModel = computed<AidModel>(() => saved.value ? readAid(JSON.parse(saved.value) as JsonObject) : { version: undefined, interfaces: [] })
  const interfaceChanges = computed(() => changedItems(savedModel.value.interfaces, model.value.interfaces, item => item.idShort, item => item.title || item.idShort))
  const interfaceStates = computed(() => stateByKey(interfaceChanges.value))
  const listItems = computed(() => model.value.interfaces.map((item): ListBarItem => {
    const severity = severityOf.value.get(item.path)
    return {
      key: item.path,
      title: item.title || item.idShort,
      subtitle: `${item.binding ? bindingOf(item.binding).label : t('aid.unknownBinding')} · ${t('aid.propertyCount', { count: flatProperties(item.properties).length })}`,
      icon: item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline',
      active: item.path === selectedPath.value,
      search: [item.idShort, item.base],
      unsaved: interfaceStates.value.has(item.idShort),
      severity: severity && { level: severity, text: severity === 'error' ? t('editor.hasErrors') : t('editor.hasWarnings') },
    }
  }))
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
    dirty: () => dirty.value,
    items: () => interfaceChanges.value,
    title: () => submodelName.value || t('aid.title'),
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
    addProperties(payload.properties)
  }

  /** Adds properties to the selected interface, as imported or browsed. */
  function addProperties (properties: ImportedProperty[]) {
    const target = selected.value
    if (!target) {
      return
    }
    change(submodel => {
      for (const property of properties) {
        addProperty(submodel, target.path, property.name, property.fields, property.form)
      }
    })
  }

  function applyBrowsed (properties: ImportedProperty[]) {
    browsing.value = null
    addProperties(properties)
  }

  // Browse (ADR 0062): an interface with security by its stored version,
  // whose security and credential DataLink uses; others by their base.
  function requestBrowse () {
    const item = selected.value
    if (!item) {
      return
    }
    if (item.base && !secured(item)) {
      browsing.value = { base: item.base }
    } else if (dirty.value) {
      saveFirst.value = { kind: 'browse', path: item.path }
    } else {
      startBrowse(item.path)
    }
  }

  function startBrowse (path: string) {
    const reference = saved.value ? referenceTo(JSON.parse(saved.value) as JsonObject, path) : null
    browsing.value = reference ? { interface: reference } : null
  }

  // Read once: DataLink reads the stored property (ADR 0062).
  const reading = ref(false)
  const readResult = ref<{ path: string, ok: boolean, text: string } | null>(null)
  // A changed property may have another href: its last value no longer fits.
  watch(version, () => (readResult.value = null))
  const readState = computed(() => {
    const shown = panel.value
    const item = shown?.mode === 'edit' ? model.value.interfaces.find(entry => flatProperties(entry.properties).some(property => property.path === shown.path)) : undefined
    if (!datalink.value || shown?.mode !== 'edit' || !item || !readable(item, shown.path)) {
      return undefined
    }
    const result = readResult.value?.path === shown.path ? readResult.value : undefined
    return { loading: reading.value, result }
  })

  function requestRead () {
    if (dirty.value && panel.value?.mode === 'edit') {
      saveFirst.value = { kind: 'read', path: panel.value.path }
    } else {
      void read()
    }
  }

  async function read () {
    const path = panel.value?.mode === 'edit' ? panel.value.path : undefined
    const reference = path && saved.value ? referenceTo(JSON.parse(saved.value) as JsonObject, path) : null
    // Enter on a loading button still clicks it.
    if (!path || !reference || reading.value) {
      return
    }
    reading.value = true
    const started = version.value
    const result = await readOnce(props.client, reference)
    reading.value = false
    if (version.value !== started) {
      return
    }
    readResult.value = result.ok
      ? { path, ok: true, text: t('datalink.value', { value: traceText(result.value.value) }) }
      : { path, ok: false, text: problemText(t, 'read', result.problem) }
  }

  async function exportThingDescription (path: string) {
    const item = model.value.interfaces.find(entry => entry.path === path)
    if (!item) {
      return
    }
    try {
      await props.client.ui.saveFile(`${item.idShort}.td.jsonld`, `${JSON.stringify(toThingDescription(item), null, 2)}\n`, 'application/td+json')
    } catch (error) {
      if (error instanceof InvalidCanSignalError) {
        await props.client.ui.notify(`${error.message} · ${t('finding.canAddress')}`, 'error')
        return
      }
      await props.client.ui.notify(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
    void load()
  })
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>
