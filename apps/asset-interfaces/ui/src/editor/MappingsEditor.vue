<template>
  <v-layout class="h-screen bg-surface" data-test="mappings-editor">
    <!-- The list, the whole height of the page; its toggle is at the start of the bar. -->
    <v-navigation-drawer :model-value="list.open.value" permanent width="300">
      <div class="d-flex flex-column h-100">
        <div v-if="canEditMappings" class="px-3 pt-3">
          <v-btn-secondary
            block
            data-test="add-mapping"
            prepend-icon="mdi-plus"
            :text="t('mapping.add')"
            @click="addMapping"
          />
        </div>

        <v-list class="flex-grow-1 overflow-y-auto" color="primary" nav>
          <v-list-subheader>{{ t('mapping.mappings') }}</v-list-subheader>

          <v-list-item
            v-for="configuration in model.configurations"
            :key="configuration.path"
            :active="configuration.index === selectedIndex"
            data-test="mapping-item"
            lines="two"
            :subtitle="listSubtitle(configuration)"
            :title="t('aimc.mapping', { number: configuration.index + 1 })"
            @click="selectMapping(configuration.index)"
            @contextmenu="openListMenu($event, configuration.index)"
          >
            <template #prepend>
              <v-avatar
                class="me-3"
                :color="configuration.index === selectedIndex ? 'primary' : undefined"
                rounded="lg"
                size="36"
                variant="tonal"
              >
                <v-icon :icon="configuration.transformation === undefined ? 'mdi-transit-connection-variant' : 'mdi-language-lua'" size="20" />
              </v-avatar>
            </template>

            <template v-if="severityOf.has(configuration.index)" #append>
              <v-icon
                v-tooltip="severityOf.get(configuration.index) === 'error' ? t('mapping.hasErrors') : t('mapping.hasWarnings')"
                aria-hidden="false"
                :aria-label="severityOf.get(configuration.index) === 'error' ? t('mapping.hasErrors') : t('mapping.hasWarnings')"
                :color="severityOf.get(configuration.index)"
                :icon="severityOf.get(configuration.index) === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
                role="img"
                size="small"
              />
            </template>
          </v-list-item>
        </v-list>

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
      </div>
    </v-navigation-drawer>

    <!-- Right of the list. On the module's page: its title, tabs and
         switcher. Opened from the AIMC view without Studio's header: the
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
          <span class="text-title-large text-truncate">{{ submodelName || t('aimc.title') }}</span>
          <v-chip v-if="model.version" v-tooltip="t('aimc.title')" :text="`AIMC ${model.version}`" />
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
          :hint="t('editor.editHintMappings')"
          :saving="saving"
          @discard="discard"
          @save="save"
          @show="show"
        >
          <v-btn
            v-tooltip="t('nodeRed.title')"
            data-test="export-node-red"
            :disabled="loading || model.configurations.length === 0"
            prepend-icon="mdi-export-variant"
            :text="t('nodeRed.button')"
            @click="nodeRed = true"
          />

          <!-- AIMC 1.0 is read-only until converted; the tooltip says why. -->
          <v-btn-secondary
            v-if="version1 && canEdit"
            v-tooltip="t('mapping.version1Text')"
            data-test="convert"
            prepend-icon="mdi-update"
            :text="t('mapping.convert')"
            @click="convert"
          />
        </editor-actions>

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

    <!-- What is selected in the graph, as Studio's details drawer shows an element. -->
    <v-navigation-drawer v-if="selectedConfiguration && selection" location="end" permanent width="400">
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
        :suggest="suggest"
        @close="selection = null"
        @connect="(source, sink) => change(submodel => connect(submodel, selectedIndex, source, sink))"
        @disconnect="sink => change(submodel => disconnect(submodel, selectedIndex, sink))"
        @insert="insertOnPair"
        @pick="(kind, position) => (picker = { kind, position })"
        @polling="(position, seconds) => change(submodel => setSourcePolling(submodel, selectedIndex, position, seconds))"
        @remove="removeEndpoint"
        @rename="(kind, position, name) => change(submodel => renameId(submodel, selectedIndex, kind === 'source' ? 'Sources' : 'Sinks', position, name))"
        @suggest="addSuggested"
      />
    </v-navigation-drawer>

    <v-main class="bg-background">
      <div class="h-100 overflow-y-auto d-flex flex-column">
        <v-progress-linear v-if="loading" />

        <div class="flex-grow-1 pa-6 d-flex flex-column ga-4">
          <v-alert v-if="loadError" :text="loadError" type="error" />

          <v-alert
            v-if="!canEdit && !loading"
            data-test="edit-hint"
            density="compact"
            :text="t('editor.editHintMappings')"
            type="info"
          />

          <mapping-pane
            v-if="selectedConfiguration"
            :key="selectedConfiguration.path"
            :can-edit="canEditMappings"
            class="flex-grow-1"
            :configuration="selectedConfiguration"
            :findings="findings.filter(finding => finding.path === selectedConfiguration!.path || finding.path.startsWith(`${selectedConfiguration!.path}.`))"
            :resolve="resolve"
            :selection="selection"
            @add-pair="picker = { kind: 'source', position: null, pair: true }"
            @connect="(source, sink) => change(submodel => connect(submodel, selectedIndex, source, sink))"
            @create-targets="createTargets = true"
            @default-polling="seconds => change(submodel => setDefaultPolling(submodel, selectedIndex, seconds))"
            @disconnect="sink => change(submodel => disconnect(submodel, selectedIndex, sink))"
            @duplicate="duplicateMapping"
            @pick-many="kind => (picker = { kind, position: null })"
            @remove="removeMapping"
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
      </div>
    </v-main>

    <element-picker
      v-if="picker"
      :catalog="catalog"
      :existing="picker.kind === 'source' ? (selectedConfiguration?.sources ?? []).map(source => source.reference) : (selectedConfiguration?.sinks ?? []).map(sink => sink.reference)"
      :mode="picker.kind === 'source' ? 'source' : 'target'"
      :multiple="picker.position === null && !picker.pair"
      :shell-id="client.context.shell?.id ?? null"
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
  import type { BlockOp, FlowGraph } from '../model/flow'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { TargetCandidate } from '../model/targets'
  import type { TargetRequest } from './CreateTargetsDialog.vue'
  import type { PickedElement } from './ElementPicker.vue'
  import type { JsonObject, StudioClient } from '@basyx/studio-sdk'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
  import { useListToggle, useStudioContext } from '../context'
  import { useI18n } from '../i18n'
  import { listClosedIcon, listOpenIcon } from '../icons'
  import { aidVersionOf } from '../model/aid'
  import { aimcVersionOf, fillBlobValues, readAimc } from '../model/aimc'
  import { addConfiguration, addSink, addSource, connect, convertInPlace, disconnect, duplicateConfiguration, isAimcV1, removeConfiguration, removeSink, removeSource, renameId, setDefaultPolling, setReference, setSourcePolling, setTransformation } from '../model/aimc-edit'
  import { bindingOf } from '../model/bindings'
  import { clone } from '../model/elements'
  import { blockKinds, readFlow } from '../model/flow'
  import { compileFlow } from '../model/flow-lua'
  import { referenceTo } from '../model/references'
  import { resolvedFor, resolveReferences } from '../model/resolve'
  import { suggestTargets, valueElements, valueTypeFor } from '../model/targets'
  import { validateAimcResolved } from '../model/validate'
  import { insertOn } from './blocks'
  import { createCatalog } from './catalog'
  import ConflictDialog from './ConflictDialog.vue'
  import CreateTargetsDialog from './CreateTargetsDialog.vue'
  import EditorActions from './EditorActions.vue'
  import ElementPicker from './ElementPicker.vue'
  import FlowPanel from './FlowPanel.vue'
  import MappingPane from './MappingPane.vue'
  import MappingPanel from './MappingPanel.vue'
  import NodeRedDialog from './NodeRedDialog.vue'
  import { describeEndpoint } from './presentation'
  import { keepTestInputsOf } from './test-inputs'
  import TransformationTest from './TransformationTest.vue'

  // The editor of an Asset Interfaces Mapping Configuration, laid out as the
  // interfaces editor: the mappings in a drawer, the selected one on the
  // page as a graph or table, the selected source, target or pair in a
  // details drawer. Sources and targets come from the element picker, from
  // suggestions by name, or are created as new properties. Changes go to a
  // draft that Save writes based on the revision it was read at. AIMC 1.0 is
  // converted to 2.0 before it can be changed.

  const props = defineProps<{ client: StudioClient, submodelId: string, dialog?: boolean }>()
  keepTestInputsOf(props.submodelId)
  const emit = defineEmits<{ saved: [], close: [], dirty: [dirty: boolean] }>()
  const { t } = useI18n()
  /** Whether the list drawer is shown. */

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
  const list = useListToggle(context)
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
  const selectedConfiguration = computed<MappingConfiguration | undefined>(() => model.value.configurations[selectedIndex.value])
  // After Discard, a reload or a removal, the selection stays on a mapping that exists.
  watch(() => model.value.configurations.length, count => {
    if (selectedIndex.value >= count) {
      selectedIndex.value = Math.max(0, count - 1)
      selection.value = null
    }
  })
  const submodelName = computed(() => String(draft.value?.idShort ?? ''))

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

  function listSubtitle (configuration: MappingConfiguration): string {
    const protocols = new Set(configuration.sources.map(source => resolve(source.reference).aid?.item.binding).filter(Boolean).map(binding => bindingOf(binding!).label))
    return [t('aimc.flow', { sources: configuration.sources.length, sinks: configuration.sinks.length }), configuration.transformation === undefined ? undefined : t('aimc.lua'), ...protocols].filter(Boolean).join(' · ')
  }

  /** Reads what the draft's references point to; each submodel once. */
  async function refreshResolved () {
    const references = model.value.configurations.flatMap(configuration => [...configuration.sources.map(source => source.reference), ...configuration.sinks.map(sink => sink.reference)])
    resolved.value = await resolveReferences(references, id => catalog.submodel(id))
  }

  watch(version, () => void refreshResolved())

  watch(dirty, value => emit('dirty', value))

  /** Runs a change on the draft and reads the model again. */
  function change (apply: (submodel: JsonObject) => void) {
    if (!draft.value || !canEditMappings.value) {
      return
    }
    apply(draft.value)
    version.value++
  }

  /** The selected mapping's blocks, while the code is theirs. */
  const selectedFlow = computed(() => {
    const script = selectedConfiguration.value?.transformation
    const read = script === undefined ? undefined : readFlow(script)
    return read && !read.edited ? read.graph : undefined
  })

  function setFlow (graph: FlowGraph) {
    change(submodel => setTransformation(submodel, selectedIndex.value, compileFlow(graph)))
  }

  /** A block on a pair's line: the pairs become blocks, with the new block between the pair's source and target. */
  function insertOnPair (op: BlockOp) {
    const configuration = selectedConfiguration.value
    const inserted = configuration && selection.value ? insertOn(configuration, undefined, selection.value, blockKinds[op].create()) : undefined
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
      await props.client.ui.notify(t('mapping.saved'), 'success')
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
    selection.value = null
  }

  async function reloadAfterConflict () {
    conflict.value = false
    await reload()
  }

  async function reload () {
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
