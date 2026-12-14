<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column h-100" data-test="flow-panel">
    <v-toolbar class="px-1 flex-shrink-0">
      <v-toolbar-title class="text-title-medium">{{ node ? blockTitle(t, node.block.op) : t('blocks.wire') }}</v-toolbar-title>

      <v-btn
        :aria-label="t('editor.close')"
        data-test="flow-panel-close"
        icon="mdi-close"
        size="small"
        @click="emit('close')"
      />
    </v-toolbar>

    <v-divider />

    <div class="flex-grow-1 overflow-y-auto px-4">
      <!-- A block: what it reads, its settings, its value in the test -->
      <template v-if="node">
        <form-section :title="t('blocks.block')">
          <div class="d-flex align-center ga-3">
            <v-avatar color="secondary" rounded="lg" size="40" variant="tonal">
              <v-icon :icon="blockKinds[node.block.op].icon" size="22" />
            </v-avatar>

            <div class="flex-grow-1 overflow-hidden">
              <div class="text-body-medium font-weight-medium">{{ t(`blocks.about.${node.block.op}`) }}</div>
              <div class="text-body-small text-medium-emphasis text-mono">{{ node.id }}</div>
            </div>
          </div>
        </form-section>

        <form-section v-if="labels.length > 0 || variadic" :hint="t('blocks.inputsHint')" :title="t('blocks.inputs')">
          <v-select
            v-for="(label, position) in labels"
            :key="position"
            clearable
            data-test="block-input"
            :error-messages="missing.includes(position) ? [t('blocks.inputMissing')] : []"
            item-props
            :items="items"
            :label="label"
            :model-value="refKey(node.inputs[position])"
            :readonly="!canEdit"
            @update:model-value="key => update(wireInput(graph, node!.id, position, parseRefKey(key)))"
          />

          <v-number-input
            v-if="variadic && canEdit"
            data-test="block-input-count"
            :label="t('blocks.inputCount')"
            :max="maxInputs"
            :min="variadic.min"
            :model-value="labels.length"
            @update:model-value="count => update(resizeInputs(graph, node!.id, count ?? variadic!.min))"
          />
        </form-section>

        <form-section :title="t('blocks.settings')">
          <block-fields
            :can-edit="canEdit"
            :node="node"
            @remove-input="position => update(removeInput(graph, node!.id, position))"
            @update="block => update(setBlock(graph, node!.id, block))"
          />
        </form-section>

        <div v-if="canEdit" class="py-4 border-t">
          <v-btn
            base-color="error"
            data-test="remove-block"
            prepend-icon="mdi-delete-outline"
            :text="t('blocks.remove')"
            @click="remove"
          />
        </div>
      </template>

      <!-- A wire: from where to where, a block to put on it -->
      <form-section v-else-if="wire" last :title="t('blocks.wire')">
        <div class="text-body-medium">{{ t('blocks.wireText', { from: wire.fromText, to: wire.toText }) }}</div>

        <div v-if="canEdit" class="d-flex flex-wrap ga-2">
          <add-block-menu @add="insert">
            <template #activator="{ props: menuProps }">
              <v-btn-primary data-test="insert-block" prepend-icon="mdi-plus" :text="t('blocks.insert')" v-bind="menuProps" />
            </template>
          </add-block-menu>

          <v-btn data-test="remove-wire" prepend-icon="mdi-link-variant-off" :text="t('mapping.disconnect')" @click="disconnect" />
        </div>
      </form-section>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { Block, FlowGraph } from '../model/flow'
  import { computed } from 'vue'
  import { useI18n } from '../i18n'
  import { blockKinds, maxInputs, missingInputs, removeInput, removeNode, resizeInputs, setBlock, wireInput, wireOutput } from '../model/flow'
  import AddBlockMenu from './AddBlockMenu.vue'
  import BlockFields from './BlockFields.vue'
  import { blockSummary, blockTitle, inputLabels, insertOnWire, nodeIdOf, parseRefKey, refItems, refKey, wireEnds } from './blocks'
  import FormSection from './FormSection.vue'

  // A block or a wire of a transformation's graph, in the editor's details
  // drawer. A block: what each input reads (the keyboard's way to draw a
  // wire), and its settings. A wire: a block to put on it.

  const props = defineProps<{
    graph: FlowGraph
    /** `node:<id>`, `wire:node:<id>:<input>` or `wire:sink:<SinkId>`. */
    selection: string
    sourceIds: string[]
    canEdit: boolean
  }>()
  const emit = defineEmits<{ update: [graph: FlowGraph], select: [selection: string | null], close: [] }>()
  const { t } = useI18n()

  const update = (graph: FlowGraph) => emit('update', graph)

  const node = computed(() => {
    const id = nodeIdOf(props.selection)
    return props.graph.nodes.find(candidate => candidate.id === id)
  })
  const labels = computed(() => (node.value ? inputLabels(t, node.value) : []))
  const missing = computed(() => (node.value ? missingInputs(node.value) : []))
  const variadic = computed(() => {
    const kind = node.value ? blockKinds[node.value.block.op] : undefined
    return kind && 'variadic' in kind.inputs && node.value!.block.op !== 'jsonObject' ? kind.inputs : undefined
  })
  const items = computed(() => refItems(t, props.graph, props.sourceIds, node.value?.id))

  function remove () {
    update(removeNode(props.graph, node.value!.id))
    emit('select', null)
  }

  /** The wire's ends, and how they read. */
  const wire = computed(() => {
    const ends = wireEnds(props.graph, props.selection)
    if (!ends) {
      return undefined
    }
    const { from, to } = ends
    const target = 'node' in to ? props.graph.nodes.find(candidate => candidate.id === to.node) : undefined
    const toText = target && 'node' in to ? `${blockTitle(t, target.block.op)} · ${inputLabels(t, target)[to.input] ?? ''}` : ('sinkId' in to ? to.sinkId : '')
    const fromNode = 'node' in from ? props.graph.nodes.find(candidate => candidate.id === from.node) : undefined
    const fromText = 'source' in from ? from.source : (fromNode ? `${blockTitle(t, fromNode.block.op)} (${blockSummary(t, fromNode)})` : from.node)
    return { to, fromText, toText }
  })

  function insert (block: Block) {
    const inserted = insertOnWire(props.graph, props.selection, block)
    if (inserted) {
      update(inserted.graph)
      emit('select', `node:${inserted.id}`)
    }
  }

  function disconnect () {
    const { to } = wire.value!
    update('sinkId' in to ? wireOutput(props.graph, to.sinkId, null) : wireInput(props.graph, to.node, to.input, null))
    emit('select', null)
  }
</script>
