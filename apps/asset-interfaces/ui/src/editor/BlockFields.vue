<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column ga-3" data-test="block-fields">
    <v-text-field
      v-if="block.op === 'constant' || (block.op === 'default' && !node.inputs[1])"
      data-test="block-constant"
      :hint="block.op === 'default' ? t('blocks.defaultHint') : t('blocks.constantHint')"
      :label="t('blocks.value')"
      :model-value="String(block.value)"
      persistent-hint
      :readonly="!canEdit"
      @update:model-value="text => set({ value: parseConstant(text) })"
    />

    <v-select
      v-else-if="block.op === 'aggregate'"
      :items="aggregateFunctions"
      :label="t('blocks.function')"
      :model-value="block.fn"
      :readonly="!canEdit"
      @update:model-value="fn => set({ fn })"
    />

    <template v-else-if="block.op === 'linear'">
      <number-field :label="t('blocks.factor')" :model-value="block.factor" :readonly="!canEdit" @update:model-value="factor => set({ factor: factor ?? 1 })" />
      <number-field :label="t('blocks.offset')" :model-value="block.offset" :readonly="!canEdit" @update:model-value="offset => set({ offset: offset ?? 0 })" />
    </template>

    <template v-else-if="block.op === 'arithmetic' || block.op === 'compare'">
      <v-select
        data-test="block-operator"
        :items="block.op === 'arithmetic' ? arithmeticOperators : compareOperators"
        :label="t('blocks.operator')"
        :model-value="block.operator"
        :readonly="!canEdit"
        @update:model-value="operator => set({ operator })"
      />

      <number-field
        v-if="!node.inputs[1]"
        data-test="block-number"
        :label="t('blocks.number')"
        :model-value="block.value"
        :readonly="!canEdit"
        @update:model-value="value => set({ value: value ?? 0 })"
      />
    </template>

    <template v-else-if="block.op === 'unit'">
      <v-autocomplete
        :items="unitNames"
        :label="t('blocks.from')"
        :model-value="block.from"
        :readonly="!canEdit"
        @update:model-value="setUnitFrom"
      />

      <v-autocomplete
        :items="unitsLike(block.from)"
        :label="t('blocks.to')"
        :model-value="block.to"
        :readonly="!canEdit"
        @update:model-value="to => set({ to })"
      />
    </template>

    <number-field
      v-else-if="block.op === 'round'"
      :label="t('blocks.digits')"
      :model-value="block.digits"
      :readonly="!canEdit"
      @update:model-value="digits => set({ digits: whole(digits, 0, 10) })"
    />

    <template v-else-if="block.op === 'clamp'">
      <number-field
        :label="t('blocks.min')"
        :model-value="block.min"
        optional
        :readonly="!canEdit"
        @update:model-value="min => set({ min })"
      />

      <number-field
        :label="t('blocks.max')"
        :model-value="block.max"
        optional
        :readonly="!canEdit"
        @update:model-value="max => set({ max })"
      />
    </template>

    <template v-else-if="block.op === 'map'">
      <div v-for="(entry, row) in block.entries" :key="row" class="d-flex align-center ga-2">
        <v-text-field :label="t('blocks.when')" :model-value="entry.from" :readonly="!canEdit" @update:model-value="from => setEntry(row, { ...entry, from })" />
        <v-icon icon="mdi-arrow-right" />
        <v-text-field :label="t('blocks.then')" :model-value="entry.to" :readonly="!canEdit" @update:model-value="to => setEntry(row, { ...entry, to })" />

        <v-btn
          v-if="canEdit"
          :aria-label="t('blocks.removeEntry')"
          icon="mdi-close"
          size="small"
          @click="removeEntry(row)"
        />
      </div>

      <v-text-field
        clearable
        :hint="t('blocks.otherwiseHint')"
        :label="t('blocks.otherwise')"
        :model-value="block.fallback ?? ''"
        persistent-hint
        :readonly="!canEdit"
        @update:model-value="fallback => set({ fallback: fallback || undefined })"
      />

      <v-btn
        v-if="canEdit"
        class="align-self-start"
        prepend-icon="mdi-plus"
        :text="t('blocks.addEntry')"
        @click="addEntry"
      />
    </template>

    <v-select
      v-else-if="block.op === 'convert'"
      :items="conversions"
      :label="t('blocks.to')"
      :model-value="block.to"
      :readonly="!canEdit"
      @update:model-value="to => set({ to })"
    />

    <v-text-field
      v-else-if="block.op === 'jsonGet'"
      class="text-mono"
      data-test="block-path"
      :error-messages="parsePath(block.path) ? [] : [t('blocks.pathInvalid')]"
      :hint="t('blocks.pathHint')"
      :label="t('blocks.path')"
      :model-value="block.path"
      persistent-hint
      :readonly="!canEdit"
      @update:model-value="path => set({ path })"
    />

    <template v-else-if="block.op === 'jsonObject'">
      <div v-for="(key, position) in block.keys" :key="position" class="d-flex align-center ga-2">
        <v-text-field
          class="text-mono"
          data-test="block-key"
          :label="t('blocks.key', { number: position + 1 })"
          :model-value="key"
          :readonly="!canEdit"
          @update:model-value="name => setKey(position, name)"
        />

        <v-btn
          v-if="canEdit && block.keys.length > 1"
          :aria-label="t('blocks.removeKey')"
          icon="mdi-close"
          size="small"
          @click="emit('remove-input', position)"
        />
      </div>

      <v-btn
        v-if="canEdit && block.keys.length < maxInputs"
        class="align-self-start"
        data-test="add-key"
        prepend-icon="mdi-plus"
        :text="t('blocks.addKey')"
        @click="addKey"
      />
    </template>

    <v-text-field
      v-else-if="block.op === 'format'"
      class="text-mono"
      data-test="block-template"
      :hint="t('blocks.templateHint')"
      :label="t('blocks.template')"
      :model-value="block.template"
      persistent-hint
      :readonly="!canEdit"
      @update:model-value="template => set({ template })"
    />

    <template v-else-if="block.op === 'substring'">
      <number-field :label="t('blocks.start')" :model-value="block.start" :readonly="!canEdit" @update:model-value="start => set({ start: whole(start, 1, 1e9) })" />

      <number-field
        :label="t('blocks.length')"
        :model-value="block.length"
        optional
        :readonly="!canEdit"
        @update:model-value="length => set({ length: length === undefined ? undefined : whole(length, 0, 1e9) })"
      />
    </template>

    <template v-else-if="block.op === 'split'">
      <v-text-field
        class="text-mono"
        :label="t('blocks.separator')"
        :model-value="block.separator"
        :readonly="!canEdit"
        @update:model-value="separator => set({ separator })"
      />

      <number-field :label="t('blocks.part')" :model-value="block.part" :readonly="!canEdit" @update:model-value="part => set({ part: whole(part, 1, 1e9) })" />
    </template>

    <v-select
      v-else-if="block.op === 'case'"
      :items="cases"
      :label="t('blocks.to')"
      :model-value="block.to"
      :readonly="!canEdit"
      @update:model-value="to => set({ to })"
    />

    <template v-else-if="block.op === 'textTest'">
      <v-select
        :items="textTests"
        :label="t('blocks.test')"
        :model-value="block.test"
        :readonly="!canEdit"
        @update:model-value="test => set({ test })"
      />

      <v-text-field
        v-if="!node.inputs[1]"
        :label="t('blocks.text')"
        :model-value="block.text"
        :readonly="!canEdit"
        @update:model-value="text => set({ text })"
      />
    </template>

    <template v-else-if="block.op === 'replace'">
      <v-text-field :label="t('blocks.find')" :model-value="block.find" :readonly="!canEdit" @update:model-value="find => set({ find })" />
      <v-text-field :label="t('blocks.replaceWith')" :model-value="block.with" :readonly="!canEdit" @update:model-value="text => set({ with: text })" />
    </template>

    <template v-else-if="block.op === 'registers'">
      <v-select
        :items="registerTypes"
        :label="t('blocks.registerType')"
        :model-value="block.type"
        :readonly="!canEdit"
        @update:model-value="type => set({ type })"
      />

      <v-select
        :hint="t('blocks.orderHint')"
        :items="orders"
        :label="t('blocks.wordOrder')"
        :model-value="block.order"
        persistent-hint
        :readonly="!canEdit"
        @update:model-value="order => set({ order })"
      />
    </template>

    <number-field
      v-else-if="block.op === 'bit'"
      :label="t('blocks.bit')"
      :model-value="block.bit"
      :readonly="!canEdit"
      @update:model-value="bit => set({ bit: whole(bit, 0, 52) })"
    />

    <template v-else-if="block.op === 'lua'">
      <div class="text-label-large">{{ t('blocks.code') }}</div>

      <lua-code
        data-test="block-code"
        :editable="canEdit"
        :label="t('blocks.code')"
        :markers="codeMarkers"
        :min-lines="6"
        :model-value="block.code"
        @update:model-value="code => set({ code })"
      />

      <p v-if="syntaxError" class="text-body-small text-error" data-test="block-code-error">
        {{ syntaxError.message }} · {{ t('test.line', { line: syntaxError.line }) }}
      </p>

      <p class="text-body-small text-medium-emphasis">{{ t('blocks.codeHint') }}</p>
    </template>

    <p v-else class="text-body-medium text-medium-emphasis">{{ t(`blocks.about.${block.op}`) }}</p>
  </div>
