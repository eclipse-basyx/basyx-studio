<template>
  <div class="d-flex flex-column h-100" data-test="transformation-test">
    <v-toolbar class="px-1 flex-shrink-0">
      <v-toolbar-title class="text-title-medium">{{ t('test.title') }}</v-toolbar-title>

      <v-btn
        :aria-label="t('test.run')"
        data-test="run-test"
        icon="mdi-play"
        :loading="running"
        size="small"
        @click="run"
      />

      <v-btn
        :aria-label="t('editor.close')"
        data-test="test-close"
        icon="mdi-close"
        size="small"
        @click="emit('close')"
      />
    </v-toolbar>

    <v-divider />

    <div class="flex-grow-1 overflow-y-auto px-4">
      <form-section :hint="t('test.inputsHint')" :title="t('test.inputs')">
        <template v-if="currentValues.size > 0" #actions>
          <v-btn data-test="use-current" prepend-icon="mdi-download-outline" :text="t('test.useCurrent')" @click="useCurrent" />
        </template>

        <v-text-field
          v-for="source in sources"
          :key="source.id"
          v-model="inputs[source.id]"
          class="text-mono"
          data-test="test-input"
          :hint="source.hint"
          :label="source.id"
          persistent-hint
          placeholder="nil"
        />

        <p v-if="sources.length === 0" class="text-body-medium text-medium-emphasis">{{ t('test.noSources') }}</p>
      </form-section>

      <form-section last :title="t('test.outputs')">
        <template v-if="result?.ok" #actions>
          <span class="text-body-small text-medium-emphasis">{{ t('test.took', { milliseconds: result.milliseconds }) }}</span>
        </template>

        <div v-if="result && !result.ok" class="d-flex align-start ga-2" data-test="test-error">
          <v-icon aria-hidden="true" color="error" :icon="result.timeout ? 'mdi-timer-alert-outline' : 'mdi-alert-circle-outline'" />

          <div class="flex-grow-1 overflow-hidden">
            <div class="text-body-medium text-error text-break">{{ result.timeout ? t('test.timeout', { seconds: runTimeoutMs / 1000 }) : result.error }}</div>
            <div v-if="result.line !== undefined" class="text-body-small text-medium-emphasis">{{ t('test.line', { line: result.line }) }}</div>
          </div>
        </div>

        <v-table-details v-else-if="result?.ok" data-test="test-outputs">
          <tbody>
            <tr v-for="row in outputs" :key="row.id" data-test="test-output">
              <td class="text-mono text-body-medium">{{ row.id }}</td>

              <td class="text-mono text-body-medium text-break" :class="row.value === undefined ? 'text-medium-emphasis' : undefined">
                {{ row.value === undefined ? t('test.notWritten') : formatValue(row.value) }}
              </td>

              <td class="text-end">
                <v-icon
                  v-if="row.problem"
                  v-tooltip="row.problem"
                  aria-hidden="false"
                  :aria-label="row.problem"
                  color="warning"
                  icon="mdi-alert-outline"
                  role="img"
                  size="small"
                />
              </td>
            </tr>
          </tbody>
        </v-table-details>

        <p v-else-if="running" class="text-body-medium text-medium-emphasis">{{ t('test.running') }}</p>
        <p v-else-if="sources.length > 0" class="text-body-medium text-medium-emphasis" data-test="test-waiting">{{ t('test.enterValues') }}</p>

        <div v-if="result?.ok && result.globals.length > 0" class="d-flex align-start ga-2" data-test="test-globals">
          <v-icon aria-hidden="true" color="warning" icon="mdi-alert-outline" />
          <div class="text-body-small">{{ t('test.globals', { names: result.globals.join(', ') }) }}</div>
        </div>

        <p class="text-body-small text-medium-emphasis">{{ t('test.about') }}</p>
      </form-section>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { MappingConfiguration } from '../model/aimc'
  import type { LuaValue, RunResult } from '../model/lua-run'
  import type { Reference } from '../model/references'
  import type { Resolved } from '../model/resolve'
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { runLua } from '../lua-runner'
  import { runTimeoutMs } from '../model/lua-run'
  import FormSection from './FormSection.vue'
  import { describeEndpoint } from './presentation'
  import { testInputs } from './test-inputs'

  // Tries a transformation in the details drawer: a value per source in,
  // the values by target out, run again a moment after the script or an
  // input changes. Inputs are typed as Lua sees them: a number, true or
  // false, text, or empty for a source without a value (nil). They stay
  // while the editor is open.

  const props = defineProps<{
    configuration: MappingConfiguration
    resolve: (reference: Reference | null) => Resolved
  }>()
  const emit = defineEmits<{ close: [] }>()
  const { t } = useI18n()

  const inputs = reactive<Record<string, string>>(testInputs.get(props.configuration.path) ?? {})
  testInputs.set(props.configuration.path, inputs)

  const sources = computed(() => props.configuration.sources.filter(source => source.sourceId).map(source => {
    const resolved = props.resolve(source.reference)
    const text = describeEndpoint(t, resolved)
    const unit = resolved.aid?.property.unit
    return { id: source.sourceId, hint: [text.title, resolved.aid?.property.type, unit].filter(Boolean).join(' · ') }
  }))

  /** The values the AAS sources have now: elements of submodels, not of an asset's interface. */
  const currentValues = computed(() => {
    const values = new Map<string, string>()
    for (const source of props.configuration.sources) {
      const element = props.resolve(source.reference).element
      if (!props.resolve(source.reference).aid && element && typeof element.value === 'string') {
        values.set(source.sourceId, element.value)
      }
    }
    return values
  })

  function useCurrent () {
    for (const [id, value] of currentValues.value) {
      inputs[id] = value
    }
  }

  /** An input as Lua gets it. */
  function parse (text: string | undefined): LuaValue {
    const trimmed = (text ?? '').trim()
    if (trimmed === '' || trimmed === 'nil') {
      return null
    }
    if (trimmed === 'true' || trimmed === 'false') {
      return trimmed === 'true'
    }
    if (/^".*"$/.test(trimmed)) {
      return trimmed.slice(1, -1)
    }
    return Number.isFinite(Number(trimmed)) ? Number(trimmed) : trimmed
  }

  /** Text quoted, numbers to ten significant digits. */
  function formatValue (value: LuaValue): string {
    if (typeof value === 'number') {
      return String(Number(value.toPrecision(10)))
    }
    return typeof value === 'string' ? JSON.stringify(value) : String(value)
  }

  const result = ref<RunResult | null>(null)
  const running = ref(false)
  let latest = 0

  async function run () {
    const script = props.configuration.transformation
    if (script === undefined) {
      return
    }
    const id = ++latest
    running.value = true
    const values = Object.fromEntries(sources.value.map(source => [source.id, parse(inputs[source.id])]))
    // Until a source has a value there is nothing to compute.
    if (sources.value.length > 0 && Object.values(values).every(value => value === null)) {
      latest++
      result.value = null
      running.value = false
      return
    }
    // The engine may fail to load (no WebAssembly, a blocked worker): that is the run's result.
    const outcome = await runLua(script, values).catch((error: unknown): RunResult => ({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      line: undefined,
      timeout: false,
    }))
    // Only the last run's result counts.
    if (id === latest) {
      result.value = outcome
      running.value = false
    }
  }

  /** The targets with what the script wrote to each, then what it wrote without a target. */
  const outputs = computed(() => {
    if (!result.value?.ok) {
      return []
    }
    const written = result.value.outputs
    const sinkIds = props.configuration.sinks.map(sink => sink.sinkId).filter(Boolean)
    return [
      ...sinkIds.map(id => ({ id, value: id in written ? written[id] : undefined, problem: id in written ? undefined : t('test.notWrittenHint') })),
      ...Object.keys(written).filter(id => !sinkIds.includes(id)).map(id => ({ id, value: written[id], problem: t('test.noTarget') })),
    ]
  })

  let timer: ReturnType<typeof setTimeout> | undefined
  watch([() => props.configuration.transformation, inputs], () => {
    clearTimeout(timer)
    timer = setTimeout(() => void run(), 400)
  }, { deep: true, immediate: true })
  onBeforeUnmount(() => clearTimeout(timer))
</script>
