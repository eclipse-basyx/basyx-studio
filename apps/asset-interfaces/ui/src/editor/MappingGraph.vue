<template>
  <v-sheet
    ref="sheet"
    class="position-relative flex-grow-1"
    color="transparent"
    data-test="mapping-graph"
    :min-height="height"
    @pointerleave="pointer = undefined"
    @pointermove="(event: PointerEvent) => (pointer = [event.clientX, event.clientY])"
  >
    <vue-flow
      :id="flowId"
      :connection-mode="ConnectionMode.Strict"
      :connection-radius="40"
      :delete-key-code="null"
      disable-keyboard-a11y
      :edges="graph.edges"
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
      @connect-end="onConnectEnd"
      @connect-start="onConnectStart"
      @edge-click="({ edge }) => emit('select', edge.id)"
      @edge-context-menu="({ event, edge }) => openMenu(event, edge.id)"
      @node-click="({ node }) => emit('select', node.id)"
      @node-context-menu="({ event, node }) => openMenu(event, node.id)"
      @node-drag-stop="onDragStop"
      @pane-click="emit('select', null)"
      @pane-context-menu="event => openMenu(event, null)"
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

      <!-- Adding sources, blocks and targets, at the top right as in Node-RED; a right click on the graph offers the same. -->
      <panel v-if="canEdit" position="top-right">
        <v-btn-group>
          <v-btn data-test="add-sources" prepend-icon="mdi-import" :text="t('mapping.addSources')" @click="emit('add', 'source')" />

          <add-block-menu v-if="connectable" @add="op => emit('add-block', newBlock(op))">
            <template #activator="{ props: menuProps }">
              <v-btn data-test="graph-add-block" prepend-icon="mdi-puzzle-plus-outline" :text="t('blocks.add')" v-bind="menuProps" />
            </template>
          </add-block-menu>

          <v-btn data-test="add-targets" prepend-icon="mdi-export" :text="t('mapping.addTargets')" @click="emit('add', 'sink')" />
        </v-btn-group>
      </panel>
    </vue-flow>

    <!-- A wire let go on the empty graph: the block to put there, wired to the port it started from. -->
    <add-block-menu v-model="dropOpen" data-test="drop-menu" :target="drop?.at" @add="op => addAtDrop(newBlock(op))" />

    <!-- A right-click's actions, at the pointer: the keys' actions, for the mouse. -->
    <v-menu v-model="menuOpen" :target="menu?.at">
      <v-list v-if="menu" data-test="graph-menu">
        <v-list-item
          v-if="menu.id"
          data-test="menu-open"
          prepend-icon="mdi-tune-variant"
          :title="t('blocks.details')"
          @click="emit('select', menu.id)"
        />

        <template v-if="blockId(menu.id)">
          <v-list-item data-test="menu-copy" prepend-icon="mdi-content-copy" :title="t('blocks.copy')" @click="copy(menu.id!)" />

          <template v-if="connectable">
            <v-list-item data-test="menu-cut" prepend-icon="mdi-content-cut" :title="t('blocks.cut')" @click="copy(menu.id!) && remove(menu.id!)" />
            <v-list-item data-test="menu-duplicate" prepend-icon="mdi-content-duplicate" :title="t('blocks.duplicate')" @click="copy(menu.id!) && paste()" />
            <v-divider />

            <v-list-item
              base-color="error"
              data-test="menu-remove"
              prepend-icon="mdi-delete-outline"
              :title="t('blocks.remove')"
              @click="remove(menu.id!)"
            />
          </template>
        </template>

        <template v-else-if="connectable && /^(wire|pair):/.test(menu.id ?? '')">
          <add-block-menu location="end" @add="op => insert(menu!.id!, newBlock(op))">
            <template #activator="{ props: menuProps }">
              <v-list-item
                append-icon="mdi-menu-right"
                data-test="menu-insert"
                prepend-icon="mdi-plus"
                :title="t('blocks.insert')"
                v-bind="menuProps"
              />
            </template>
          </add-block-menu>

          <v-list-item data-test="menu-disconnect" prepend-icon="mdi-link-variant-off" :title="t('mapping.disconnect')" @click="remove(menu.id!)" />
        </template>

        <template v-else-if="!menu.id && canEdit">
          <add-block-menu
            v-if="connectable"
            location="end"
            @add="op => emit('add-block', newBlock(op), menu!.point)"
          >
            <template #activator="{ props: menuProps }">
              <v-list-item
                append-icon="mdi-menu-right"
                data-test="menu-add-block"
                prepend-icon="mdi-plus"
                :title="t('blocks.add')"
                v-bind="menuProps"
              />
            </template>
          </add-block-menu>

          <v-list-item data-test="menu-add-sources" prepend-icon="mdi-import" :title="t('mapping.addSources')" @click="emit('add', 'source')" />
          <v-list-item data-test="menu-add-targets" prepend-icon="mdi-export" :title="t('mapping.addTargets')" @click="emit('add', 'sink')" />
          <v-divider />

          <v-list-item
            v-if="connectable"
            data-test="menu-paste"
            :disabled="!blockClipboard.block"
            prepend-icon="mdi-content-paste"
            :title="t('blocks.paste')"
            @click="paste(menu.point)"
          />

          <v-list-item
            v-if="flow"
            data-test="menu-arrange"
            prepend-icon="mdi-view-column-outline"
            :title="t('blocks.arrange')"
            @click="emit('flow', unplaced(flow))"
          />
        </template>
      </v-list>
    </v-menu>
  </v-sheet>
