<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column h-100" data-test="mapping-panel">
    <v-toolbar class="px-1 flex-shrink-0">
      <v-toolbar-title class="text-title-medium">{{ heading }}</v-toolbar-title>

      <v-btn
        :aria-label="t('editor.close')"
        data-test="mapping-panel-close"
        icon="mdi-close"
        size="small"
        @click="emit('close')"
      />
    </v-toolbar>

    <v-divider />

    <div class="flex-grow-1 overflow-y-auto px-4">
      <!-- A source or a target -->
      <template v-if="endpoint">
        <form-section :title="kind === 'source' ? t('mapping.readsFrom') : t('mapping.writesTo')">
          <div class="d-flex align-center ga-3">
            <v-avatar :color="text!.found ? 'primary' : 'error'" rounded="lg" size="40" variant="tonal">
              <v-icon :icon="text!.icon" size="22" />
            </v-avatar>

            <div class="flex-grow-1 overflow-hidden">
              <div class="text-body-medium font-weight-medium text-break">{{ text!.title }}</div>
              <div class="text-body-small text-medium-emphasis text-break">{{ text!.subtitle }}</div>
            </div>
          </div>

          <div v-if="details.length > 0" class="d-flex flex-wrap ga-1">
            <v-chip v-for="detail in details" :key="detail" :text="detail" />
          </div>

          <v-btn
            v-if="canEdit"
            class="align-self-start"
            data-test="change-element"
            prepend-icon="mdi-swap-horizontal"
            :text="t('mapping.change')"
            @click="emit('pick', kind!, position!)"
          />

          <!-- A device sink (ADR 0064). -->
          <v-alert
            v-if="kind === 'sink' && resolved?.aid"
            data-test="device-sink-note"
            density="compact"
            :text="t('mapping.deviceSinkNote')"
            type="info"
          />
        </form-section>

        <!-- Ordered writes: the sink's place in the order. -->
        <form-section v-if="kind === 'sink' && configuration.ordered && resolved?.aid && canEdit" :hint="t('mapping.orderHint')" :title="t('mapping.order')">
          <v-btn-group class="align-self-start">
            <v-btn
              data-test="move-sink-up"
              :disabled="position === 0"
              prepend-icon="mdi-arrow-up"
              :text="t('mapping.moveUp')"
              @click="emit('move', position!, position! - 1)"
            />

            <v-btn
              data-test="move-sink-down"
              :disabled="position === configuration.sinks.length - 1"
              prepend-icon="mdi-arrow-down"
              :text="t('mapping.moveDown')"
              @click="emit('move', position!, position! + 1)"
            />
          </v-btn-group>
        </form-section>

        <form-section :hint="kind === 'source' ? t('mapping.sourceIdHint') : t('mapping.sinkIdHint')" :title="t('mapping.id')">
          <v-text-field
            v-model="idDraft"
            class="text-mono"
            data-test="mapping-id"
            :label="t('mapping.id')"
            :readonly="!canEdit"
            @blur="renameIfChanged"
            @keydown.enter="renameIfChanged"
          />
        </form-section>

        <form-section v-if="kind === 'source'" :title="t('mapping.polling')">
          <div>
            <polling-selector
              data-test="mapping-polling"
              :fallback="configuration.defaultPollingInterval ?? null"
              :hint="pollingHint"
              :model-value="pollingInterval"
              :readonly="!canEdit"
              @update:model-value="seconds => emit('polling', position!, seconds)"
            />
          </div>
        </form-section>

        <form-section v-if="!lua" :hint="kind === 'source' ? t('mapping.pairedTargetHint') : t('mapping.pairedSourceHint')" :last="kind === 'sink' || suggestions.length === 0" :title="kind === 'source' ? t('mapping.pairedTarget') : t('mapping.pairedSource')">
          <v-select
            clearable
            data-test="mapping-pair"
            :items="partners"
            :label="kind === 'source' ? t('mapping.target') : t('mapping.source')"
            :model-value="pairedPosition"
            :readonly="!canEdit"
            @update:model-value="pair"
          />
        </form-section>

        <form-section v-if="kind === 'source' && !lua && suggestions.length > 0" :hint="t('mapping.suggestionsHint')" last :title="t('mapping.suggestions')">
          <v-list class="pa-0">
            <v-list-item
              v-for="suggestion in suggestions"
              :key="`${suggestion.submodelId}#${suggestion.path}`"
              data-test="suggestion"
              :disabled="!canEdit"
              prepend-icon="mdi-lightbulb-on-outline"
              :subtitle="suggestion.submodelIdShort"
              :title="suggestion.path"
              @click="emit('suggest', position!, suggestion)"
            >
              <template #append>
                <v-icon icon="mdi-link-variant-plus" size="small" />
              </template>
            </v-list-item>
          </v-list>
        </form-section>

        <div v-if="canEdit" class="py-4 border-t">
          <v-btn
            base-color="error"
            data-test="remove-endpoint"
            prepend-icon="mdi-delete-outline"
            :text="kind === 'source' ? t('mapping.removeSource') : t('mapping.removeTarget')"
            @click="emit('remove', kind!, position!)"
          />
        </div>
      </template>

      <!-- A pair -->
      <form-section v-else-if="pairPositions" last :title="t('mapping.pair')">
        <div class="text-body-medium">{{ t('mapping.pairText', { source: configuration.sources[pairPositions[0]]?.sourceId ?? '', target: describe('sink', pairPositions[1]).title }) }}</div>

        <div v-if="canEdit" class="d-flex flex-wrap ga-2">
          <add-block-menu @add="block => emit('insert', block)">
            <template #activator="{ props: menuProps }">
              <v-btn-primary
                v-tooltip="t('blocks.insertHint')"
                data-test="insert-block"
                prepend-icon="mdi-plus"
                :text="t('blocks.insert')"
                v-bind="menuProps"
              />
            </template>
          </add-block-menu>

          <v-btn
            data-test="disconnect"
            prepend-icon="mdi-link-variant-off"
            :text="t('mapping.disconnect')"
            @click="emit('disconnect', pairPositions[1])"
          />
        </div>
      </form-section>

    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { MappingConfiguration } from '../model/aimc'
  import type { Block } from '../model/flow'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { TargetCandidate } from '../model/targets'
  import { computed, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { bindingOf } from '../model/bindings'
  import { locate } from '../model/references'
  import { pushesChanges } from '../model/validate'
  import AddBlockMenu from './AddBlockMenu.vue'
  import FormSection from './FormSection.vue'
  import PollingSelector from './PollingSelector.vue'
  import { describeEndpoint } from './presentation'

  // What is selected in a mapping's graph, in the editor's details drawer:
  // a source (its element, ID, polling interval, its target and suggested
  // targets), a target (its element, ID and source) or a pair. Pairing here is the keyboard's way to draw a line.

  const props = defineProps<{
    configuration: MappingConfiguration
    selection: string
    resolve: (reference: Reference | null) => Resolved
    suggest: (name: string) => TargetCandidate[]
    canEdit: boolean
  }>()
  const emit = defineEmits<{
    close: []
    pick: [kind: 'source' | 'sink', position: number]
    rename: [kind: 'source' | 'sink', position: number, name: string]
    polling: [position: number, seconds: number | undefined]
    connect: [sourcePosition: number, sinkPosition: number]
    disconnect: [sinkPosition: number]
    remove: [kind: 'source' | 'sink', position: number]
    suggest: [sourcePosition: number, target: TargetCandidate]
    /** A block on the pair's line: the mapping gets a transformation. */
    insert: [block: Block]
    /** A sink to another place in the order of writes. */
    move: [from: number, to: number]
  }>()
  const { t } = useI18n()

  const lua = computed(() => props.configuration.transformation !== undefined)
  const match = computed(() => /^(source|sink):(\d+)$/.exec(props.selection))
  const kind = computed(() => match.value?.[1] as 'source' | 'sink' | undefined)
  const position = computed(() => (match.value ? Number(match.value[2]) : undefined))
  const endpoint = computed(() => {
    if (kind.value === 'source') {
      return props.configuration.sources[position.value!]
    }
    return kind.value === 'sink' ? props.configuration.sinks[position.value!] : undefined
  })
  const pairPositions = computed(() => {
    const found = /^pair:(\d+):(\d+)$/.exec(props.selection)
    return found ? [Number(found[1]), Number(found[2])] as const : undefined
  })

  function describe (which: 'source' | 'sink', index: number) {
    const entry = which === 'source' ? props.configuration.sources[index] : props.configuration.sinks[index]
    return describeEndpoint(t, props.resolve(entry?.reference ?? null))
  }

  const resolved = computed(() => endpoint.value ? props.resolve(endpoint.value.reference) : undefined)
  const text = computed(() => resolved.value ? describeEndpoint(t, resolved.value) : undefined)
  const id = computed(() => {
    const value = endpoint.value
    if (!value) {
      return ''
    }
    return 'sourceId' in value ? value.sourceId : value.sinkId
  })

  const heading = computed(() => {
    if (kind.value === 'source') {
      return t('mapping.sourceTitle', { id: id.value })
    }
    if (kind.value === 'sink') {
      return t('mapping.targetTitle', { id: id.value })
    }
    return t('mapping.pair')
  })

  /** Type, unit and binding of an AID source; type and value of an AAS element. */
  const details = computed(() => {
    const value = resolved.value
    if (!value?.found) {
      return []
    }
    if (value.aid) {
      const { property, item } = value.aid
      return [property.type, property.unit, item.binding ? bindingOf(item.binding).label : undefined, property.observable ? t('editor.observable') : undefined].filter(Boolean)
    }
    return [String(value.element?.modelType ?? ''), typeof value.element?.valueType === 'string' ? value.element.valueType : undefined].filter(Boolean)
  })

  const pollingHint = computed(() => {
    const aid = resolved.value?.aid
    const binding = aid?.item.binding
    if (binding && pushesChanges(binding, aid.property)) {
      return t('mapping.pollingPush', { protocol: bindingOf(binding).label })
    }
    return props.configuration.defaultPollingInterval === undefined
      ? t('mapping.pollingNoDefault')
      : t('mapping.pollingDefault', { seconds: props.configuration.defaultPollingInterval })
  })

  /** The other side's entries to pair with, by position. */
  const partners = computed(() => {
    const other = kind.value === 'source' ? 'sink' : 'source'
    const list = kind.value === 'source' ? props.configuration.sinks : props.configuration.sources
    return list.map((_, index) => {
      const entryText = describe(other, index)
      return { title: entryText.title, subtitle: entryText.subtitle, value: index }
    })
  })

  const pairedPosition = computed(() => {
    if (!id.value) {
      return null
    }
    const list = kind.value === 'source' ? props.configuration.sinks.map(sink => sink.sinkId) : props.configuration.sources.map(source => source.sourceId)
    const index = list.indexOf(id.value)
    return index === -1 ? null : index
  })

  function pair (index: number | null) {
    if (kind.value === 'source') {
      if (index === null) {
        if (pairedPosition.value !== null) {
          emit('disconnect', pairedPosition.value)
        }
      } else {
        emit('connect', position.value!, index)
      }
    } else if (index === null) {
      emit('disconnect', position.value!)
    } else {
      emit('connect', index, position.value!)
    }
  }

  /** Targets that fit the source's name and are not in the mapping yet. */
  const suggestions = computed(() => {
    if (kind.value !== 'source' || !resolved.value) {
      return []
    }
    const used = new Set(props.configuration.sinks.map(sink => {
      const location = locate(sink.reference)
      return location ? `${location.submodelId}#${location.idShortPath}` : ''
    }))
    const name = resolved.value.aid?.property.idShort ?? id.value
    return props.suggest(name).filter(candidate => !used.has(`${candidate.submodelId}#${candidate.path}`))
  })

  const idDraft = ref(id.value)
  const pollingInterval = computed(() => (endpoint.value && 'pollingInterval' in endpoint.value ? endpoint.value.pollingInterval : undefined))
  watch(id, value => (idDraft.value = value))

  function renameIfChanged () {
    const name = idDraft.value.trim()
    if (name && name !== id.value && kind.value) {
      emit('rename', kind.value, position.value!, name)
    }
  }

</script>
