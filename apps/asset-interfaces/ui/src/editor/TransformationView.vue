<template>
  <div class="d-flex flex-column" data-test="transformation-view">
    <div class="d-flex align-center flex-wrap ga-2 pa-3">
      <v-chip
        v-tooltip="t(`blocks.state.${state}Hint`)"
        data-test="transformation-state"
        :prepend-icon="state === 'blocks' ? 'mdi-puzzle-check-outline' : 'mdi-code-braces'"
        :text="t(`blocks.state.${state}`)"
      />

      <v-spacer />

      <v-btn-secondary
        v-if="canEdit && state === 'edited'"
        v-tooltip="t('blocks.editedText')"
        data-test="back-to-blocks"
        prepend-icon="mdi-undo"
        :text="t('blocks.backToBlocks')"
        @click="backToBlocks"
      />

      <v-btn-secondary
        v-if="canEdit && state === 'lua'"
        v-tooltip="t('blocks.noneEdit')"
        data-test="start-blocks"
        prepend-icon="mdi-puzzle-outline"
        :text="t('blocks.startOver')"
        @click="startOver"
      />
    </div>

    <v-divider />

    <!-- Lua: the script, with what the checks find underlined and listed. -->
    <div class="d-flex flex-column ga-3 pa-3">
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
          <v-icon
            aria-hidden="false"
            :aria-label="t(`severity.${issue.severity}`)"
            :color="issue.severity"
            :icon="issue.severity === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
            role="img"
          />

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
  import { computed, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import LuaCode from '../LuaCode.vue'
  import { passThrough, readFlow } from '../model/flow'
  import { compileFlow } from '../model/flow-lua'
  import { checkLua } from '../model/lua-check'
  import { definesEntryPoint } from '../model/validate'

  // A mapping's transformation as Lua. Blocks in the graph write the Lua (and
  // keep themselves in a comment at its top), so a Data Mapping Processor
  // only ever sees Lua. Lua changed by hand no longer matches the blocks:
  // they can then write it again, which drops the change, or the script
  // stays Lua.

  const props = defineProps<{
    configuration: MappingConfiguration
    canEdit: boolean
  }>()
  const emit = defineEmits<{ update: [script: string] }>()
  const { t } = useI18n()

  const script = computed(() => props.configuration.transformation ?? '')
  const read = computed(() => readFlow(script.value))
  /** Blocks that write the script; Lua changed by hand; or Lua without blocks. */
  const state = computed<'blocks' | 'edited' | 'lua'>(() => {
    if (!read.value) {
      return 'lua'
    }
    return read.value.edited ? 'edited' : 'blocks'
  })

  /** The blocks write the script again, dropping what was changed by hand. */
  function backToBlocks () {
    if (read.value) {
      emit('update', compileFlow(read.value.graph))
    }
  }

  /** Blocks replace hand-written Lua: each target starts from the source with its ID. */
  function startOver () {
    const pairs = props.configuration.sources.map(source => ({ sourceId: source.sourceId, sinkId: source.sourceId }))
    emit('update', compileFlow(passThrough(pairs, props.configuration.sinks.map(sink => sink.sinkId).filter(Boolean))))
  }

  // The Lua as typed goes to the mapping's draft at once: nothing waits to
  // land later in another mapping, after Discard or after Save.
  const code = ref(script.value)
  watch(script, value => {
    if (value !== code.value) {
      code.value = value
    }
  })
  watch(code, value => {
    if (value !== script.value) {
      emit('update', value)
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
