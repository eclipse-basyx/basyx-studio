<template>
  <v-sheet
    ref="sheet"
    class="position-relative"
    color="transparent"
    data-test="mapping-graph"
    :height="height"
  >
    <vue-flow
      :id="flowId"
      :connection-mode="ConnectionMode.Strict"
      :connection-radius="40"
      :edges="graph.edges"
      fit-view-on-init
      :is-valid-connection="isValidConnection"
      :max-zoom="1"
      :min-zoom="0.4"
      :nodes="graph.nodes"
      :nodes-connectable="connectable"
      :nodes-draggable="canEdit && mode === 'flow'"
      :pan-on-drag="mode === 'flow'"
      :prevent-scrolling="false"
      :zoom-on-double-click="false"
      :zoom-on-pinch="false"
      :zoom-on-scroll="false"
      @connect="onConnect"
      @edge-click="({ edge }) => emit('select', edge.id)"
      @node-click="({ node }) => node.type !== 'add' && emit('select', node.id)"
      @node-drag-stop="onDragStop"
      @pane-click="emit('select', null)"
    >
      <background :gap="16" :pattern-color="patternColor" />

      <template #node-source="{ id, data }">
        <v-card :color="selected === id ? 'primary' : undefined" :data-node="id" :variant="selected === id ? 'tonal' : 'elevated'" :width="nodeWidth">
          <v-card-item>
            <template #prepend>
              <v-avatar :color="data.text.found ? undefined : 'error'" rounded="lg" size="32" variant="tonal">
                <v-icon :icon="data.text.icon" size="18" />
              </v-avatar>
            </template>

            <v-card-title class="text-body-medium font-weight-medium">{{ data.text.title }}</v-card-title>
            <v-card-subtitle class="text-body-small">{{ data.text.subtitle }}</v-card-subtitle>

            <template #append>
              <v-icon
                v-if="data.problem"
                v-tooltip="data.problem.text"
                aria-hidden="false"
                :aria-label="data.problem.text"
                :color="data.problem.severity"
                icon="mdi-alert-circle-outline"
                role="img"
                size="small"
              />

              <v-icon
                v-if="data.polling !== undefined"
                v-tooltip="t('aimc.polling', { seconds: data.polling })"
                aria-hidden="false"
                :aria-label="t('aimc.polling', { seconds: data.polling })"
                icon="mdi-timer-outline"
                role="img"
                size="small"
              />
            </template>
          </v-card-item>

          <test-value v-if="data.value !== undefined" :value="data.value" />
        </v-card>

        <handle v-tooltip="{ text: t('blocks.portOut'), disabled: !connectable }" class="d-flex" :position="Position.Right" type="source">
          <v-icon class="pe-none" :color="connectable ? 'primary' : 'surface-variant'" icon="mdi-circle" size="14" />
        </handle>
      </template>

      <template #node-sink="{ id, data }">
        <v-card :color="selected === id ? 'primary' : undefined" :data-node="id" :variant="selected === id ? 'tonal' : 'elevated'" :width="nodeWidth">
          <v-card-item>
            <template #prepend>
              <v-avatar :color="data.text.found ? undefined : 'error'" rounded="lg" size="32" variant="tonal">
                <v-icon :icon="data.text.icon" size="18" />
              </v-avatar>
            </template>

            <v-card-title class="text-body-medium font-weight-medium">{{ data.text.title }}</v-card-title>
            <v-card-subtitle class="text-body-small">{{ data.text.subtitle }}</v-card-subtitle>

            <template v-if="data.problem" #append>
              <v-icon
                v-tooltip="data.problem.text"
                aria-hidden="false"
                :aria-label="data.problem.text"
                :color="data.problem.severity"
                icon="mdi-alert-circle-outline"
                role="img"
                size="small"
              />
            </template>
          </v-card-item>

          <test-value v-if="data.value !== undefined" :value="data.value" />
        </v-card>

        <handle v-tooltip="{ text: t('blocks.portIn'), disabled: !connectable }" class="d-flex" :position="Position.Left" type="target">
          <v-icon class="pe-none" :color="connectable ? 'primary' : 'surface-variant'" icon="mdi-circle" size="14" />
        </handle>
      </template>

      <!-- A block: its inputs on the left, each with a port, its output on the right. -->
      <template #node-block="{ id, data }">
        <v-card
          class="overflow-visible"
          :color="selected === id ? 'primary' : undefined"
          :data-node="id"
          data-test="graph-block"
          :variant="selected === id ? 'tonal' : 'elevated'"
          :width="blockWidth"
        >
          <v-card-item>
            <template #prepend>
              <v-avatar color="secondary" rounded="lg" size="32" variant="tonal">
                <v-icon :icon="data.icon" size="18" />
              </v-avatar>
            </template>

            <v-card-title class="text-body-medium font-weight-medium">{{ data.title }}</v-card-title>
            <v-card-subtitle class="text-body-small text-mono">{{ data.summary }}</v-card-subtitle>
          </v-card-item>

          <div
            v-for="(input, position) in data.inputs"
            :key="position"
            class="position-relative d-flex align-center ga-1 px-4 py-1 text-body-small"
            :class="input.missing ? 'text-warning' : 'text-medium-emphasis'"
          >
            <handle
              :id="`in:${position}`"
              v-tooltip="{ text: t('blocks.portIn'), disabled: !connectable }"
              class="d-flex"
              :position="Position.Left"
              type="target"
            >
              <v-icon class="pe-none" :color="connectable ? 'primary' : 'surface-variant'" icon="mdi-circle" size="14" />
            </handle>

            <v-icon
              v-if="input.missing"
              aria-hidden="false"
              :aria-label="t('blocks.inputMissing')"
              icon="mdi-alert-outline"
              role="img"
              size="x-small"
            />

            <span class="text-truncate">{{ input.label }}</span>
          </div>

          <test-value v-if="data.value !== undefined" :value="data.value" />
        </v-card>

        <handle v-tooltip="{ text: t('blocks.portOut'), disabled: !connectable }" class="d-flex" :position="Position.Right" type="source">
          <v-icon class="pe-none" :color="connectable ? 'primary' : 'surface-variant'" icon="mdi-circle" size="14" />
        </handle>
      </template>

      <!-- Where sources, blocks or a transformation and targets are added: at the foot of their column, left to right. -->
      <template #node-add="{ data }">
        <add-block-menu v-if="data.kind === 'block'" @add="op => emit('add-block', op)">
          <template #activator="{ props: menuProps }">
            <v-btn-secondary
              data-test="graph-add-block"
              prepend-icon="mdi-plus"
              :text="t('blocks.add')"
              :width="blockWidth"
              v-bind="menuProps"
            />
          </template>
        </add-block-menu>

        <v-btn-secondary
          v-else
          :data-test="addButtons[data.kind as AddKind].test"
          :prepend-icon="addButtons[data.kind as AddKind].icon"
          :text="addButtons[data.kind as AddKind].text"
          :width="data.kind === 'transformation' ? blockWidth : nodeWidth"
          @click.stop="emit('add', data.kind)"
        />
      </template>

      <template #node-transformation="{ id }">
        <handle :connectable="false" :position="Position.Left" type="target" />

        <v-card :color="selected === id ? 'primary' : 'secondary'" :data-node="id" variant="tonal" :width="blockWidth">
          <v-card-item prepend-icon="mdi-language-lua">
            <v-card-title class="text-body-medium font-weight-medium">{{ t('aimc.lua') }}</v-card-title>
            <v-card-subtitle class="text-body-small">aimc_main(sources)</v-card-subtitle>
          </v-card-item>
        </v-card>

        <handle :connectable="false" :position="Position.Right" type="source" />
      </template>
    </vue-flow>
  </v-sheet>
