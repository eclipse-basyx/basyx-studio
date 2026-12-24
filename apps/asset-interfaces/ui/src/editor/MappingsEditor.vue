<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-layout class="h-screen bg-surface" data-test="mappings-editor">
    <list-bar
      :activator="pane?.title"
      :heading="t('mapping.mappings')"
      item-test="mapping-item"
      :items="listItems"
      @contextmenu="(event, key) => openListMenu(event, Number(key))"
      @select="key => selectMapping(Number(key))"
    >
      <template #start>
        <!-- On the page: Interfaces and Mappings. In the full-screen dialog:
             its title. -->
        <slot v-if="!dialog" name="switch" />

        <div v-else class="d-flex align-center ga-2 overflow-hidden">
          <span class="text-title-large text-truncate">{{ submodelName || t('aimc.title') }}</span>
          <v-chip v-if="model.version" v-tooltip="t('aimc.title')" :text="`AIMC ${model.version}`" />
        </div>

        <v-btn-secondary
          v-if="canEditMappings"
          v-tooltip="{ text: t('mapping.add'), disabled: !layout.compact.value }"
          :aria-label="t('mapping.add')"
          class="flex-shrink-0"
          data-test="add-mapping"
          :icon="layout.compact.value ? 'mdi-plus' : undefined"
          :prepend-icon="layout.compact.value ? undefined : 'mdi-plus'"
          :text="layout.compact.value ? undefined : t('mapping.add')"
          @click="addMapping"
        />
      </template>

      <template #end>
        <!-- The shell's configurations, the Node-RED export of all mappings,
             and findings about the whole submodel. Save and Discard only
             where Studio shows none for the editor: in the full-screen dialog
             (with a close button) and with an older Studio. -->
        <slot v-if="!dialog" name="submodel" />

        <v-btn
          v-tooltip="t('nodeRed.title')"
          :aria-label="t('nodeRed.title')"
          class="flex-shrink-0"
          data-test="export-node-red"
          :disabled="loading || model.configurations.length === 0"
          prepend-icon="mdi-export-variant"
          :text="layout.compact.value ? undefined : t('nodeRed.button')"
          @click="nodeRed = true"
        />

        <editor-actions
          v-if="bar"
          :can-edit="canEdit"
          :dialog="dialog"
          :dirty="dirty"
          :findings="submodelFindings"
          :hint="t('editor.editHintMappings')"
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

    <!-- A mapping's actions at the pointer, as on Studio's lists -->
    <v-menu v-model="listMenuOpen" :target="listMenuAt">
      <v-list>
        <v-list-item data-test="list-duplicate-mapping" prepend-icon="mdi-content-copy" :title="t('mapping.duplicate')" @click="duplicateMapping" />

        <v-list-item
          v-if="selectedConfiguration?.transformation !== undefined"
          data-test="list-remove-transformation"
          prepend-icon="mdi-equal"
          :subtitle="t('mapping.removeTransformationHint')"
          :title="t('mapping.removeTransformation')"
          @click="change(submodel => setTransformation(submodel, selectedIndex, undefined))"
        />

        <v-divider />

        <v-list-item
          base-color="error"
          data-test="list-remove-mapping"
          prepend-icon="mdi-delete-outline"
          :title="t('mapping.remove')"
          @click="removeMapping"
        />
      </v-list>
    </v-menu>

    <!-- What is selected in the graph, as Studio's details drawer shows an element. -->
    <v-navigation-drawer
      v-if="selectedConfiguration && selection"
      location="end"
      :model-value="true"
      temporary
      :width="layout.sheetWidth(400)"
      @update:model-value="selection = null"
    >
      <transformation-test
        v-if="selection === 'transformation' && selectedConfiguration.transformation !== undefined"
        :key="selectedConfiguration.path"
        :configuration="selectedConfiguration"
        :resolve="resolve"
        @close="selection = null"
      />

      <flow-panel
        v-else-if="selectedFlow && /^(node|wire):/.test(selection)"
        :key="`${selectedIndex}:${selection}`"
        :can-edit="canEditMappings"
        :graph="selectedFlow"
        :selection="selection"
        :source-ids="selectedConfiguration.sources.map(source => source.sourceId).filter(Boolean)"
        @close="selection = null"
        @select="id => (selection = id)"
        @update="setFlow"
      />

      <mapping-panel
        v-else
        :key="`${selectedIndex}:${selection}`"
        :can-edit="canEditMappings"
        :configuration="selectedConfiguration"
        :resolve="resolve"
        :selection="selection"
        :suggest="sinkKind === 'device' ? () => [] : suggest"
        @close="selection = null"
        @connect="(source, sink) => change(submodel => connect(submodel, selectedIndex, source, sink))"
        @disconnect="sink => change(submodel => disconnect(submodel, selectedIndex, sink))"
        @insert="insertOnPairLine"
        @move="moveSelectedSink"
        @pick="(kind, position) => (picker = { kind, position })"
        @polling="(position, seconds) => change(submodel => setSourcePolling(submodel, selectedIndex, position, seconds))"
        @remove="removeEndpoint"
        @rename="(kind, position, name) => change(submodel => renameId(submodel, selectedIndex, kind === 'source' ? 'Sources' : 'Sinks', position, name))"
        @suggest="addSuggested"
      />
    </v-navigation-drawer>

    <v-main class="bg-background">
      <div class="h-100 d-flex flex-column">
        <v-progress-linear v-if="loading" />

        <div v-if="loadError || (!canEdit && !loading) || (version1 && canEdit)" class="pa-4 pb-0 d-flex flex-column ga-3">
          <v-alert v-if="loadError" :text="loadError" type="error" />

          <v-alert
            v-if="!canEdit && !loading"
            data-test="edit-hint"
            density="compact"
            :text="t('editor.editHintMappings')"
            type="info"
          />

          <!-- AIMC 1.0 is read-only until converted. -->
          <v-alert v-if="version1 && canEdit" :text="t('mapping.version1Text')" type="warning">
            <template #append>
              <v-btn-secondary data-test="convert" prepend-icon="mdi-update" :text="t('mapping.convert')" @click="convert" />
            </template>
          </v-alert>
        </div>

        <!-- The mapping fills the page: its header, its controls, and the
             graph edge to edge below them. -->
        <mapping-pane
          v-if="selectedConfiguration"
          :key="selectedConfiguration.path"
          ref="pane"
          :can-edit="canEditMappings"
          class="flex-grow-1"
          :configuration="selectedConfiguration"
          :findings="findings.filter(finding => finding.path === selectedConfiguration!.path || finding.path.startsWith(`${selectedConfiguration!.path}.`))"
          :live="datalink ? { running, result: live?.path === selectedConfiguration.path ? live.result : undefined } : undefined"
          :resolve="resolve"
          :selection="selection"
          :status="dirty ? undefined : status"
          @add-pair="picker = { kind: 'source', position: null, pair: true }"
          @connect="(source, sink) => change(submodel => connect(submodel, selectedIndex, source, sink))"
          @create-targets="createTargets = true"
          @default-polling="seconds => change(submodel => setDefaultPolling(submodel, selectedIndex, seconds))"
          @disconnect="sink => change(submodel => disconnect(submodel, selectedIndex, sink))"
          @duplicate="duplicateMapping"
          @ordered="ordered => change(submodel => setOrdered(submodel, selectedIndex, ordered))"
          @pick-many="kind => (picker = { kind, position: null })"
          @remove="removeMapping"
          @run-live="runLive"
          @select="id => (selection = id)"
          @show="show"
          @transformation="script => change(submodel => setTransformation(submodel, selectedIndex, script))"
        />

        <v-empty-state
          v-else-if="!loading && !loadError"
          data-test="no-mapping"
          icon="mdi-transit-connection-variant"
          size="64"
          :text="canEditMappings ? t('mapping.noneEdit') : t('mapping.noneText')"
          :title="t('mapping.none')"
        >
          <template v-if="canEditMappings" #actions>
            <v-btn-primary prepend-icon="mdi-plus" :text="t('mapping.add')" @click="addMapping" />
          </template>
        </v-empty-state>
      </div>
    </v-main>

    <element-picker
      v-if="picker"
      :catalog="catalog"
      :existing="picker.kind === 'source' ? (selectedConfiguration?.sources ?? []).map(source => source.reference) : (selectedConfiguration?.sinks ?? []).map(sink => sink.reference)"
      :mode="picker.kind === 'source' ? 'source' : 'target'"
      :multiple="picker.position === null && !picker.pair"
      :repeat="picker.kind === 'sink' && sinkKind === 'device' && selectedConfiguration?.ordered === true"
      :shell-id="client.context.shell?.id ?? null"
      :targets="sinkKind"
      :title="picker.pair ? (picker.kind === 'source' ? t('mapping.pairSourceStep') : t('mapping.pairTargetStep')) : undefined"
      @close="picker = null"
      @pick="applyPicked"
    />

    <create-targets-dialog
      v-if="createTargets && selectedConfiguration && client.context.shell"
      :catalog="catalog"
      :client="client"
      :shell-id="client.context.shell.id"
      :sources="targetRequests"
      @close="createTargets = false"
      @created="applyCreatedTargets"
    />

    <node-red-dialog
      v-if="nodeRed"
      :client="client"
      :model="model"
      :name="submodelName"
      :resolve="resolve"
      @close="nodeRed = false"
    />

    <conflict-dialog v-if="conflict" @close="conflict = false" @reload="reloadAfterConflict" />

    <v-dialog v-model="confirmClose" max-width="480">
      <v-card>
        <v-card-header>
          <v-card-title>{{ t('editor.closeTitle') }}</v-card-title>
        </v-card-header>

        <v-divider />

        <v-card-text class="pa-4">{{ t('mapping.closeText') }}</v-card-text>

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
  import type { AimcModel, MappingConfiguration } from '../model/aimc'
  import type { Block, FlowGraph } from '../model/flow'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { TargetCandidate } from '../model/targets'
  import type { TargetRequest } from './CreateTargetsDialog.vue'
  import type { PickedElement } from './ElementPicker.vue'
  import type { ListBarItem } from './ListBar.vue'
  import type { LiveRun } from './MappingPane.vue'
  import type { JsonObject, StudioClient } from '@basyx/studio-sdk'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
  import { useAutoRefresh, useEditorLayout, useStudioContext, useUnsavedChanges } from '../context'
  import { datalinkAvailable, dryRun, problemText, useMappingStatus } from '../datalink'
  import FindingsButton from '../FindingsButton.vue'
  import { useI18n } from '../i18n'
  import { aidVersionOf } from '../model/aid'
  import { aimcVersionOf, fillBlobValues, readAimc } from '../model/aimc'
  import { addConfiguration, addSink, addSource, connect, convertInPlace, disconnect, duplicateConfiguration, isAimcV1, moveSink, removeConfiguration, removeSink, removeSource, renameId, setDefaultPolling, setOrdered, setReference, setSourcePolling, setTransformation } from '../model/aimc-edit'
  import { bindingOf } from '../model/bindings'
  import { clone } from '../model/elements'
  import { blocksOf, compileFlow } from '../model/flow-lua'
  import { elementAt, referenceTo } from '../model/references'
  import { resolvedFor, resolveReferences, valueSubmodels } from '../model/resolve'
  import { suggestTargets, valueElements, valueTypeFor } from '../model/targets'
  import { targetKind, validateAimcResolved } from '../model/validate'
  import { insertOnPair } from './blocks'
  import { createCatalog } from './catalog'
  import { changedItems, stateByKey } from './changes'
  import ConflictDialog from './ConflictDialog.vue'
  import CreateTargetsDialog from './CreateTargetsDialog.vue'
  import EditorActions from './EditorActions.vue'
  import ElementPicker from './ElementPicker.vue'
  import FlowPanel from './FlowPanel.vue'
  import ListBar from './ListBar.vue'
  import MappingPane from './MappingPane.vue'
  import MappingPanel from './MappingPanel.vue'
  import NodeRedDialog from './NodeRedDialog.vue'
  import { describeEndpoint } from './presentation'
  import { keepTestInputsOf } from './test-inputs'
  import TransformationTest from './TransformationTest.vue'

  // The editor of an Asset Interfaces Mapping Configuration, laid out as the
  // interfaces editor: a bar on top, the selected mapping on the page as a
  // graph or table, whose title opens the list of all of them, and the
  // selected source, target or pair in a side sheet over the page. Sources and targets come from the element picker, from
  // suggestions by name, or are created as new properties. Changes go to a
  // draft that Save writes based on the revision it was read at. AIMC 1.0 is
  // converted to 2.0 before it can be changed.

  const props = defineProps<{ client: StudioClient, submodelId: string, dialog?: boolean }>()
  keepTestInputsOf(props.submodelId)
  const emit = defineEmits<{ saved: [], close: [], dirty: [dirty: boolean] }>()
  const { t } = useI18n()

  const catalog = createCatalog(props.client)
  const loading = ref(true)
  const loadError = ref<string | null>(null)
  const saving = ref(false)
  /** Someone else saved the submodel since it was read. */
  const conflict = ref(false)
  const confirmClose = ref(false)
  const createTargets = ref(false)
  const nodeRed = ref(false)
  /**
   * The element picker: adding sources or targets (`position` null),
   * changing one (`position`), or a pair, first its source, then its target
   * (`pair`, with the source picked first in `source`).
   */
  const picker = ref<{ kind: 'source' | 'sink', position: number | null, pair?: boolean, source?: PickedElement } | null>(null)

  // Plain JSON, as in the interfaces editor: `version` makes the model read it again.
  const draft = shallowRef<JsonObject | null>(null)
  const saved = ref('')
  const revision = ref('')
  const version = ref(0)
  const selectedIndex = ref(0)
  const selection = ref<string | null>(null)
  const resolved = ref(new Map<string, Resolved>())
  /** Elements of the shell's other submodels that can take a value, for suggestions. */
  const candidates = ref<TargetCandidate[]>([])

  const context = useStudioContext(props.client)
  /** The editor's own bar, where Studio shows no Save and Discard for it. */
  const bar = computed(() => props.dialog === true || !context.value.unsavedControl)
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit' && !context.value.embedded)

  const model = computed<AimcModel>(() => {
    void version.value
    return draft.value ? readAimc(draft.value) : { version: undefined, configurations: [] }
  })
  const version1 = computed(() => {
    void version.value
    return draft.value !== null && isAimcV1(draft.value)
  })
  const canEditMappings = computed(() => canEdit.value && !version1.value)
  /** Run with live data through DataLink (ADR 0062), where one is bound; AIMC 2.0 only. */
  const datalink = computed(() => canEditMappings.value && datalinkAvailable(context.value))
  /**
   * DataLink's status of the saved mappings, where one is bound (ADR 0064).
   * It is by index, so the editor shows it only without unsaved changes,
   * which may move mappings to other indexes.
   */
  const { status, clear: clearStatus } = useMappingStatus(props.client, context, props.submodelId)
  const selectedConfiguration = computed<MappingConfiguration | undefined>(() => model.value.configurations[selectedIndex.value])
  // After Discard, a reload or a removal, the selection stays on a mapping that exists.
  watch(() => model.value.configurations.length, count => {
    if (selectedIndex.value >= count) {
      selectedIndex.value = Math.max(0, count - 1)
      selection.value = null
    }
  })
  const submodelName = computed(() => String(draft.value?.idShort ?? ''))
  const layout = useEditorLayout()
  const pane = useTemplateRef('pane')

  // What changed against the saved submodel, by mapping: dots in the list
  // and what Studio lists before the user leaves.
  const mappingChanges = computed(() => {
    const before = saved.value ? readAimc(JSON.parse(saved.value) as JsonObject).configurations : []
    return changedItems(before, model.value.configurations, configuration => String(configuration.index), configuration => t('aimc.mapping', { number: configuration.index + 1 }))
  })
  const mappingStates = computed(() => stateByKey(mappingChanges.value))

  function resolve (reference: Reference | null): Resolved {
    return resolvedFor(resolved.value, reference)
  }

  const findings = computed(() => draft.value ? validateAimcResolved(model.value, resolve) : [])
  /** The worst finding of each mapping, for its marker in the list. */
  const severityOf = computed(() => {
    const map = new Map<number, 'error' | 'warning'>()
    for (const finding of findings.value) {
      const index = /^MappingConfigurations\[(\d+)\]/.exec(finding.path)?.[1]
      if (index !== undefined && map.get(Number(index)) !== 'error') {
        map.set(Number(index), finding.severity)
      }
    }
    return map
  })
  /** Findings about the whole submodel, for the bar; the others are in each mapping's header. */
  const submodelFindings = computed(() => findings.value.filter(finding => !finding.path.startsWith('MappingConfigurations[')))
  const dirty = computed(() => {
    void version.value
    return draft.value !== null && JSON.stringify(draft.value) !== saved.value
  })

  const listItems = computed(() => model.value.configurations.map((configuration): ListBarItem => {
    const severity = severityOf.value.get(configuration.index)
    return {
      key: String(configuration.index),
      title: t('aimc.mapping', { number: configuration.index + 1 }),
      subtitle: listSubtitle(configuration),
      icon: configuration.transformation === undefined ? 'mdi-transit-connection-variant' : 'mdi-language-lua',
      active: configuration.index === selectedIndex.value,
      unsaved: mappingStates.value.has(String(configuration.index)),
      severity: severity && { level: severity, text: severity === 'error' ? t('mapping.hasErrors') : t('mapping.hasWarnings') },
    }
  }))

  function listSubtitle (configuration: MappingConfiguration): string {
    const protocols = new Set(configuration.sources.map(source => resolve(source.reference).aid?.item.binding).filter(Boolean).map(binding => bindingOf(binding!).label))
    return [t('aimc.flow', { sources: configuration.sources.length, sinks: configuration.sinks.length }), configuration.transformation === undefined ? undefined : t('aimc.lua'), ...protocols].filter(Boolean).join(' · ')
  }

  /** Counts reads of the references, so a slower earlier one does not win. */
  let resolving = 0

  /** Reads what the draft's references point to; each submodel once. */
  async function refreshResolved () {
    const run = ++resolving
    const references = model.value.configurations.flatMap(configuration => [...configuration.sources.map(source => source.reference), ...configuration.sinks.map(sink => sink.reference)])
    const map = await resolveReferences(references, id => catalog.submodel(id))
    if (run === resolving) {
      resolved.value = map
    }
  }

  watch(version, () => void refreshResolved())

  // Studio's auto-refresh: the values of sources and targets are read again,
  // the draft and the AIDs are not (ADR 0061).
  useAutoRefresh(context, async () => {
    await Promise.all([...valueSubmodels(resolved.value)].map(async ([id, paths]) => catalog.refresh(id, paths)))
    await refreshResolved()
  })

  watch(dirty, value => emit('dirty', value))

  // Run with live data: DataLink reads each source once, runs the mapping as
  // the editor holds it and answers what each target would get, writing
  // nothing. One run per click, never on auto-refresh; a change to the draft
  // drops the outcome, which no longer fits it. DataLink reads the stored
  // AID: the page holds one editor at a time and asks before it leaves an
  // AID with unsaved changes, so the AID here is always the stored one.
  const live = shallowRef<{ path: string, result: LiveRun } | null>(null)
  const running = ref(false)
  watch(version, () => (live.value = null))

  /** `values` of the AAS sources, for a mapping that writes to assets (ADR 0064). */
  async function runLive (values?: Record<string, unknown>) {
    const configuration = selectedConfiguration.value
    const element = configuration && draft.value ? elementAt(draft.value, configuration.path) : undefined
    if (!configuration || !element || running.value) {
      return
    }
    running.value = true
    const sent = version.value
    const result = await dryRun(props.client, clone(element), values)
    running.value = false
    if (version.value !== sent) {
      return
    }
    live.value = { path: configuration.path, result: result.ok ? { run: result.value } : { problem: problemText(t, 'dryRun', result.problem) } }
  }

  /** Runs a change on the draft and reads the model again. */
  function change (apply: (submodel: JsonObject) => void) {
    if (!draft.value || !canEditMappings.value) {
      return
    }
    apply(draft.value)
    version.value++
  }

  /** The selected mapping's blocks, while the code is theirs. */
  const selectedFlow = computed(() => blocksOf(selectedConfiguration.value?.transformation))

  function setFlow (graph: FlowGraph) {
    change(submodel => setTransformation(submodel, selectedIndex.value, compileFlow(graph)))
  }

  /** A block on a pair's line: the pairs become blocks, with the new block between the pair's source and target. */
  function insertOnPairLine (block: Block) {
    const configuration = selectedConfiguration.value
    const inserted = configuration && selection.value ? insertOnPair(configuration, selection.value, block) : undefined
    if (inserted) {
      setFlow(inserted.graph)
      selection.value = `node:${inserted.id}`
    }
  }

  function selectMapping (index: number) {
    selectedIndex.value = index
    selection.value = null
  }

  function addMapping () {
    let index = 0
    change(submodel => {
      index = addConfiguration(submodel)
    })
    selectMapping(index)
  }

  function duplicateMapping () {
    let index = 0
    change(submodel => {
      index = duplicateConfiguration(submodel, selectedIndex.value)
    })
    selectMapping(index)
  }

  const listMenuOpen = ref(false)
  const listMenuAt = ref<[number, number]>([0, 0])

  function openListMenu (event: MouseEvent, index: number) {
    if (!canEditMappings.value) {
      return
    }
    event.preventDefault()
    selectMapping(index)
    listMenuAt.value = [event.clientX, event.clientY]
    listMenuOpen.value = true
  }

  function removeMapping () {
    change(submodel => removeConfiguration(submodel, selectedIndex.value))
    selectMapping(Math.max(0, Math.min(selectedIndex.value, model.value.configurations.length - 1)))
  }

  /** Once a mapping has a sink, the picker offers targets of its kind only: AAS elements or AID properties (ADR 0064). */
  const sinkKind = computed(() => selectedConfiguration.value && targetKind(selectedConfiguration.value, resolve, picker.value?.position ?? undefined))

  function moveSelectedSink (from: number, to: number) {
    change(submodel => moveSink(submodel, selectedIndex.value, from, to))
    selection.value = `sink:${to}`
  }

  function removeEndpoint (kind: 'source' | 'sink', position: number) {
    change(submodel => (kind === 'source' ? removeSource(submodel, selectedIndex.value, position) : removeSink(submodel, selectedIndex.value, position)))
    selection.value = null
  }

  function applyPicked (elements: PickedElement[]) {
    const target = picker.value
    picker.value = null
    if (!target) {
      return
    }
    // A pair: the source first, then its target; nothing changes until both are picked.
    if (target.pair && elements[0]) {
      if (target.kind === 'source') {
        picker.value = { kind: 'sink', position: null, pair: true, source: elements[0] }
        return
      }
      const source = target.source!
      change(submodel => {
        addSource(submodel, selectedIndex.value, source.reference, source.name)
        addSink(submodel, selectedIndex.value, elements[0]!.reference, elements[0]!.name)
        const mapping = readAimc(submodel).configurations[selectedIndex.value]!
        connect(submodel, selectedIndex.value, mapping.sources.length - 1, mapping.sinks.length - 1)
      })
      selection.value = `source:${(selectedConfiguration.value?.sources.length ?? 1) - 1}`
      return
    }
    if (target.position !== null && elements[0]) {
      change(submodel => setReference(submodel, selectedIndex.value, target.kind === 'source' ? 'Sources' : 'Sinks', target.position!, elements[0]!.reference))
      return
    }
    change(submodel => {
      for (const element of elements) {
        if (target.kind === 'source') {
          addSource(submodel, selectedIndex.value, element.reference, element.name)
        } else {
          addSink(submodel, selectedIndex.value, element.reference, element.name)
        }
      }
    })
  }

  /** Adds a suggested target and pairs it with the source. */
  function addSuggested (sourcePosition: number, candidate: TargetCandidate) {
    const reference = referenceToCandidate(candidate)
    if (!reference) {
      return
    }
    change(submodel => {
      addSink(submodel, selectedIndex.value, reference, String(candidate.element.idShort ?? 'target'))
      const sinks = readAimc(submodel).configurations[selectedIndex.value]!.sinks
      connect(submodel, selectedIndex.value, sourcePosition, sinks.length - 1)
    })
    selection.value = `source:${sourcePosition}`
  }

  /** The submodels read for suggestions, by ID, to build references with model types. */
  const suggestionSubmodels = new Map<string, JsonObject>()

  function referenceToCandidate (candidate: TargetCandidate): Reference | null {
    const submodel = suggestionSubmodels.get(candidate.submodelId)
    return submodel ? referenceTo(submodel, candidate.path) : null
  }

  function suggest (name: string): TargetCandidate[] {
    return suggestTargets(name, candidates.value)
  }

  async function loadCandidates () {
    const shell = props.client.context.shell
    if (!shell) {
      return
    }
    const list = await catalog.submodelsOf(shell.id)
    const others = list.filter(item => item.status === 'available' && !(item.semanticId && (aidVersionOf(item.semanticId) || aimcVersionOf(item.semanticId))))
    const contents = (await Promise.all(others.map(item => catalog.submodel(item.id)))).filter((item): item is JsonObject => item !== null)
    for (const submodel of contents) {
      suggestionSubmodels.set(String(submodel.id), submodel)
    }
    candidates.value = contents.flatMap(submodel => valueElements(submodel))
  }

  /** The selected mapping's sources without a target, for Create targets. */
  const targetRequests = computed<TargetRequest[]>(() => {
    const configuration = selectedConfiguration.value
    if (!configuration) {
      return []
    }
    return configuration.sources.flatMap((source, position) => {
      if (configuration.sinks.some(sink => sink.sinkId === source.sourceId)) {
        return []
      }
      const value = resolve(source.reference)
      const text = describeEndpoint(t, value)
      return [{ position, name: value.aid?.property.idShort ?? source.sourceId, title: text.title, subtitle: text.subtitle, valueType: valueTypeFor(value.aid?.property.type) }]
    })
  })

  async function applyCreatedTargets (targets: Array<{ position: number, reference: Reference, name: string }>) {
    createTargets.value = false
    change(submodel => {
      for (const target of targets) {
        addSink(submodel, selectedIndex.value, target.reference, target.name)
        const sinks = readAimc(submodel).configurations[selectedIndex.value]!.sinks
        connect(submodel, selectedIndex.value, target.position, sinks.length - 1)
      }
    })
    await loadCandidates()
    await props.client.ui.notify(t('targets.created', { count: targets.length }), 'success')
  }

  /** Shows what a finding is about: its mapping, and its source or target if it has one. */
  function show (path: string) {
    const found = /^MappingConfigurations\[(\d+)\](?:\.(Sources|Sinks)\[(\d+)\])?/.exec(path)
    if (!found) {
      return
    }
    selectedIndex.value = Number(found[1])
    selection.value = found[2] ? `${found[2] === 'Sources' ? 'source' : 'sink'}:${found[3]}` : null
  }

  function convert () {
    if (!draft.value || !canEdit.value) {
      return
    }
    convertInPlace(draft.value)
    version.value++
  }

  async function load () {
    loading.value = true
    loadError.value = null
    try {
      const snapshot = await props.client.aas.getSubmodelSnapshot(props.submodelId)
      // Submodel reads leave Blob values out: read each transformation's
      // script, so the editor shows it (Studio keeps a Blob's value on a
      // write without one, but the editor would not know the script).
      await fillBlobValues(snapshot.submodel, async path => (await props.client.aas.getElement(props.submodelId, path)).value)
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
      // DataLink's status is of the mappings before the save, maybe at other indexes.
      clearStatus()
      revision.value = snapshot.revision
      version.value++
      await props.client.ui.notify(t('mapping.saved'), 'success')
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
    selection.value = null
  }

  useUnsavedChanges(props.client, {
    active: () => !props.dialog && !context.value.embedded,
    dirty: () => dirty.value,
    items: () => mappingChanges.value,
    title: () => submodelName.value || t('aimc.title'),
    save,
    discard,
  })

  async function reloadAfterConflict () {
    conflict.value = false
    await reload()
  }

  async function reload () {
    clearStatus()
    selection.value = null
    await load()
  }

  function requestClose () {
    if (dirty.value) {
      confirmClose.value = true
    } else {
      close()
    }
  }

  function close () {
    confirmClose.value = false
    emit('close')
  }

  function onKeydown (event: KeyboardEvent) {
    if (props.dialog && event.key === 'Escape' && !document.querySelector('.v-overlay--active:not(.v-tooltip)')) {
      requestClose()
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
    void load()
    void loadCandidates()
  })
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>