</template>

<script lang="ts" setup>
  import type { CodeMarker } from '../LuaCode.vue'
  import type { Block, FlowNode } from '../model/flow'
  import { computed, onBeforeUnmount, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { runLua } from '../lua-runner'
  import LuaCode from '../LuaCode.vue'
  import { aggregateFunctions as aggregateValues, arithmeticOperators as arithmeticValues, caseTargets, compareOperators as compareValues, convertTargets, inputCount, maxInputs, registerOrders, registerTypes, textTests as textTestValues } from '../model/flow'
  import { functionCheck, parsePath } from '../model/flow-lua'
  import { units, unitsLike } from '../model/lua-blocks'
  import { issueMarkers } from '../model/lua-check'
  import { operatorText, parseConstant } from './blocks'
  import NumberField from './NumberField.vue'

  // The settings of one block, in the details drawer. Settings that an
  // input replaces while it is wired (a number to compare with, a fallback)
  // are left out then.

  const props = defineProps<{ node: FlowNode, canEdit: boolean }>()
  // Removing a JSON object's key removes its input too (`remove-input`), so the keys after it keep their wires.
  const emit = defineEmits<{ 'update': [block: Block], 'remove-input': [position: number] }>()
  const { t } = useI18n()

  const block = computed(() => props.node.block)
  // The template's checks of `block.op` do not reach its handlers: a change is a patch of the block as it is.
  const set = (patch: Record<string, unknown>) => emit('update', { ...props.node.block, ...patch } as Block)
  type Of<Op extends Block['op']> = Extract<Block, { op: Op }>
  const as = <Op extends Block['op']>() => props.node.block as Of<Op>

  function setUnitFrom (from: string) {
    const { to } = as<'unit'>()
    set({ from, to: unitsLike(from).includes(to) ? to : unitsLike(from)[0] ?? from })
  }

  const setEntry = (row: number, entry: { from: string, to: string }) => set({ entries: as<'map'>().entries.map((existing, index) => index === row ? entry : existing) })
  const removeEntry = (row: number) => set({ entries: as<'map'>().entries.filter((_, index) => index !== row) })
  const addEntry = () => set({ entries: [...as<'map'>().entries, { from: '', to: '' }] })
  const setKey = (position: number, name: string) => set({ keys: as<'jsonObject'>().keys.map((existing, index) => index === position ? name : existing) })
  const addKey = () => set({ keys: [...as<'jsonObject'>().keys, `value${as<'jsonObject'>().keys.length + 1}`] })

  const unitNames = Object.keys(units)
  const operators = (values: readonly string[]) => values.map(value => ({ title: operatorText[value]!, value }))
  const arithmeticOperators = operators(arithmeticValues)
  const compareOperators = operators(compareValues)
  const options = <T extends string>(values: readonly T[], key: string) => computed(() => values.map(value => ({ title: t(`${key}.${value}`), value })))
  const aggregateFunctions = options(aggregateValues, 'blocks.aggregate')
  const conversions = options(convertTargets, 'blocks.type')
  const cases = options(caseTargets, 'blocks.case')
  const textTests = options(textTestValues, 'blocks.textTest')
  const orders = options(registerOrders, 'blocks.order')

  // What the checks find in a Lua block's code, by its own lines.
  // A function block's code compiled on its own while it is typed, so a syntax error shows at its line before the block runs.
  const syntaxError = ref<CodeMarker>()
  let checkTimer: ReturnType<typeof setTimeout> | undefined
  let latestCheck = 0
  watch(() => (block.value.op === 'lua' ? functionCheck(block.value.code, inputCount(props.node)) : undefined), script => {
    clearTimeout(checkTimer)
    const id = ++latestCheck
    if (script === undefined) {
      syntaxError.value = undefined
      return
    }
    checkTimer = setTimeout(async () => {
      const result = await runLua(script, {})
      if (id !== latestCheck) {
        return
      }
      const lines = as<'lua'>().code.split('\n').length
      // The code starts on line 2; an error at the closing `end` belongs to its last line.
      syntaxError.value = !result.ok && result.line !== undefined
        ? { line: Math.min(Math.max(1, result.line - 1), lines), severity: 'error', message: result.error }
        : undefined
    }, 400)
  }, { immediate: true })
  onBeforeUnmount(() => clearTimeout(checkTimer))

  const codeMarkers = computed<CodeMarker[]>(() => block.value.op === 'lua'
    ? [...issueMarkers(block.value.code, t), ...(syntaxError.value ? [syntaxError.value] : [])]
    : [])

  /** A whole number within bounds; the lower bound where none was typed. */
  const whole = (value: number | undefined, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value ?? min)))
</script>
