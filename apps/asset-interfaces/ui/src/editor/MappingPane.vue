<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column overflow-hidden" data-test="mapping-pane">
    <div class="d-flex align-center ga-3 px-6 pt-4 pb-3">
      <v-avatar color="primary" rounded="lg" size="40" variant="tonal">
        <v-icon :icon="lua ? 'mdi-language-lua' : 'mdi-transit-connection-variant'" size="22" />
      </v-avatar>

      <div class="flex-grow-1 overflow-hidden">
        <div class="d-flex align-center ga-2">
          <!-- The title opens the list of all mappings. -->
          <v-btn
            ref="title"
            append-icon="mdi-chevron-down"
            class="text-title-large px-2"
            data-test="list-menu"
            min-width="0"
          >
            <span data-test="mapping-title">{{ t('aimc.mapping', { number: configuration.index + 1 }) }}</span>
          </v-btn>

          <v-chip v-if="flowGraph" prepend-icon="mdi-puzzle-outline" :text="t('blocks.blocks')" />
          <v-chip v-else :prepend-icon="lua ? 'mdi-language-lua' : 'mdi-equal'" :text="lua ? t('mapping.byLua') : t('mapping.byId')" />
        </div>

        <!-- In line with the title's text, inside its button. -->
        <div class="text-body-medium text-medium-emphasis text-truncate ps-2">{{ summary || t('mapping.nothingYet') }}</div>
      </div>

      <findings-button :findings="findings" @show="path => emit('show', path)" />

      <v-menu v-if="canEdit">
        <template #activator="{ props: menuProps }">
          <v-btn :aria-label="t('editor.actions')" data-test="mapping-menu" icon="mdi-dots-vertical" v-bind="menuProps" />
        </template>

        <v-list>
          <v-list-item data-test="duplicate-mapping" prepend-icon="mdi-content-copy" :title="t('mapping.duplicate')" @click="emit('duplicate')" />

          <v-list-item
            v-if="lua"
            data-test="remove-transformation"
            prepend-icon="mdi-equal"
            :subtitle="t('mapping.removeTransformationHint')"
            :title="t('mapping.removeTransformation')"
            @click="emit('transformation', undefined)"
          />

          <v-divider />

          <v-list-item
            base-color="error"
            data-test="remove-mapping"
            prepend-icon="mdi-delete-outline"
            :title="t('mapping.remove')"
            @click="emit('remove')"
          />
        </v-list>
      </v-menu>
    </div>

    <!-- One row of controls, then the mapping edge to edge below it. -->
    <div class="flex-grow-1 d-flex flex-column overflow-hidden">
      <div class="d-flex align-center flex-wrap ga-2 px-6 pb-3">
        <v-btn-toggle v-model="layout" mandatory>
          <v-btn data-test="layout-graph" prepend-icon="mdi-graph-outline" :text="t('mapping.graph')" value="graph" />
          <v-btn data-test="layout-table" prepend-icon="mdi-table" :text="t('mapping.table')" value="table" />

          <v-btn
            v-if="lua"
            data-test="layout-transformation"
            prepend-icon="mdi-language-lua"
            :text="t('aimc.transformation')"
            value="transformation"
          />
        </v-btn-toggle>

        <polling-selector
          data-test="default-polling"
          :hint="t('polling.defaultHint')"
          :model-value="configuration.defaultPollingInterval"
          :readonly="!canEdit"
          @update:model-value="seconds => emit('default-polling', seconds)"
        />

        <!-- Ordered writes to assets: orderRelevant of the Sinks list (ADR 0064). -->
        <!-- Also without device sinks while it is on, so that it can be turned off. -->
        <v-switch
          v-if="devices || configuration.ordered"
          v-tooltip="t('mapping.orderedHint')"
          data-test="write-in-order"
          :disabled="!canEdit"
          :label="t('mapping.ordered')"
          :model-value="configuration.ordered"
          @update:model-value="value => emit('ordered', value === true)"
        />

        <v-spacer />

        <v-btn
          v-if="flowGraph && canEdit && layout === 'graph'"
          v-tooltip="t('blocks.arrangeHint')"
          data-test="arrange"
          prepend-icon="mdi-view-column-outline"
          :text="t('blocks.arrange')"
          @click="setFlow(unplaced(flowGraph))"
        />

        <v-btn
          v-if="live"
          v-tooltip="t('datalink.runHint')"
          data-test="run-live"
          :disabled="configuration.sources.length === 0"
          :loading="live.running"
          prepend-icon="mdi-play-network-outline"
          :text="t('datalink.run')"
          @click="devices ? (writeRun = true) : emit('run-live')"
        />

        <v-btn
          v-if="lua && selection !== 'transformation'"
          data-test="open-test"
          prepend-icon="mdi-play-outline"
          :text="t('test.open')"
          @click="emit('select', 'transformation')"
        />

        <v-btn-primary
          v-if="canEdit && !lua && unpaired > 0 && !devices"
          data-test="create-targets"
          prepend-icon="mdi-auto-fix"
          :text="t('mapping.createTargets', { count: unpaired })"
          @click="emit('create-targets')"
        />
      </div>

      <!-- What a run with live data could not do: DataLink's answer, or why the evaluation failed. -->
      <div v-if="liveAlert" class="px-6 pb-3">
        <v-alert data-test="live-result" density="compact" :text="liveAlert.text" :type="liveAlert.type" />
      </div>

      <!-- DataLink's status of the saved mapping, where one is bound (ADR 0064). -->
      <v-sheet v-if="status" class="px-6 pb-3 overflow-y-auto" max-height="240" tabindex="0">
        <mapping-status v-if="status.ok" :status="status.value.get(configuration.index) ?? status.value.get(-1)" />

        <v-alert
          v-else
          data-test="status-problem"
          density="compact"
          :text="problemText(t, 'listMappings', status.problem)"
          type="warning"
        />
      </v-sheet>

      <write-run-dialog
        v-if="writeRun && live"
        :configuration="configuration"
        :live="live"
        :resolve="resolve"
        @close="writeRun = false"
        @run="values => emit('run-live', values)"
      />

      <v-divider />

      <v-empty-state
        v-if="configuration.sources.length === 0 && configuration.sinks.length === 0"
        data-test="mapping-empty"
        icon="mdi-transit-connection-variant"
        size="48"
        :text="canEdit ? t('mapping.emptyEdit') : t('mapping.emptyText')"
        :title="t('mapping.empty')"
      >
        <template v-if="canEdit" #actions>
          <v-btn-primary data-test="add-sources" prepend-icon="mdi-import" :text="t('mapping.addSources')" @click="emit('pick-many', 'source')" />
        </template>
      </v-empty-state>

      <transformation-view
        v-else-if="layout === 'transformation' && lua"
        :can-edit="canEdit"
        :configuration="configuration"
        @update="script => emit('transformation', script)"
      />

      <mapping-graph
        v-else-if="layout === 'graph'"
        :key="graphKey"
        :can-edit="canEdit"
        :configuration="configuration"
        :problems="problems"
        :resolve="resolve"
        :selected="selection"
        :trace="shownTrace"
        @add="kind => emit('pick-many', kind)"
        @add-block="addBlock"
        @connect="(source, sink) => emit('connect', source, sink)"
        @disconnect="sink => emit('disconnect', sink)"
        @flow="setFlow"
        @select="id => emit('select', id)"
      />

      <!-- The same as a table: for the keyboard and screen readers, and to compare at a glance.
           Pairs by ID: a row is a pair. With Lua: sources and targets are no pairs, so each has a block. -->
      <div v-else class="flex-grow-1 overflow-y-auto pa-6">
        <v-card>
          <v-table v-if="!lua" data-test="mapping-table" hover>
            <thead>
              <tr>
                <th>{{ t('aimc.source') }}</th>
                <th>{{ t('aimc.id') }}</th>
                <th />
                <th>{{ t('aimc.sink') }}</th>
                <th v-if="shownTrace" class="text-no-wrap">{{ valueHeading }}</th>
              </tr>
            </thead>

            <tbody>
              <tr
                v-for="row in rows"
                :key="row.key"
                :aria-selected="row.selects.includes(selection ?? '')"
                class="cursor-pointer"
                :class="row.selects.includes(selection ?? '') ? 'bg-surface-light' : undefined"
                data-test="mapping-row"
                tabindex="0"
                @click="emit('select', row.selects[0]!)"
                @keydown.enter.self.prevent="emit('select', row.selects[0]!)"
                @keydown.space.self.prevent="emit('select', row.selects[0]!)"
              >
                <td class="py-2 w-50">
                  <endpoint-cell v-if="row.source" :problem="row.sourceProblem" :selected="row.selects.includes(selection ?? '')" :text="row.source" />
                  <span v-else class="text-medium-emphasis">—</span>
                </td>

                <td class="text-mono text-body-medium text-no-wrap">{{ row.id }}</td>
                <td><v-icon icon="mdi-arrow-right" size="small" /></td>

                <td class="py-2 w-50">
                  <endpoint-cell v-if="row.sink" :problem="row.sinkProblem" :selected="row.selects.includes(selection ?? '')" :text="row.sink" />
                  <span v-else class="text-medium-emphasis">—</span>
                </td>

                <td v-if="shownTrace" class="text-mono text-body-medium" data-test="row-value">{{ traceText(shownTrace.get(row.sink ? `sink:${row.id}` : `source:${row.id}`)) }}</td>
              </tr>

              <tr v-if="canEdit">
                <td class="py-2" colspan="5">
                  <v-btn-secondary data-test="add-pair" prepend-icon="mdi-plus" :text="t('mapping.addPair')" @click="emit('add-pair')" />
                </td>
              </tr>
            </tbody>
          </v-table>

          <div v-else class="d-flex flex-column" data-test="mapping-table">
            <template v-for="block in luaBlocks" :key="block.kind">
              <v-divider v-if="block.kind !== 'source'" />

              <v-table hover>
                <thead>
                  <tr>
                    <th>{{ block.kind === 'source' ? t('mapping.sourcesOfLua') : t('mapping.targetsOfLua') }}</th>
                    <th>{{ t('aimc.id') }}</th>
                    <th v-if="flowGraph && block.kind === 'sink'">{{ t('blocks.reads') }}</th>
                    <th v-if="shownTrace">{{ valueHeading }}</th>
                  </tr>
                </thead>

                <tbody>
                  <tr
                    v-for="entry in block.entries"
                    :key="entry.select"
                    :aria-selected="entry.select === selection"
                    class="cursor-pointer"
                    :class="entry.select === selection ? 'bg-surface-light' : undefined"
                    data-test="mapping-row"
                    tabindex="0"
                    @click="emit('select', entry.select)"
                    @keydown.enter.self.prevent="emit('select', entry.select)"
                    @keydown.space.self.prevent="emit('select', entry.select)"
                  >
                    <td class="py-2 w-50">
                      <endpoint-cell :problem="entry.problem" :selected="entry.select === selection" :text="entry.text" />
                    </td>

                    <td class="text-mono text-body-medium text-no-wrap">{{ entry.id }}</td>

                    <td v-if="flowGraph && block.kind === 'sink'" class="py-2">
                      <v-select
                        :aria-label="t('blocks.reads')"
                        clearable
                        data-test="target-reads"
                        item-props
                        :items="refItems(t, flowGraph, sourceIds)"
                        min-width="200"
                        :model-value="refKey(flowGraph.outputs.find(output => output.sinkId === entry.id)?.from)"
                        :readonly="!canEdit"
                        @click.stop
                        @update:model-value="key => setFlow(wireOutput(flowGraph!, entry.id, parseRefKey(key)))"
                      />
                    </td>

                    <td v-if="shownTrace" class="text-mono text-body-medium" data-test="row-value">{{ traceText(shownTrace.get(`${block.kind}:${entry.id}`)) }}</td>
                  </tr>

                  <tr v-if="canEdit">
                    <td class="py-2" colspan="4">
                      <v-btn-secondary
                        :data-test="block.kind === 'source' ? 'add-sources' : 'add-targets'"
                        prepend-icon="mdi-plus"
                        :text="block.kind === 'source' ? t('mapping.addSources') : t('mapping.addTargets')"
                        @click="emit('pick-many', block.kind)"
                      />
                    </td>
                  </tr>
                </tbody>
              </v-table>

              <!-- With blocks: each block between the sources and targets, with what its inputs read. -->
              <template v-if="flowGraph && block.kind === 'source'">
                <v-divider />

                <v-table data-test="blocks-table" hover>
                  <thead>
                    <tr>
                      <th>{{ t('blocks.blocks') }}</th>
                      <th>{{ t('blocks.inputs') }}</th>
                      <th v-if="shownTrace">{{ valueHeading }}</th>
                    </tr>
                  </thead>

                  <tbody>
                    <tr
                      v-for="node in flowGraph.nodes"
                      :key="node.id"
                      :aria-selected="`node:${node.id}` === selection"
                      class="cursor-pointer"
                      :class="`node:${node.id}` === selection ? 'bg-surface-light' : undefined"
                      data-test="block-row"
                      tabindex="0"
                      @click="emit('select', `node:${node.id}`)"
                      @keydown.enter.self.prevent="emit('select', `node:${node.id}`)"
                      @keydown.space.self.prevent="emit('select', `node:${node.id}`)"
                    >
                      <td class="py-2 w-50">
                        <div class="d-flex align-center ga-2">
                          <v-avatar color="secondary" rounded="lg" size="28" variant="tonal">
                            <v-icon :icon="blockKinds[node.block.op].icon" size="16" />
                          </v-avatar>

                          <div class="flex-grow-1 overflow-hidden">
                            <div class="text-body-medium" :class="`node:${node.id}` === selection ? 'text-primary' : undefined">{{ blockTitle(t, node.block.op) }} · {{ node.id }}</div>
                            <div class="text-body-small text-medium-emphasis text-mono text-truncate">{{ blockSummary(t, node) }}</div>
                          </div>
                        </div>
                      </td>

                      <td class="py-2">
                        <div class="d-flex flex-column ga-2 py-1">
                          <v-select
                            v-for="(label, position) in inputLabels(t, node)"
                            :key="position"
                            clearable
                            data-test="block-row-input"
                            :error-messages="missingInputs(node).includes(position) ? [t('blocks.inputMissing')] : []"
                            item-props
                            :items="refItems(t, flowGraph, sourceIds, node.id)"
                            :label="label"
                            min-width="200"
                            :model-value="refKey(node.inputs[position])"
                            :readonly="!canEdit"
                            @click.stop
                            @update:model-value="key => setFlow(wireInput(flowGraph!, node.id, position, parseRefKey(key)))"
                          />
                        </div>
                      </td>

                      <td v-if="shownTrace" class="text-mono text-body-medium">{{ traceText(shownTrace.get(`node:${node.id}`)) }}</td>
                    </tr>

                    <tr v-if="canEdit">
                      <td class="py-2" colspan="3">
                        <add-block-menu @add="addBlock">
                          <template #activator="{ props: menuProps }">
                            <v-btn-secondary data-test="table-add-block" prepend-icon="mdi-plus" :text="t('blocks.add')" v-bind="menuProps" />
                          </template>
                        </add-block-menu>
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </template>
            </template>
          </div>
        </v-card>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { DataLinkResult, DryRun, MappingStatus as Status } from '../datalink'
  import type { MappingConfiguration } from '../model/aimc'
  import type { Block, FlowGraph } from '../model/flow'
  import type { LuaValue } from '../model/lua-run'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { Finding } from '../model/validate'
  import type { EndpointText } from './presentation'
  import type { PropType } from 'vue'
  import { computed, defineComponent, h, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
  import { VAvatar } from 'vuetify/components/VAvatar'
  import { VIcon } from 'vuetify/components/VIcon'
  import { problemText } from '../datalink'
  import FindingsButton from '../FindingsButton.vue'
  import { useI18n } from '../i18n'
  import { runLua } from '../lua-runner'
  import MappingStatus from '../MappingStatus.vue'
  import { bindingOf } from '../model/bindings'
  import { addNode, blockKinds, missingInputs, unplaced, wireInput, wireOutput } from '../model/flow'
  import { blocksOf, compileFlow, flowToLua, nodeAtLine } from '../model/flow-lua'
  import { writesToDevices } from '../model/validate'
  import AddBlockMenu from './AddBlockMenu.vue'
  import { blockSummary, blockTitle, inputLabels, pairsAsFlow, parseRefKey, refItems, refKey } from './blocks'
  import MappingGraph from './MappingGraph.vue'
  import PollingSelector from './PollingSelector.vue'
  import { describeEndpoint } from './presentation'
  import { parseInput, testInputs, traceText } from './test-inputs'
  import TransformationView from './TransformationView.vue'
  import WriteRunDialog from './WriteRunDialog.vue'

  /** The outcome of a run with live data: DataLink's dry run, or why there is none. */
  export interface LiveRun {
    run?: DryRun
    problem?: string
  }

  // One mapping: a header with what it reads and writes and its findings,
  // its default polling interval, and its sources and targets as a graph or
  // a table, with the actions to add them where they go; the selection
  // opens in the editor's details drawer.

  const props = defineProps<{
    configuration: MappingConfiguration
    resolve: (reference: Reference | null) => Resolved
    findings: Finding[]
    selection: string | null
    canEdit: boolean
    /** Run with live data through DataLink, where one is bound: the run in flight and this mapping's outcome. */
    live?: { running: boolean, result?: LiveRun }
    /** DataLink's status of the AIMC's mappings by index, where one is bound. */
    status?: DataLinkResult<Map<number, Status>>
  }>()
  const emit = defineEmits<{
    /** With the values of the AAS sources of a mapping that writes to assets. */
    'run-live': [values?: Record<string, unknown>]
    'ordered': [ordered: boolean]
    'select': [id: string | null]
    'show': [path: string]
    'connect': [sourcePosition: number, sinkPosition: number]
    'pick-many': [kind: 'source' | 'sink']
    'add-pair': []
    'create-targets': []
    'default-polling': [seconds: number | undefined]
    'transformation': [script: string | undefined]
    'disconnect': [sinkPosition: number]
    'duplicate': []
    'remove': []
  }>()
  const { t } = useI18n()
  /** The title, which opens the list of all mappings (ListBar). */
  const title = useTemplateRef<{ $el: HTMLElement }>('title')
  defineExpose({ title: computed(() => title.value?.$el) })

  /** A source or target in a table cell, with its finding if it has one. */
  const EndpointCell = defineComponent({
    props: {
      text: { type: Object as PropType<EndpointText>, required: true },
      selected: { type: Boolean, default: false },
      problem: { type: Object as PropType<{ severity: 'error' | 'warning', text: string } | undefined>, default: undefined },
    },
    setup: cell => () => h('div', { class: 'd-flex align-center ga-2' }, [
      h(VAvatar, { color: cell.text.found ? (cell.selected ? 'primary' : undefined) : 'error', rounded: 'lg', size: 28, variant: 'tonal' }, () => h(VIcon, { icon: cell.text.icon, size: 16 })),
      h('div', { class: 'flex-grow-1' }, [
        h('div', { class: ['text-body-medium', cell.selected ? 'text-primary' : undefined] }, cell.text.title),
        h('div', { class: 'text-body-small text-medium-emphasis' }, cell.text.subtitle),
      ]),
      cell.problem ? h(VIcon, { 'aria-hidden': 'false', 'role': 'img', 'icon': 'mdi-alert-circle-outline', 'color': cell.problem.severity, 'size': 'small', 'title': cell.problem.text, 'aria-label': cell.problem.text }) : null,
    ]),
  })

  const lua = computed(() => props.configuration.transformation !== undefined)
  /** The mapping writes to assets; its run with live data asks for the AAS sources' values first. */
  const devices = computed(() => writesToDevices(props.configuration, props.resolve))
  const writeRun = ref(false)
  const layout = ref<'graph' | 'table' | 'transformation'>('graph')

  /** The transformation's blocks, while the code is theirs. */
  const flowGraph = computed(() => blocksOf(props.configuration.transformation))
  const sourceIds = computed(() => props.configuration.sources.map(source => source.sourceId).filter(Boolean))

  // Lua's view goes with its test in the details drawer: choosing the Lua
  // node in the graph opens both, leaving the view closes it. Blocks are
  // tested in the graph, which shows each block's value.
  watch(() => props.selection, selection => {
    if (selection === 'transformation' && !flowGraph.value) {
      layout.value = 'transformation'
    }
  })
  watch(layout, (value, previous) => {
    if (value === 'transformation' && props.selection === null) {
      emit('select', 'transformation')
    } else if (previous === 'transformation' && props.selection === 'transformation') {
      emit('select', null)
    }
  })
  watch(lua, value => {
    if (!value || !flowGraph.value) {
      layout.value = value ? 'transformation' : 'graph'
    }
  })

  /** The blocks write the transformation. */
  const setFlow = (graph: FlowGraph) => emit('transformation', compileFlow(graph))

  /** A new block, not wired yet, opened in the details drawer; the first one starts the transformation, with each pair as a wire. */
  function addBlock (block: Block, position?: { x: number, y: number }) {
    const added = addNode(flowGraph.value ?? pairsAsFlow(props.configuration), block, position)
    setFlow(added.graph)
    emit('select', `node:${added.id}`)
  }

  // The test's values on the graph and in the table: the blocks run with the
  // test's inputs a moment after either changes, in the same worker as the test.
  const trace = ref<Map<string, LuaValue>>()
  const runError = ref<{ node: string, text: string }>()
  let latest = 0
  async function runTrace () {
    const id = ++latest
    const inputs = testInputs.get(props.configuration.path)
    const values = Object.fromEntries(sourceIds.value.map(sourceId => [sourceId, parseInput(inputs?.[sourceId])]))
    const graph = flowGraph.value
    if (!graph || Object.values(values).every(value => value === null)) {
      trace.value = undefined
      runError.value = undefined
      return
    }
    const result = await runLua(flowToLua(graph, { trace: true }), values).catch(() => undefined)
    if (id !== latest) {
      return
    }
    // A failure in a block's code (a function block) shows on that block.
    const failedNode = result && !result.ok && result.line !== undefined ? nodeAtLine(graph, result.line, { trace: true }) : undefined
    runError.value = failedNode && result && !result.ok ? { node: failedNode, text: result.error } : undefined
    trace.value = result?.ok
      ? new Map<string, LuaValue>([
        ...Object.entries(values).map(([key, value]) => [`source:${key}`, value] as const),
        ...Object.entries(result.trace ?? {}).map(([key, value]) => [`node:${key}`, value] as const),
        ...Object.entries(result.outputs).map(([key, value]) => [`sink:${key}`, value] as const),
      ])
      : undefined
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  watch([flowGraph, () => ({ ...testInputs.get(props.configuration.path) })], () => {
    clearTimeout(timer)
    timer = setTimeout(() => void runTrace(), 400)
  }, { deep: true, immediate: true })
  onBeforeUnmount(() => clearTimeout(timer))

  // A run with live data replaces the test's values while it fits the mapping.
  const liveRun = computed(() => props.live?.result?.run)
  const shownTrace = computed<Map<string, unknown> | undefined>(() => {
    const run = liveRun.value
    if (!run) {
      return trace.value
    }
    return new Map<string, unknown>([
      ...run.sources.filter(entry => entry.value !== undefined).map(entry => [`source:${entry.id}`, entry.value] as const),
      ...run.sinks.filter(entry => entry.value !== undefined).map(entry => [`sink:${entry.id}`, entry.value] as const),
    ])
  })
  const valueHeading = computed(() => (liveRun.value ? t('datalink.liveValue') : t('blocks.testValue')))
  const liveAlert = computed(() => {
    const result = props.live?.result
    if (result?.problem) {
      return { type: 'error' as const, text: result.problem }
    }
    // DataLink's own messages, so a source it could not read is readable
    // without hovering its icon. With run.error (the Lua failed, or a value
    // does not fit its target) DataLink would write nothing.
    const run = result?.run
    const failed = [...run?.sources ?? [], ...run?.sinks ?? []].filter(entry => entry.error).map(entry => `${entry.id}: ${entry.error}`)
    const texts = [run?.error, ...failed].filter(Boolean)
    return texts.length > 0 ? { type: 'error' as const, text: texts.join('; ') } : undefined
  })

  /** The graph is drawn again when sources or targets change, so it fits them. */
  const graphKey = computed(() => `${props.configuration.sources.length}:${props.configuration.sinks.length}`)

  /** The interfaces and submodels the mapping connects, for the header; device sinks by their interface too. */
  const summary = computed(() => {
    const label = (reference: Reference | null) => {
      const aid = props.resolve(reference).aid
      return aid ? `${aid.item.title || aid.item.idShort} (${aid.item.binding ? bindingOf(aid.item.binding).label : '—'})` : props.resolve(reference).submodelIdShort
    }
    const from = new Set(props.configuration.sources.map(source => label(source.reference)).filter(Boolean))
    const to = new Set(props.configuration.sinks.map(sink => label(sink.reference)).filter(Boolean))
    return from.size > 0 || to.size > 0 ? `${[...from].join(', ') || '—'} → ${[...to].join(', ') || '—'}` : ''
  })

  /** The worst finding about each source and target, by graph node. */
  const problems = computed(() => {
    const map = new Map<string, { severity: 'error' | 'warning', text: string }>()
    for (const finding of props.findings) {
      const found = /\.(Sources|Sinks)\[(\d+)\]/.exec(finding.path)
      if (!found) {
        continue
      }
      const node = `${found[1] === 'Sources' ? 'source' : 'sink'}:${found[2]}`
      if (map.get(node)?.severity !== 'error') {
        map.set(node, { severity: finding.severity, text: t(`finding.${finding.code}`, finding.params) })
      }
    }
    if (runError.value && !liveRun.value) {
      map.set(`node:${runError.value.node}`, { severity: 'error', text: runError.value.text })
    }
    // A source DataLink could not read, or a value that does not fit its target.
    for (const [kind, entries, ids] of [['source', liveRun.value?.sources, props.configuration.sources.map(source => source.sourceId)], ['sink', liveRun.value?.sinks, props.configuration.sinks.map(sink => sink.sinkId)]] as const) {
      for (const entry of entries ?? []) {
        const index = ids.indexOf(entry.id)
        if (entry.error && index !== -1) {
          map.set(`${kind}:${index}`, { severity: 'error', text: entry.error })
        }
      }
    }
    return map
  })

  /** Sources without a paired target. */
  const unpaired = computed(() => props.configuration.sources.filter(source => !props.configuration.sinks.some(sink => sink.sinkId === source.sourceId)).length)

  interface Row {
    key: string
    id: string
    source?: EndpointText
    sink?: EndpointText
    sourceProblem?: { severity: 'error' | 'warning', text: string }
    sinkProblem?: { severity: 'error' | 'warning', text: string }
    /** The selections the row stands for; the first one is selected by a click. */
    selects: string[]
  }

  /** With Lua: the sources the script reads and the targets it writes, each in a block of its own. */
  const luaBlocks = computed(() => (['source', 'sink'] as const).map(kind => ({
    kind,
    entries: (kind === 'source' ? props.configuration.sources.map(entry => ({ id: entry.sourceId, reference: entry.reference })) : props.configuration.sinks.map(entry => ({ id: entry.sinkId, reference: entry.reference })))
      .map((entry, index) => ({
        id: entry.id,
        text: describeEndpoint(t, props.resolve(entry.reference)),
        problem: problems.value.get(`${kind}:${index}`),
        select: `${kind}:${index}`,
      })),
  })))

  const rows = computed<Row[]>(() => {
    const describe = (reference: Reference | null) => describeEndpoint(t, props.resolve(reference))
    const { sources, sinks } = props.configuration
    const list: Row[] = sources.map((source, index) => {
      const sinkIndex = sinks.findIndex(sink => sink.sinkId === source.sourceId)
      return {
        key: `source:${index}`,
        id: source.sourceId,
        source: describe(source.reference),
        sink: sinkIndex === -1 ? undefined : describe(sinks[sinkIndex]!.reference),
        sourceProblem: problems.value.get(`source:${index}`),
        sinkProblem: sinkIndex === -1 ? undefined : problems.value.get(`sink:${sinkIndex}`),
        selects: [`source:${index}`, ...(sinkIndex === -1 ? [] : [`sink:${sinkIndex}`, `pair:${index}:${sinkIndex}`])],
      }
    })
    for (const [index, sink] of sinks.entries()) {
      if (!sources.some(source => source.sourceId === sink.sinkId)) {
        list.push({ key: `sink:${index}`, id: sink.sinkId, sink: describe(sink.reference), sinkProblem: problems.value.get(`sink:${index}`), selects: [`sink:${index}`] })
      }
    }
    return list
  })
</script>