</template>

<script lang="ts" setup>
  import type { MappingConfiguration } from '../model/aimc'
  import type { BlockOp, FlowGraph, FlowNode, Ref } from '../model/flow'
  import type { LuaValue } from '../model/lua-run'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { EndpointText } from './presentation'
  import type { Connection, Edge, Node, NodeDragEvent } from '@vue-flow/core'
  import { Background } from '@vue-flow/background'
  import { ConnectionMode, Handle, MarkerType, Position, useVueFlow, VueFlow } from '@vue-flow/core'
  import { computed, defineComponent, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { useTheme } from 'vuetify'
  import { VChip } from 'vuetify/components/VChip'
  import { useI18n } from '../i18n'
  import { blockKinds, depths, inputCount, moveNode, readFlow, wireInput, wireOutput, wouldCycle } from '../model/flow'
  import AddBlockMenu from './AddBlockMenu.vue'
  import { blockSummary, blockTitle, inputLabels, missingInputs } from './blocks'
  import { describeEndpoint } from './presentation'
  import { traceText } from './test-inputs'
  import '@vue-flow/core/dist/style.css'

  // A mapping as a graph, a node per source on the left and per target on
  // the right, as data mappers draw it. Without a transformation a line per
  // pair (equal IDs), and dragging from a source to a target pairs them.
  // With blocks, the blocks stand between them as nodes with a port per
  // input, wired from sources and other blocks to targets: dragging a wire
  // connects (or a click on one port, then on another), blocks can be
  // moved, and Arrange puts them in columns again. Ports are dots, so they
  // can be seen and grabbed, and a wire dropped near a port snaps to it.
  // Lua written or changed by hand is one node that reads every source and
  // writes every target. The table next to it offers the same for the
  // keyboard.

  const props = defineProps<{
    configuration: MappingConfiguration
    resolve: (reference: Reference | null) => Resolved
    selected: string | null
    /** Findings by node (`source:0`), shown on the node. */
    problems: Map<string, { severity: 'error' | 'warning', text: string }>
    canEdit: boolean
    /** The test's values by node (`source:<SourceId>`, `node:<id>`, `sink:<SinkId>`), where it ran. */
    trace?: Map<string, LuaValue>
  }>()
  const emit = defineEmits<{
    'select': [id: string | null]
    'connect': [sourcePosition: number, sinkPosition: number]
    'add': [kind: AddKind]
    'add-block': [op: BlockOp]
    'flow': [graph: FlowGraph]
  }>()
  const { t } = useI18n()

  type AddKind = 'source' | 'transformation' | 'sink'
  const addButtons = computed<Record<AddKind, { test: string, icon: string, text: string }>>(() => ({
    source: { test: 'add-sources', icon: 'mdi-plus', text: t('mapping.addSources') },
    transformation: { test: 'graph-add-transformation', icon: 'mdi-puzzle-outline', text: t('mapping.addTransformation') },
    sink: { test: 'add-targets', icon: 'mdi-plus', text: t('mapping.addTargets') },
  }))

  /** A value of the test, at the foot of a node. */
  const TestValue = defineComponent({
    props: { value: { type: [String, Number, Boolean, null], default: null } },
    setup: cell => () => h('div', { 'class': 'px-4 pb-3', 'data-test': 'graph-value' }, h(VChip, { class: 'text-mono', prependIcon: 'mdi-play-outline', text: traceText(cell.value as LuaValue) })),
  })

  const flowId = computed(() => `mapping-${props.configuration.index}`)
  const { fitView } = useVueFlow(flowId.value)
  const nodeWidth = 300
  const rowHeight = 84
  const blockWidth = 240
  const gap = 80

  const read = computed(() => (props.configuration.transformation === undefined ? undefined : readFlow(props.configuration.transformation)))
  /** Pairs by ID; blocks; or Lua, written or changed by hand. */
  const mode = computed<'pairs' | 'flow' | 'lua'>(() => {
    if (props.configuration.transformation === undefined) {
      return 'pairs'
    }
    return read.value && !read.value.edited ? 'flow' : 'lua'
  })
  const flow = computed(() => (mode.value === 'flow' ? read.value!.graph : undefined))
  /** Wires can be drawn: pairs, or blocks, where the mapping can be changed. */
  const connectable = computed(() => props.canEdit && mode.value !== 'lua')
  const testRow = computed(() => (props.trace ? 40 : 0))

  /** About how tall a block is drawn, to stack blocks that were not moved. */
  const blockHeight = (node: FlowNode) => 72 + 28 * inputCount(node) + testRow.value

  /** Where each block stands: where it was put, or in the column of its depth. */
  const placed = computed(() => {
    const positions = new Map<string, { x: number, y: number }>()
    if (!flow.value) {
      return positions
    }
    const depth = depths(flow.value)
    const next = new Map<number, number>()
    for (const node of flow.value.nodes) {
      if (node.x !== undefined && node.y !== undefined) {
        positions.set(node.id, { x: node.x, y: node.y })
        continue
      }
      const column = depth.get(node.id) ?? 1
      const y = next.get(column) ?? 0
      positions.set(node.id, { x: nodeWidth + gap + (column - 1) * (blockWidth + gap), y })
      next.set(column, y + blockHeight(node) + 24)
    }
    return positions
  })

  // Where the mapping can be changed, the middle column is kept for the transformation or the button that adds it.
  const columns = computed(() => {
    if (mode.value === 'flow') {
      const right = Math.max(nodeWidth + gap + blockWidth, ...[...placed.value.values()].map(position => position.x + blockWidth))
      return { source: 0, transformation: nodeWidth + gap, sink: right + gap }
    }
    return mode.value === 'lua' || props.canEdit
      ? { source: 0, transformation: nodeWidth + gap, sink: nodeWidth + blockWidth + 2 * gap }
      : { source: 0, transformation: 0, sink: nodeWidth + 220 }
  })
  /** In edit mode, each column ends in a button to add to it. */
  const addRow = computed(() => (props.canEdit ? 1 : 0))
  const endpointHeight = computed(() => rowHeight + testRow.value)
  const rows = computed(() => Math.max(props.configuration.sources.length, props.configuration.sinks.length, 1) + addRow.value)
  /** The foot of the lowest block, where its column's add button goes. */
  const blocksBottom = computed(() => Math.max(0, ...(flow.value?.nodes ?? []).map(node => placed.value.get(node.id)!.y + blockHeight(node) + 24)))
  const height = computed(() => Math.max(rows.value * endpointHeight.value, blocksBottom.value + rowHeight * addRow.value) + 48)

  const theme = useTheme()
  /** The dots in the theme's border colour, as the cards' borders are drawn. */
  const patternColor = computed(() => {
    const { variables } = theme.current.value
    const hex = String(variables['border-color'] ?? (theme.current.value.dark ? '#FFFFFF' : '#000000')).replace('#', '')
    const [red, green, blue] = [0, 2, 4].map(start => Number.parseInt(hex.slice(start, start + 2), 16))
    return `rgba(${red}, ${green}, ${blue}, ${Number(variables['border-opacity'] ?? 0.12) * 2})`
  })

  interface NodeData {
    text: EndpointText
    polling?: number
    problem?: { severity: 'error' | 'warning', text: string }
    value?: LuaValue
  }

  /** The graph node a wire starts at: a source by its ID, or a block. */
  function startOf (ref: Ref): string | undefined {
    if ('node' in ref) {
      return `node:${ref.node}`
    }
    const index = props.configuration.sources.findIndex(source => source.sourceId === ref.source)
    return index === -1 ? undefined : `source:${index}`
  }

  /** The graph node's value in the test, where it ran; `null` where the node had none. */
  const valueOf = (key: string) => (props.trace ? (props.trace.get(key) ?? null) : undefined)

  const graph = computed(() => {
    const nodes: Node<NodeData | Record<string, unknown>>[] = []
    const edges: Edge[] = []
    // Blocks and their wires stand from the top; pairs and Lua are centred.
    const top = (count: number, index: number) => (mode.value === 'flow' ? 0 : (rows.value - count) * endpointHeight.value / 2) + index * endpointHeight.value
    for (const [index, source] of props.configuration.sources.entries()) {
      nodes.push({
        id: `source:${index}`,
        type: 'source',
        position: { x: columns.value.source, y: top(props.configuration.sources.length + addRow.value, index) },
        draggable: false,
        data: { text: describeEndpoint(t, props.resolve(source.reference)), polling: source.pollingInterval, problem: props.problems.get(`source:${index}`), value: valueOf(`source:${source.sourceId}`) },
      })
    }
    for (const [index, sink] of props.configuration.sinks.entries()) {
      nodes.push({
        id: `sink:${index}`,
        type: 'sink',
        position: { x: columns.value.sink, y: top(props.configuration.sinks.length + addRow.value, index) },
        draggable: false,
        data: { text: describeEndpoint(t, props.resolve(sink.reference)), problem: props.problems.get(`sink:${index}`), value: valueOf(`sink:${sink.sinkId}`) },
      })
    }
    if (props.canEdit) {
      const bottom = (count: number) => top(count + 1, count)
      const add = (kind: string, x: number, y: number) => nodes.push({ id: `add:${kind}`, type: 'add', position: { x, y }, data: { kind }, selectable: false, connectable: false, draggable: false })
      add('source', columns.value.source, bottom(props.configuration.sources.length))
      add('sink', columns.value.sink, bottom(props.configuration.sinks.length))
      if (mode.value === 'pairs') {
        add('transformation', columns.value.transformation, (rows.value - 1) * endpointHeight.value)
      } else if (mode.value === 'flow') {
        add('block', columns.value.transformation, blocksBottom.value)
      }
    }
    const wire = (id: string) => ({ animated: props.selected === id, markerEnd: MarkerType.ArrowClosed })
    if (flow.value) {
      for (const node of flow.value.nodes) {
        const missing = missingInputs(node)
        nodes.push({
          id: `node:${node.id}`,
          type: 'block',
          position: placed.value.get(node.id)!,
          data: {
            icon: blockKinds[node.block.op].icon,
            title: blockTitle(t, node.block.op),
            summary: blockSummary(t, node),
            inputs: inputLabels(t, node).map((label, index) => ({ label, missing: missing.includes(index) })),
            value: valueOf(`node:${node.id}`),
          },
        })
        for (const [index, input] of node.inputs.entries()) {
          const start = input ? startOf(input) : undefined
          if (start) {
            const id = `wire:node:${node.id}:${index}`
            edges.push({ id, source: start, target: `node:${node.id}`, targetHandle: `in:${index}`, ...wire(id) })
          }
        }
      }
      for (const output of flow.value.outputs) {
        const start = output.from ? startOf(output.from) : undefined
        const sink = props.configuration.sinks.findIndex(candidate => candidate.sinkId === output.sinkId)
        if (start && sink !== -1) {
          const id = `wire:sink:${output.sinkId}`
          edges.push({ id, source: start, target: `sink:${sink}`, ...wire(id) })
        }
      }
    } else if (mode.value === 'lua') {
      nodes.push({ id: 'transformation', type: 'transformation', position: { x: columns.value.transformation, y: top(1, 0) }, data: {}, draggable: false })
      for (const index of props.configuration.sources.keys()) {
        edges.push({ id: `in:${index}`, source: `source:${index}`, target: 'transformation', animated: true, markerEnd: MarkerType.ArrowClosed })
      }
      for (const index of props.configuration.sinks.keys()) {
        edges.push({ id: `out:${index}`, source: 'transformation', target: `sink:${index}`, animated: true, markerEnd: MarkerType.ArrowClosed })
      }
    } else {
      for (const [sourceIndex, source] of props.configuration.sources.entries()) {
        for (const [sinkIndex, sink] of props.configuration.sinks.entries()) {
          if (source.sourceId && source.sourceId === sink.sinkId) {
            // A selected pair runs as the Lua edges do, so it stands out without styles of its own.
            const id = `pair:${sourceIndex}:${sinkIndex}`
            edges.push({ id, source: `source:${sourceIndex}`, target: `sink:${sinkIndex}`, ...wire(id) })
          }
        }
      }
    }
    return { nodes, edges }
  })

  /** What a wire starting at a graph node reads: a source with an ID, or a block. */
  function refOf (id: string): Ref | undefined {
    const source = /^source:(\d+)$/.exec(id)
    if (source) {
      const sourceId = props.configuration.sources[Number(source[1])]?.sourceId
      return sourceId ? { source: sourceId } : undefined
    }
    const node = /^node:(.+)$/.exec(id)
    return node ? { node: node[1]! } : undefined
  }

  /** A wire into a block must not close a cycle. */
  function isValidConnection (connection: Connection): boolean {
    if (mode.value !== 'flow') {
      return true
    }
    const from = refOf(connection.source)
    const to = /^node:(.+)$/.exec(connection.target)?.[1]
    return !!from && !(to && wouldCycle(flow.value!, from, to))
  }

  function onConnect (connection: Connection) {
    if (mode.value === 'pairs') {
      const source = /^source:(\d+)$/.exec(connection.source)
      const sink = /^sink:(\d+)$/.exec(connection.target)
      if (source && sink) {
        emit('connect', Number(source[1]), Number(sink[1]))
      }
      return
    }
    const from = refOf(connection.source)
    if (!flow.value || !from) {
      return
    }
    const sinkId = props.configuration.sinks[Number(/^sink:(\d+)$/.exec(connection.target)?.[1] ?? Number.NaN)]?.sinkId
    const node = /^node:(.+)$/.exec(connection.target)?.[1]
    const input = /^in:(\d+)$/.exec(connection.targetHandle ?? '')?.[1]
    if (sinkId) {
      emit('flow', wireOutput(flow.value, sinkId, from))
    } else if (node && input !== undefined) {
      emit('flow', wireInput(flow.value, node, Number(input), from))
    }
  }

  /** Blocks keep where they were put. */
  function onDragStop ({ nodes }: NodeDragEvent) {
    let next = flow.value
    for (const node of nodes) {
      const id = /^node:(.+)$/.exec(node.id)?.[1]
      if (next && id) {
        next = moveNode(next, id, node.position.x, node.position.y)
      }
    }
    if (next && next !== flow.value) {
      emit('flow', next)
    }
  }

  async function fit () {
    await nextTick()
    await fitView({ padding: 0.1, maxZoom: 1 })
  }

  // New sources, targets or blocks change the graph's size, and the details
  // drawer its width: fit it again.
  watch(() => graph.value.nodes.length, fit)
  const sheet = ref<{ $el: HTMLElement } | null>(null)
  const observer = new ResizeObserver(() => void fit())
  onMounted(() => sheet.value && observer.observe(sheet.value.$el))
  onBeforeUnmount(() => observer.disconnect())
</script>
