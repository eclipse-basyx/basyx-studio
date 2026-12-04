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
      :edges="graph.edges"
      fit-view-on-init
      :max-zoom="1"
      :min-zoom="0.4"
      :nodes="graph.nodes"
      :nodes-connectable="canEdit && !lua"
      :nodes-draggable="false"
      :pan-on-drag="false"
      :prevent-scrolling="false"
      :zoom-on-double-click="false"
      :zoom-on-pinch="false"
      :zoom-on-scroll="false"
      @connect="onConnect"
      @edge-click="({ edge }) => emit('select', edge.id)"
      @node-click="({ node }) => node.type !== 'add' && emit('select', node.id)"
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
        </v-card>

        <handle :position="Position.Right" type="source" />
      </template>

      <template #node-sink="{ id, data }">
        <handle :position="Position.Left" type="target" />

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
        </v-card>
      </template>

      <!-- Where sources, a transformation and targets are added: at the foot of their column, left to right. -->
      <template #node-add="{ data }">
        <v-btn-secondary
          :data-test="addButtons[data.kind as AddKind].test"
          :prepend-icon="addButtons[data.kind as AddKind].icon"
          :text="addButtons[data.kind as AddKind].text"
          :width="data.kind === 'transformation' ? transformationWidth : nodeWidth"
          @click.stop="emit('add', data.kind)"
        />
      </template>

      <template #node-transformation="{ id }">
        <handle :connectable="false" :position="Position.Left" type="target" />

        <v-card :color="selected === id ? 'primary' : 'secondary'" :data-node="id" variant="tonal" :width="transformationWidth">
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
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { EndpointText } from './presentation'
  import type { Connection, Edge, Node } from '@vue-flow/core'
  import { Background } from '@vue-flow/background'
  import { Handle, MarkerType, Position, useVueFlow, VueFlow } from '@vue-flow/core'
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { useTheme } from 'vuetify'
  import { useI18n } from '../i18n'
  import { describeEndpoint } from './presentation'
  import '@vue-flow/core/dist/style.css'

  // A mapping as a graph, a node per source on the left and per target on
  // the right, as data mappers draw it: without a transformation a line
  // per pair (equal IDs); with one, every source runs into the Lua node and
  // every target out of it. Dragging from a source to a target pairs them.
  // The layout is fixed and the graph does not zoom or pan: it is a form,
  // not a drawing. The table next to it offers the same for the keyboard.

  const props = defineProps<{
    configuration: MappingConfiguration
    resolve: (reference: Reference | null) => Resolved
    selected: string | null
    /** Findings by node (`source:0`), shown on the node. */
    problems: Map<string, { severity: 'error' | 'warning', text: string }>
    canEdit: boolean
  }>()
  const emit = defineEmits<{
    select: [id: string | null]
    connect: [sourcePosition: number, sinkPosition: number]
    add: [kind: AddKind]
  }>()
  const { t } = useI18n()

  type AddKind = 'source' | 'transformation' | 'sink'
  const addButtons = computed<Record<AddKind, { test: string, icon: string, text: string }>>(() => ({
    source: { test: 'add-sources', icon: 'mdi-plus', text: t('mapping.addSources') },
    transformation: { test: 'graph-add-transformation', icon: 'mdi-language-lua', text: t('mapping.addTransformation') },
    sink: { test: 'add-targets', icon: 'mdi-plus', text: t('mapping.addTargets') },
  }))

  const flowId = computed(() => `mapping-${props.configuration.index}`)
  const { fitView } = useVueFlow(flowId.value)
  const nodeWidth = 300
  const rowHeight = 84
  const lua = computed(() => props.configuration.transformation !== undefined)
  const transformationWidth = 240
  // Where the mapping can be changed, the middle column is kept for the transformation or the button that adds it.
  const columns = computed(() => lua.value || props.canEdit
    ? { source: 0, transformation: nodeWidth + 80, sink: nodeWidth + transformationWidth + 160 }
    : { source: 0, transformation: 0, sink: nodeWidth + 220 })
  /** In edit mode, each column ends in a button to add to it. */
  const addRow = computed(() => (props.canEdit ? 1 : 0))
  const rows = computed(() => Math.max(props.configuration.sources.length, props.configuration.sinks.length, 1) + addRow.value)
  const height = computed(() => rows.value * rowHeight + 48)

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
  }

  const graph = computed(() => {
    const nodes: Node<NodeData | Record<string, never>>[] = []
    const edges: Edge[] = []
    const top = (count: number, index: number) => (rows.value - count) * rowHeight / 2 + index * rowHeight
    for (const [index, source] of props.configuration.sources.entries()) {
      nodes.push({
        id: `source:${index}`,
        type: 'source',
        position: { x: columns.value.source, y: top(props.configuration.sources.length + addRow.value, index) },
        data: { text: describeEndpoint(t, props.resolve(source.reference)), polling: source.pollingInterval, problem: props.problems.get(`source:${index}`) },
      })
    }
    for (const [index, sink] of props.configuration.sinks.entries()) {
      nodes.push({
        id: `sink:${index}`,
        type: 'sink',
        position: { x: columns.value.sink, y: top(props.configuration.sinks.length + addRow.value, index) },
        data: { text: describeEndpoint(t, props.resolve(sink.reference)), problem: props.problems.get(`sink:${index}`) },
      })
    }
    if (props.canEdit) {
      const bottom = (count: number) => top(count + 1, count)
      nodes.push(
        { id: 'add:source', type: 'add', position: { x: columns.value.source, y: bottom(props.configuration.sources.length) }, data: { kind: 'source' } as never, selectable: false, connectable: false },
        { id: 'add:sink', type: 'add', position: { x: columns.value.sink, y: bottom(props.configuration.sinks.length) }, data: { kind: 'sink' } as never, selectable: false, connectable: false },
      )
      if (!lua.value) {
        nodes.push({ id: 'add:transformation', type: 'add', position: { x: columns.value.transformation, y: (rows.value - 1) * rowHeight }, data: { kind: 'transformation' } as never, selectable: false, connectable: false })
      }
    }
    const marker = { markerEnd: MarkerType.ArrowClosed }
    if (lua.value) {
      nodes.push({ id: 'transformation', type: 'transformation', position: { x: columns.value.transformation, y: top(1, 0) }, data: {} })
      for (const index of props.configuration.sources.keys()) {
        edges.push({ id: `in:${index}`, source: `source:${index}`, target: 'transformation', animated: true, ...marker })
      }
      for (const index of props.configuration.sinks.keys()) {
        edges.push({ id: `out:${index}`, source: 'transformation', target: `sink:${index}`, animated: true, ...marker })
      }
    } else {
      for (const [sourceIndex, source] of props.configuration.sources.entries()) {
        for (const [sinkIndex, sink] of props.configuration.sinks.entries()) {
          if (source.sourceId && source.sourceId === sink.sinkId) {
            edges.push({ id: `pair:${sourceIndex}:${sinkIndex}`, source: `source:${sourceIndex}`, target: `sink:${sinkIndex}`, // A selected pair runs as the Lua edges do, so it stands out without styles of its own.
                         animated: props.selected === `pair:${sourceIndex}:${sinkIndex}`,
                         ...marker })
          }
        }
      }
    }
    return { nodes, edges }
  })

  function onConnect (connection: Connection) {
    const source = /^source:(\d+)$/.exec(connection.source)
    const sink = /^sink:(\d+)$/.exec(connection.target)
    if (source && sink) {
      emit('connect', Number(source[1]), Number(sink[1]))
    }
  }

  async function fit () {
    await nextTick()
    await fitView({ padding: 0.1, maxZoom: 1 })
  }

  // New sources or targets change the graph's size, and the details drawer
  // its width: fit it again.
  watch(() => graph.value.nodes.length, fit)
  const sheet = ref<{ $el: HTMLElement } | null>(null)
  const observer = new ResizeObserver(() => void fit())
  onMounted(() => sheet.value && observer.observe(sheet.value.$el))
  onBeforeUnmount(() => observer.disconnect())
</script>