</template>

<script lang="ts" setup>
  import type { MappingConfiguration } from '../model/aimc'
  import type { Block, BlockOp, FlowGraph, FlowNode, Ref } from '../model/flow'
  import type { LuaValue } from '../model/lua-run'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { EndpointText } from './presentation'
  import type { Connection, Edge, Node, NodeDragEvent, OnConnectStartParams } from '@vue-flow/core'
  import { Background } from '@vue-flow/background'
  import { ConnectionMode, Handle, MarkerType, Panel, Position, useVueFlow, VueFlow } from '@vue-flow/core'
  import { computed, defineComponent, h, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
  import { useTheme } from 'vuetify'
  import { VChip } from 'vuetify/components/VChip'
  import { useI18n } from '../i18n'
  import { clone } from '../model/elements'
  import { addNode, blockKinds, depths, inputCount, moveNode, readFlow, removeNode, unplaced, wireInput, wireOutput, wouldCycle } from '../model/flow'
  import AddBlockMenu from './AddBlockMenu.vue'
  import { blockClipboard, blockSummary, blockTitle, inputLabels, insertOn, missingInputs, pairsAsFlow } from './blocks'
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
    'add-block': [block: Block, position?: { x: number, y: number }]
    'flow': [graph: FlowGraph]
    'disconnect': [sinkPosition: number]
  }>()
  const { t } = useI18n()

  type AddKind = 'source' | 'sink'

  const newBlock = (op: BlockOp) => blockKinds[op].create()

  /** A value of the test, at the foot of a node. */
  const TestValue = defineComponent({
    props: { value: { type: [String, Number, Boolean, null], default: null } },
    setup: cell => () => h('div', { 'class': 'px-4 pb-3', 'data-test': 'graph-value' }, h(VChip, { class: 'text-mono', prependIcon: 'mdi-play-outline', text: traceText(cell.value as LuaValue) })),
  })

  const flowId = computed(() => `mapping-${props.configuration.index}`)
  const { project, setViewport } = useVueFlow(flowId.value)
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
  /** In edit mode, the graph starts below the panel that adds to it. */
  const top0 = computed(() => (props.canEdit ? 72 : 24))
  const endpointHeight = computed(() => rowHeight + testRow.value)
  const rows = computed(() => Math.max(props.configuration.sources.length, props.configuration.sinks.length, 1))
  /** The foot of the lowest block, where its column's add button goes. */
  const blocksBottom = computed(() => Math.max(0, ...(flow.value?.nodes ?? []).map(node => placed.value.get(node.id)!.y + blockHeight(node) + 24)))
  const height = computed(() => Math.max(rows.value * endpointHeight.value, blocksBottom.value) + top0.value + 24)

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
        position: { x: columns.value.source, y: top(props.configuration.sources.length, index) },
        draggable: false,
        data: { text: describeEndpoint(t, props.resolve(source.reference)), polling: source.pollingInterval, problem: props.problems.get(`source:${index}`), value: valueOf(`source:${source.sourceId}`) },
      })
    }
    for (const [index, sink] of props.configuration.sinks.entries()) {
      nodes.push({
        id: `sink:${index}`,
        type: 'sink',
        position: { x: columns.value.sink, y: top(props.configuration.sinks.length, index) },
        draggable: false,
        data: { text: describeEndpoint(t, props.resolve(sink.reference)), problem: props.problems.get(`sink:${index}`), value: valueOf(`sink:${sink.sinkId}`) },
      })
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
    dragStart = undefined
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

  // A wire let go on the empty graph opens the blocks there, as Node-RED's
  // quick add: the block goes where the wire ended, wired to its start.
  let dragStart: { nodeId: string, handleId: string | null, type: 'source' | 'target' } | undefined
  const drop = ref<{ at: [number, number], point: { x: number, y: number }, from: NonNullable<typeof dragStart> }>()
  const dropOpen = ref(false)

  function onConnectStart ({ nodeId, handleId, handleType }: OnConnectStartParams) {
    dragStart = nodeId && handleType ? { nodeId, handleId: handleId ?? null, type: handleType } : undefined
  }

  function onConnectEnd (event?: MouseEvent | TouchEvent) {
    const from = dragStart
    dragStart = undefined
    if (!from || !event || !('clientX' in event) || !connectable.value) {
      return
    }
    const under = document.elementFromPoint(event.clientX, event.clientY)
    if (!under || !sheet.value?.$el.contains(under) || under.closest('.vue-flow__node, .vue-flow__panel')) {
      return
    }
    drop.value = { at: [event.clientX, event.clientY], point: toGraph(event.clientX, event.clientY), from }
    dropOpen.value = true
  }

  function addAtDrop (block: Block) {
    const { point, from } = drop.value!
    // Dragged from an input or a target, the new block's output ends where the wire did.
    const added = addNode(flow.value ?? pairsAsFlow(props.configuration), block, from.type === 'source' ? point : { x: point.x - blockWidth, y: point.y })
    const start = refOf(from.nodeId)
    const sinkId = props.configuration.sinks[Number(/^sink:(\d+)$/.exec(from.nodeId)?.[1] ?? Number.NaN)]?.sinkId
    const input = /^in:(\d+)$/.exec(from.handleId ?? '')?.[1]
    let graph = added.graph
    if (from.type === 'source') {
      graph = start && graph.nodes.at(-1)!.inputs.length > 0 ? wireInput(graph, added.id, 0, start) : graph
    } else if (sinkId) {
      graph = wireOutput(graph, sinkId, { node: added.id })
    } else if (start && 'node' in start && input !== undefined) {
      graph = wireInput(graph, start.node, Number(input), { node: added.id })
    }
    emit('flow', graph)
    emit('select', `node:${added.id}`)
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

  // The keyboard, on the focused or selected node or wire: Enter or Space
  // selects, Escape clears the selection, Delete or Backspace removes a
  // block or a wire (or unpairs), the arrow keys move a block (with Shift
  // farther), and Ctrl or Cmd with C, X, V or D copies, cuts, pastes or
  // duplicates a block. Keys typed in a field are the field's.

  /** The graph node or wire a key acts on. */
  function keyTarget (event: KeyboardEvent): string | null {
    const focused = (event.target as HTMLElement).closest<HTMLElement>('.vue-flow__node, .vue-flow__edge')?.dataset.id
    return focused ?? props.selected
  }

  const blockId = (id: string | null) => /^node:(.+)$/.exec(id ?? '')?.[1]

  /** Removes a block or a wire, or unpairs a pair; `false` for what the key does not remove. */
  function remove (id: string): boolean {
    const pair = /^pair:\d+:(\d+)$/.exec(id)
    if (pair) {
      emit('disconnect', Number(pair[1]))
      emit('select', null)
      return true
    }
    if (!flow.value) {
      return false
    }
    const toNode = /^wire:node:(.+):(\d+)$/.exec(id)
    const toSink = /^wire:sink:(.+)$/.exec(id)
    const node = blockId(id)
    if (node) {
      emit('flow', removeNode(flow.value, node))
    } else if (toNode) {
      emit('flow', wireInput(flow.value, toNode[1]!, Number(toNode[2]), null))
    } else if (toSink) {
      emit('flow', wireOutput(flow.value, toSink[1]!, null))
    } else {
      return false
    }
    emit('select', null)
    return true
  }

  /** Keeps a copy of a block's settings (not its wires) to paste, in this mapping or another. */
  function copy (id: string): boolean {
    const node = flow.value?.nodes.find(candidate => candidate.id === blockId(id))
    if (!node) {
      return false
    }
    blockClipboard.block = clone(node.block)
    blockClipboard.position = placed.value.get(node.id)
    return true
  }

  /** Adds the copied block where the pointer was, or a little below and right of the copy before. */
  function paste (at?: { x: number, y: number }): boolean {
    if (!blockClipboard.block || !connectable.value) {
      return false
    }
    const position = at ?? (blockClipboard.position && { x: blockClipboard.position.x + 32, y: blockClipboard.position.y + 32 })
    blockClipboard.position = position
    emit('add-block', clone(blockClipboard.block), position)
    return true
  }

  /** A block on a wire, or on a pair's line, which starts the transformation. */
  function insert (id: string, block: Block) {
    const inserted = insertOn(props.configuration, flow.value, id, block)
    if (inserted) {
      emit('flow', inserted.graph)
      emit('select', `node:${inserted.id}`)
    }
  }

  // A right-click opens the actions of a block, a wire or a pair, or of the
  // empty graph (a block added there stands where the pointer was).
  /** The pointer over the graph, in the window: Ctrl+V pastes there, as in Node-RED. */
  const pointer = ref<[number, number]>()
  function toGraph (x: number, y: number) {
    const bounds = sheet.value?.$el.getBoundingClientRect()
    const point = project({ x: x - (bounds?.left ?? 0), y: y - (bounds?.top ?? 0) })
    return { x: Math.round(point.x), y: Math.round(point.y) }
  }

  const menu = ref<{ at: [number, number], id: string | null, point: { x: number, y: number } }>()
  const menuOpen = ref(false)
  function openMenu (event: MouseEvent | TouchEvent, id: string | null) {
    event.preventDefault()
    if (!('clientX' in event)) {
      return
    }
    menu.value = { at: [event.clientX, event.clientY], id, point: toGraph(event.clientX, event.clientY) }
    menuOpen.value = true
  }

  function nudge (id: string, key: string, far: boolean): boolean {
    const node = blockId(id)
    const at = node ? placed.value.get(node) : undefined
    const step = far ? 40 : 8
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[key]
    if (!flow.value || !node || !at || !by) {
      return false
    }
    emit('flow', moveNode(flow.value, node, at.x + by[0]!, at.y + by[1]!))
    return true
  }

  function onKey (event: KeyboardEvent) {
    const target = event.target as HTMLElement
    // Keys reach the graph while focus is in it or nowhere, as after a click on its background or a menu.
    const inGraph = target === document.body || !!sheet.value?.$el.contains(target)
    const typing = target.closest('input, textarea, [contenteditable="true"]') || (target.closest('button') && (event.key === 'Enter' || event.key === ' '))
    if (!inGraph || typing) {
      return
    }
    const id = keyTarget(event)
    const command = event.metaKey || event.ctrlKey
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    let handled = false
    if (key === 'Escape') {
      emit('select', null)
      handled = true
    } else if (command && key === 'c') {
      handled = !!id && copy(id)
    } else if (command && key === 'v') {
      handled = paste(pointer.value && toGraph(...pointer.value))
    } else if (!props.canEdit && !(key === 'Enter' || key === ' ')) {
      return
    } else if (!id) {
      return
    } else if (key === 'Enter' || key === ' ') {
      emit('select', id)
      handled = true
    } else if (key === 'Delete' || key === 'Backspace') {
      handled = remove(id)
    } else if (command && key === 'x') {
      handled = copy(id) && remove(id)
    } else if (command && key === 'd') {
      handled = copy(id) && paste()
    } else if (key.startsWith('Arrow')) {
      handled = nudge(id, key, event.shiftKey)
    }
    if (handled) {
      event.preventDefault()
    }
  }

  /** As Node-RED shows a flow: at full size from the top, centred, smaller only where it is wider than the graph. */
  async function fit () {
    await nextTick()
    const width = sheet.value?.$el.clientWidth ?? 0
    const content = columns.value.sink + nodeWidth
    const zoom = Math.max(0.4, Math.min(1, (width - 48) / content))
    await setViewport({ x: Math.max(24, (width - content * zoom) / 2), y: top0.value, zoom })
  }

  // The details drawer changes the graph's width: fit it again. Added nodes
  // leave the view where it is, as in Node-RED, so a paste stays at the pointer.
  const sheet = ref<{ $el: HTMLElement } | null>(null)
  let fittedWidth = 0
  const observer = new ResizeObserver(([entry]) => {
    if (entry && entry.contentRect.width !== fittedWidth) {
      fittedWidth = entry.contentRect.width
      void fit()
    }
  })
  onMounted(() => {
    if (sheet.value) {
      observer.observe(sheet.value.$el)
    }
    window.addEventListener('keydown', onKey)
  })
  onBeforeUnmount(() => {
    observer.disconnect()
    window.removeEventListener('keydown', onKey)
  })
</script>
