<template>
  <div class="d-flex flex-column ga-4" data-test="mapping-pane">
    <div class="d-flex align-center ga-3">
      <v-avatar color="primary" rounded="lg" size="40" variant="tonal">
        <v-icon :icon="lua ? 'mdi-language-lua' : 'mdi-transit-connection-variant'" size="22" />
      </v-avatar>

      <div class="flex-grow-1 overflow-hidden">
        <div class="d-flex align-center ga-2">
          <span class="text-title-large" data-test="mapping-title">{{ t('aimc.mapping', { number: configuration.index + 1 }) }}</span>
          <v-chip :prepend-icon="lua ? 'mdi-language-lua' : 'mdi-equal'" :text="lua ? t('mapping.byLua') : t('mapping.byId')" />
        </div>

        <div class="text-body-medium text-medium-emphasis text-truncate">{{ summary || t('mapping.nothingYet') }}</div>
      </div>

      <findings-button :findings="findings" @show="path => emit('show', path)" />

      <v-menu v-if="canEdit">
        <template #activator="{ props: menuProps }">
          <v-btn :aria-label="t('editor.actions')" data-test="mapping-menu" icon="mdi-dots-vertical" v-bind="menuProps" />
        </template>

        <v-list>
          <v-list-item data-test="duplicate-mapping" prepend-icon="mdi-content-copy" :title="t('mapping.duplicate')" @click="emit('duplicate')" />

          <v-list-item
            v-if="!lua"
            data-test="add-transformation"
            prepend-icon="mdi-language-lua"
            :subtitle="t('mapping.addTransformationHint')"
            :title="t('mapping.addTransformation')"
            @click="addTransformation"
          />

          <v-list-item
            v-else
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

    <v-card>
      <div class="d-flex align-center flex-wrap ga-2 pa-3">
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

        <v-spacer />

        <v-btn-primary
          v-if="canEdit && !lua && unpaired > 0"
          data-test="create-targets"
          prepend-icon="mdi-auto-fix"
          :text="t('mapping.createTargets', { count: unpaired })"
          @click="emit('create-targets')"
        />
      </div>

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
        :resolve="resolve"
        :test-open="selection === 'transformation'"
        @test="emit('select', 'transformation')"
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
        @add="kind => kind === 'transformation' ? addTransformation() : emit('pick-many', kind)"
        @connect="(source, sink) => emit('connect', source, sink)"
        @select="id => emit('select', id)"
      />

      <!-- The same as a table: for the keyboard and screen readers, and to compare at a glance.
           Pairs by ID: a row is a pair. With Lua: sources and targets are no pairs, so each has a block. -->
      <v-table v-else-if="!lua" data-test="mapping-table" hover>
        <thead>
          <tr>
            <th>{{ t('aimc.source') }}</th>
            <th>{{ t('aimc.id') }}</th>
            <th />
            <th>{{ t('aimc.sink') }}</th>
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
          </tr>

          <tr v-if="canEdit">
            <td class="py-2" colspan="4">
              <v-btn-secondary data-test="add-pair" prepend-icon="mdi-plus" :text="t('mapping.addPair')" @click="emit('add-pair')" />
            </td>
          </tr>
        </tbody>
      </v-table>

      <div v-else class="d-flex flex-column" data-test="mapping-table">
        <template v-for="block in luaBlocks" :key="block.kind">
          <v-divider v-if="block.kind === 'sink'" />

          <v-table hover>
            <thead>
              <tr>
                <th>{{ block.kind === 'source' ? t('mapping.sourcesOfLua') : t('mapping.targetsOfLua') }}</th>
                <th>{{ t('aimc.id') }}</th>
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
                <td class="py-2 w-75">
                  <endpoint-cell :problem="entry.problem" :selected="entry.select === selection" :text="entry.text" />
                </td>

                <td class="text-mono text-body-medium text-no-wrap">{{ entry.id }}</td>
              </tr>

              <tr v-if="canEdit">
                <td class="py-2" colspan="2">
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
        </template>
      </div>
    </v-card>
  </div>
</template>

<script lang="ts" setup>
  import type { MappingConfiguration } from '../model/aimc'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { Finding } from '../model/validate'
  import type { EndpointText } from './presentation'
  import type { PropType } from 'vue'
  import { computed, defineComponent, h, ref, watch } from 'vue'
  import { VAvatar } from 'vuetify/components/VAvatar'
  import { VIcon } from 'vuetify/components/VIcon'
  import FindingsButton from '../FindingsButton.vue'
  import { useI18n } from '../i18n'
  import { bindingOf } from '../model/bindings'
  import { compileBlocks, passThrough } from '../model/lua-blocks'
  import MappingGraph from './MappingGraph.vue'
  import PollingSelector from './PollingSelector.vue'
  import { describeEndpoint } from './presentation'
  import TransformationView from './TransformationView.vue'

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
  }>()
  const emit = defineEmits<{
    'select': [id: string | null]
    'show': [path: string]
    'connect': [sourcePosition: number, sinkPosition: number]
    'pick-many': [kind: 'source' | 'sink']
    'add-pair': []
    'create-targets': []
    'default-polling': [seconds: number | undefined]
    'transformation': [script: string | undefined]
    'duplicate': []
    'remove': []
  }>()
  const { t } = useI18n()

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
  const layout = ref<'graph' | 'table' | 'transformation'>('graph')

  // The transformation's view goes with its test in the details drawer:
  // choosing the Lua node in the graph opens both, leaving the view closes it.
  watch(() => props.selection, selection => {
    if (selection === 'transformation') {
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
  watch(lua, value => (layout.value = value ? 'transformation' : 'graph'))

  /** A transformation that starts as each pair: blocks that pass each source to its target. */
  function addTransformation () {
    const pairs = props.configuration.sources.map(source => ({ sourceId: source.sourceId, sinkId: source.sourceId }))
    emit('transformation', compileBlocks(passThrough(pairs, props.configuration.sinks.map(sink => sink.sinkId).filter(Boolean))))
  }
  /** The graph is drawn again when sources or targets change, so it fits them. */
  const graphKey = computed(() => `${props.configuration.sources.length}:${props.configuration.sinks.length}`)

  /** The interfaces and submodels the mapping connects, for the header. */
  const summary = computed(() => {
    const from = new Set(props.configuration.sources.map(source => {
      const aid = props.resolve(source.reference).aid
      return aid ? `${aid.item.title || aid.item.idShort} (${aid.item.binding ? bindingOf(aid.item.binding).label : '—'})` : props.resolve(source.reference).submodelIdShort
    }).filter(Boolean))
    const to = new Set(props.configuration.sinks.map(sink => props.resolve(sink.reference).submodelIdShort).filter(Boolean))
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
