<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- nokey: Monaco types through EditContext, not a textarea, so Vue Flow would take Space and the shortcuts of a graph beside it. -->
  <v-sheet border :class="['nokey overflow-hidden', { 'flex-grow-1 d-flex flex-column': fill }]" data-test="lua-code" rounded="lg">
    <v-progress-linear v-if="!ready && !loadError" />

    <!-- Without Monaco (it failed to load), the script as plain text. -->
    <pre v-if="loadError" class="ma-0 pa-3 text-body-small text-mono overflow-x-auto">{{ text }}</pre>

    <!-- Monaco needs a sized host; it lays itself out when the host changes. -->
    <v-sheet v-else-if="fill" class="flex-grow-1 position-relative" color="transparent" :min-height="minHeight">
      <div ref="host" class="position-absolute w-100 h-100" />
    </v-sheet>

    <v-sheet v-else color="transparent" :height="height">
      <div ref="host" class="h-100" />
    </v-sheet>
  </v-sheet>
</template>

<script lang="ts" setup>
  import type * as Runtime from './monaco'
  import type { editor } from 'monaco-editor'
  import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
  import { useTheme } from 'vuetify'

  // A Lua script in Monaco, as Studio's code views show code: syntax colours,
  // folding and find, the app's theme. As tall as the script, up to a limit
  // (it scrolls beyond). Read-only unless `editable`; `markers` underline
  // lines with what the checks found there. With `fill`, it takes the height
  // its parent leaves, and only the code scrolls.

  export interface CodeMarker { line: number, severity: 'error' | 'warning', message: string }

  const props = defineProps<{ label: string, editable?: boolean, maxLines?: number, minLines?: number, markers?: CodeMarker[], fill?: boolean }>()
  const text = defineModel<string>({ required: true })

  const theme = useTheme()
  const host = useTemplateRef<HTMLDivElement>('host')
  const ready = ref(false)
  const loadError = ref<string | null>(null)
  let instance: editor.IStandaloneCodeEditor | undefined
  let model: editor.ITextModel | undefined
  let runtime: typeof Runtime | undefined
  let applying = false
  let disposed = false

  /** Monaco's line height at font size 13, and the padding above and below. */
  const lineHeight = 19
  const minHeight = computed(() => (props.minLines ?? 1) * lineHeight + 16)
  const height = computed(() => Math.max(Math.min(text.value.split('\n').length, props.maxLines ?? 24), props.minLines ?? 1) * lineHeight + 16)

  const options = computed<editor.IStandaloneEditorConstructionOptions>(() => ({
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    folding: true,
    tabSize: 2,
    fontSize: 13,
    padding: { top: 8, bottom: 8 },
    readOnly: !props.editable,
    domReadOnly: !props.editable,
    ariaLabel: props.label,
    theme: theme.current.value.dark ? 'vs-dark' : 'vs',
  }))

  watch(options, value => instance?.updateOptions(value))
  watch(() => theme.current.value.dark, dark => runtime?.monaco.editor.setTheme(dark ? 'vs-dark' : 'vs'))
  watch(text, value => {
    if (model && value !== model.getValue()) {
      applying = true
      model.setValue(value)
      applying = false
    }
  })

  function showMarkers () {
    if (!runtime || !model) {
      return
    }
    const { monaco } = runtime
    monaco.editor.setModelMarkers(model, 'lua-check', (props.markers ?? []).map(marker => ({
      severity: marker.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
      message: marker.message,
      startLineNumber: marker.line,
      endLineNumber: marker.line,
      startColumn: 1,
      endColumn: model!.getLineMaxColumn(Math.min(marker.line, model!.getLineCount())),
    })))
  }

  watch(() => props.markers, showMarkers)

  onMounted(async () => {
    try {
      runtime = await import('./monaco')
      if (disposed || !host.value) {
        return
      }
      const { monaco } = runtime
      model = monaco.editor.createModel(text.value, 'lua')
      instance = monaco.editor.create(host.value, { ...options.value, model })
      model.onDidChangeContent(() => {
        if (!applying && model) {
          text.value = model.getValue()
        }
      })
      showMarkers()
      ready.value = true
    } catch (error) {
      loadError.value = error instanceof Error ? error.message : String(error)
    }
  })

  onBeforeUnmount(() => {
    disposed = true
    instance?.dispose()
    model?.dispose()
  })
</script>
