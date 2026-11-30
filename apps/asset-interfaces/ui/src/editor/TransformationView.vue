<template>
  <div class="d-flex flex-column" data-test="transformation-view">
    <div class="d-flex align-center flex-wrap ga-2 pa-3">
      <v-btn-toggle v-model="mode" mandatory>
        <v-btn data-test="mode-blocks" prepend-icon="mdi-puzzle-outline" :text="t('blocks.blocks')" value="blocks" />
        <v-btn data-test="mode-lua" prepend-icon="mdi-language-lua" :text="t('blocks.lua')" value="lua" />
      </v-btn-toggle>

      <v-chip
        v-tooltip="t(`blocks.state.${state}Hint`)"
        data-test="transformation-state"
        :prepend-icon="state === 'blocks' ? 'mdi-puzzle-check-outline' : 'mdi-code-braces'"
        :text="t(`blocks.state.${state}`)"
      />

      <v-spacer />

      <v-btn
        v-if="!testOpen"
        data-test="open-test"
        prepend-icon="mdi-play-outline"
        :text="t('test.open')"
        @click="emit('test')"
      />
    </div>

    <v-divider />

    <!-- Blocks: one per target, as the blocks of the script; or why there are none. -->
    <template v-if="mode === 'blocks'">
      <v-empty-state
        v-if="state === 'edited'"
        data-test="blocks-edited"
        icon="mdi-code-braces"
        size="48"
        :text="t('blocks.editedText')"
        :title="t('blocks.editedTitle')"
      >
        <template #actions>
          <v-btn :text="t('blocks.keepLua')" @click="mode = 'lua'" />

          <v-btn-primary
            v-if="canEdit"
            data-test="back-to-blocks"
            prepend-icon="mdi-undo"
            :text="t('blocks.backToBlocks')"
            @click="backToBlocks"
          />
        </template>
      </v-empty-state>

      <v-empty-state
        v-else-if="state === 'lua'"
        data-test="blocks-none"
        icon="mdi-language-lua"
        size="48"
        :text="canEdit ? t('blocks.noneEdit') : t('blocks.noneText')"
        :title="t('blocks.noneTitle')"
      >
        <template v-if="canEdit" #actions>
          <v-btn :text="t('blocks.keepLua')" @click="mode = 'lua'" />
          <v-btn-primary data-test="start-blocks" prepend-icon="mdi-puzzle-outline" :text="t('blocks.startOver')" @click="startOver" />
        </template>
      </v-empty-state>

      <div v-else-if="graph" class="d-flex flex-column ga-3 pa-3">
        <block-output
          v-for="(output, position) in graph.outputs"
          :key="output.sinkId"
          :can-edit="canEdit"
          :output="output"
          :source-ids="sourceIds"
          :target="targets.get(output.sinkId)"
          :unit-of="unitOf"
          @remove="setOutputs(graph.outputs.filter((_, index) => index !== position))"
          @update="next => setOutputs(graph!.outputs.map((existing, index) => index === position ? next : existing))"
        />

        <!-- Targets the blocks do not write yet. -->
        <div v-if="canEdit && unwritten.length > 0" class="d-flex align-center flex-wrap ga-2">
          <span class="text-body-medium text-medium-emphasis">{{ t('blocks.unwritten') }}</span>

          <v-btn-secondary
            v-for="sinkId in unwritten"
            :key="sinkId"
            class="text-mono"
            data-test="add-output"
            prepend-icon="mdi-plus"
            :text="sinkId"
            @click="addOutput(sinkId)"
          />
        </div>

        <v-empty-state
          v-if="graph.outputs.length === 0 && unwritten.length === 0"
          icon="mdi-export"
          size="48"
          :text="t('blocks.noTargetsText')"
          :title="t('blocks.noTargets')"
        />
      </div>
    </template>

    <!-- Lua: the script, with what the checks find underlined and listed. -->
    <div v-else class="d-flex flex-column ga-3 pa-3">
      <lua-code
        v-model="code"
        :editable="canEdit"
        :label="t('aimc.transformation')"
        :markers="markers"
        :max-lines="40"
        :min-lines="12"
      />

      <div v-if="issues.length > 0" class="d-flex flex-column ga-2" data-test="lua-issues">
        <div v-for="(issue, index) in issues" :key="index" class="d-flex align-start ga-2">
          <v-icon :aria-label="t(`severity.${issue.severity}`)" :color="issue.severity" :icon="issue.severity === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'" />

          <div class="flex-grow-1 overflow-hidden">
            <div class="text-body-medium text-break">{{ issue.message }}</div>
            <div class="text-body-small text-medium-emphasis">{{ t('test.line', { line: issue.line }) }}</div>
          </div>
        </div>
      </div>

      <p v-else class="text-body-small text-medium-emphasis">{{ t('blocks.portable') }}</p>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { CodeMarker } from '../LuaCode.vue'
  import type { MappingConfiguration } from '../model/aimc'
  import type { BlockGraph, OutputBlock } from '../model/lua-blocks'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import type { EndpointText } from './presentation'
  import { computed, onBeforeUnmount, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import LuaCode from '../LuaCode.vue'
  import { compileBlocks, passThrough, readBlocks, units } from '../model/lua-blocks'
  import { checkLua } from '../model/lua-check'
  import { definesEntryPoint } from '../model/validate'
  import BlockOutput from './BlockOutput.vue'
  import { describeEndpoint } from './presentation'

  // A mapping's transformation, as blocks or as Lua. Blocks write the Lua
  // (and keep themselves in a comment at its top), so a Data Mapping
  // Processor only ever sees Lua. Lua changed by hand no longer matches the
  // blocks: they can then write it again, which drops the change, or the
  // script stays Lua.

  const props = defineProps<{
    configuration: MappingConfiguration
    resolve: (reference: Reference | null) => Resolved
    canEdit: boolean
    /** The test is open in the details drawer. */
    testOpen: boolean
  }>()
  const emit = defineEmits<{ update: [script: string], test: [] }>()
  const { t } = useI18n()

  const script = computed(() => props.configuration.transformation ?? '')
  const read = computed(() => readBlocks(script.value))
  /** Blocks that write the script; Lua changed by hand; or Lua without blocks. */
  const state = computed<'blocks' | 'edited' | 'lua'>(() => {
    if (!read.value) {
      return 'lua'
    }
    return read.value.edited ? 'edited' : 'blocks'
  })
  const mode = ref<'blocks' | 'lua'>(state.value === 'blocks' ? 'blocks' : 'lua')
  const graph = computed(() => read.value?.graph)

  const sourceIds = computed(() => props.configuration.sources.map(source => source.sourceId).filter(Boolean))
  const targets = computed(() => new Map<string, EndpointText>(props.configuration.sinks.map(sink => [sink.sinkId, describeEndpoint(t, props.resolve(sink.reference))])))
  const unwritten = computed(() => props.configuration.sinks.map(sink => sink.sinkId).filter(id => id && !graph.value?.outputs.some(output => output.sinkId === id)))

  function unitOf (sourceId: string): string | undefined {
    const source = props.configuration.sources.find(entry => entry.sourceId === sourceId)
    const unit = source ? props.resolve(source.reference).aid?.property.unit : undefined
    return unit && units[unit] ? unit : undefined
  }

  function setOutputs (outputs: OutputBlock[]) {
    const next: BlockGraph = { version: 1, outputs }
    emit('update', compileBlocks(next))
  }

  function addOutput (sinkId: string) {
    const start = sourceIds.value.includes(sinkId) ? sinkId : sourceIds.value[0]
    setOutputs([...(graph.value?.outputs ?? []), { sinkId, start: start ? { kind: 'source', id: start } : { kind: 'constant', value: 0 }, steps: [] }])
  }

  /** The blocks write the script again, dropping what was changed by hand. */
  function backToBlocks () {
    if (graph.value) {
      setOutputs(graph.value.outputs)
    }
  }

  /** Blocks replace hand-written Lua: each target starts from the source with its ID. */
  function startOver () {
    const pairs = props.configuration.sources.map(source => ({ sourceId: source.sourceId, sinkId: source.sourceId }))
    emit('update', compileBlocks(passThrough(pairs, props.configuration.sinks.map(sink => sink.sinkId))))
  }

  // The Lua as typed, written to the mapping a moment after typing stops.
  const code = ref(script.value)
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(script, value => {
    if (value !== code.value && timer === undefined) {
      code.value = value
    }
  })
  watch(code, value => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      if (value !== script.value) {
        emit('update', value)
      }
    }, 400)
  })
  onBeforeUnmount(() => {
    if (timer !== undefined) {
      clearTimeout(timer)
      if (code.value !== script.value) {
        emit('update', code.value)
      }
    }
  })

  const issues = computed(() => {
    const list = checkLua(code.value).map(issue => ({ line: issue.line, severity: issue.severity, message: t(`lua.${issue.code}`, { found: issue.found }) }))
    if (!definesEntryPoint(code.value)) {
      list.unshift({ line: 1, severity: 'error', message: t('finding.entryPointMissing') })
    }
    return list
  })
  const markers = computed<CodeMarker[]>(() => issues.value)
</script>
