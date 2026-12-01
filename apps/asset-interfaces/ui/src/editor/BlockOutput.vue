<template>
  <v-card-section data-test="block-output">
    <v-card-item>
      <template #prepend>
        <v-avatar :color="target ? 'primary' : 'warning'" rounded="lg" size="36" variant="tonal">
          <v-icon :icon="target?.icon ?? 'mdi-help'" size="20" />
        </v-avatar>
      </template>

      <v-card-title class="text-body-large text-mono">{{ output.sinkId }}</v-card-title>
      <v-card-subtitle>{{ target ? `${target.title} · ${target.subtitle}` : t('blocks.noTarget') }}</v-card-subtitle>

      <template v-if="canEdit && !target" #append>
        <v-btn
          :aria-label="t('blocks.removeOutput')"
          data-test="remove-output"
          icon="mdi-delete-outline"
          @click="emit('remove')"
        />
      </template>
    </v-card-item>

    <v-divider />

    <v-card-text class="d-flex flex-column ga-3">
      <!-- Where the value starts: a source, sources combined, or a fixed value. -->
      <div class="d-flex align-start ga-2" data-test="block-start">
        <v-icon class="mt-4" :icon="startIcons[output.start.kind]" />

        <v-select
          class="flex-0-0"
          data-test="start-kind"
          :items="startKinds"
          :label="t('blocks.start')"
          :model-value="output.start.kind"
          :readonly="!canEdit"
          width="200"
          @update:model-value="setStartKind"
        />

        <v-select
          v-if="output.start.kind === 'source'"
          class="text-mono"
          data-test="start-source"
          :items="sourceIds"
          :label="t('blocks.source')"
          :model-value="output.start.id"
          :readonly="!canEdit"
          @update:model-value="id => setStart({ kind: 'source', id })"
        />

        <template v-else-if="output.start.kind === 'aggregate'">
          <v-select
            class="flex-0-0"
            :items="aggregateFunctions"
            :label="t('blocks.function')"
            :model-value="output.start.fn"
            :readonly="!canEdit"
            width="180"
            @update:model-value="fn => setStart({ ...aggregate, fn })"
          />

          <v-select
            chips
            class="text-mono"
            :items="sourceIds"
            :label="t('blocks.sources')"
            :model-value="output.start.ids"
            multiple
            :readonly="!canEdit"
            @update:model-value="ids => setStart({ ...aggregate, ids })"
          />
        </template>

        <v-text-field
          v-else
          :hint="t('blocks.constantHint')"
          :label="t('blocks.value')"
          :model-value="String(output.start.value)"
          :readonly="!canEdit"
          @update:model-value="text => setStart({ kind: 'constant', value: parseConstant(text) })"
        />
      </div>

      <!-- The steps, applied top to bottom. -->
      <div
        v-for="(step, position) in output.steps"
        :key="position"
        class="d-flex align-start ga-2"
        data-test="block-step"
      >
        <v-icon class="mt-4" :icon="stepIcons[step.op]" />
        <div class="text-body-medium mt-4 w-25 flex-shrink-0">{{ t(`blocks.step.${step.op}`) }}</div>

        <div class="d-flex align-start flex-wrap ga-2 flex-grow-1">
          <template v-if="step.op === 'linear'">
            <number-field :label="t('blocks.factor')" :model-value="step.factor" :readonly="!canEdit" @update:model-value="factor => setStep(position, { ...step, factor: factor ?? 1 })" />
            <number-field :label="t('blocks.offset')" :model-value="step.offset" :readonly="!canEdit" @update:model-value="offset => setStep(position, { ...step, offset: offset ?? 0 })" />
          </template>

          <template v-else-if="step.op === 'arithmetic' || step.op === 'compare'">
            <v-select
              class="flex-0-0"
              :items="step.op === 'arithmetic' ? arithmeticOperators : compareOperators"
              :label="t('blocks.operator')"
              :model-value="step.operator"
              :readonly="!canEdit"
              width="140"
              @update:model-value="operator => setStep(position, { ...step, operator } as Step)"
            />

            <v-select
              class="text-mono"
              :items="operandKinds"
              :label="t('blocks.with')"
              :model-value="step.operand.kind === 'source' ? `source:${step.operand.id}` : 'number'"
              :readonly="!canEdit"
              @update:model-value="kind => setStep(position, { ...step, operand: operandOf(kind) } as Step)"
            />

            <number-field
              v-if="step.operand.kind === 'number'"
              :label="t('blocks.number')"
              :model-value="step.operand.value"
              :readonly="!canEdit"
              @update:model-value="value => setStep(position, { ...step, operand: { kind: 'number', value: value ?? 0 } } as Step)"
            />
          </template>

          <template v-else-if="step.op === 'unit'">
            <v-autocomplete
              :items="unitNames"
              :label="t('blocks.from')"
              :model-value="step.from"
              :readonly="!canEdit"
              @update:model-value="from => setStep(position, { op: 'unit', from, to: unitsLike(from).includes(step.to) ? step.to : unitsLike(from)[0] ?? from })"
            />

            <v-autocomplete
              :items="unitsLike(step.from)"
              :label="t('blocks.to')"
              :model-value="step.to"
              :readonly="!canEdit"
              @update:model-value="to => setStep(position, { ...step, to })"
            />
          </template>

          <number-field
            v-else-if="step.op === 'round'"
            :label="t('blocks.digits')"
            :model-value="step.digits"
            :readonly="!canEdit"
            @update:model-value="digits => setStep(position, { op: 'round', digits: Math.max(0, Math.min(10, Math.round(digits ?? 0))) })"
          />

          <template v-else-if="step.op === 'clamp'">
            <number-field
              :label="t('blocks.min')"
              :model-value="step.min"
              optional
              :readonly="!canEdit"
              @update:model-value="min => setStep(position, { ...step, min })"
            />

            <number-field
              :label="t('blocks.max')"
              :model-value="step.max"
              optional
              :readonly="!canEdit"
              @update:model-value="max => setStep(position, { ...step, max })"
            />
          </template>

          <div v-else-if="step.op === 'map'" class="d-flex flex-column ga-2 flex-grow-1">
            <div v-for="(entry, row) in step.entries" :key="row" class="d-flex align-center ga-2">
              <v-text-field :label="t('blocks.when')" :model-value="entry.from" :readonly="!canEdit" @update:model-value="from => setEntry(position, step, row, { ...entry, from })" />
              <v-icon icon="mdi-arrow-right" />
              <v-text-field :label="t('blocks.then')" :model-value="entry.to" :readonly="!canEdit" @update:model-value="to => setEntry(position, step, row, { ...entry, to })" />

              <v-btn
                v-if="canEdit"
                :aria-label="t('blocks.removeEntry')"
                icon="mdi-close"
                size="small"
                @click="setStep(position, { ...step, entries: step.entries.filter((_, index) => index !== row) })"
              />
            </div>

            <div class="d-flex align-center ga-2">
              <v-text-field
                clearable
                :hint="t('blocks.otherwiseHint')"
                :label="t('blocks.otherwise')"
                :model-value="step.fallback ?? ''"
                :readonly="!canEdit"
                @update:model-value="fallback => setStep(position, { ...step, fallback: fallback || undefined })"
              />

              <v-btn
                v-if="canEdit"
                prepend-icon="mdi-plus"
                :text="t('blocks.addEntry')"
                @click="setStep(position, { ...step, entries: [...step.entries, { from: '', to: '' }] })"
              />
            </div>
          </div>

          <v-select
            v-else-if="step.op === 'convert'"
            :items="conversions"
            :label="t('blocks.to')"
            :model-value="step.to"
            :readonly="!canEdit"
            @update:model-value="to => setStep(position, { op: 'convert', to })"
          />

          <div v-else class="text-body-small text-medium-emphasis mt-4">{{ t(`blocks.about.${step.op}`) }}</div>
        </div>

        <v-menu v-if="canEdit">
          <template #activator="{ props: menuProps }">
            <v-btn
              :aria-label="t('editor.actions')"
              class="mt-2"
              data-test="step-menu"
              icon="mdi-dots-vertical"
              v-bind="menuProps"
            />
          </template>

          <v-list>
            <v-list-item :disabled="position === 0" prepend-icon="mdi-arrow-up" :title="t('blocks.moveUp')" @click="move(position, -1)" />
            <v-list-item :disabled="position === output.steps.length - 1" prepend-icon="mdi-arrow-down" :title="t('blocks.moveDown')" @click="move(position, 1)" />
            <v-divider />

            <v-list-item
              base-color="error"
              data-test="remove-step"
              prepend-icon="mdi-delete-outline"
              :title="t('blocks.removeStep')"
              @click="removeStep(position)"
            />
          </v-list>
        </v-menu>
      </div>

      <v-menu v-if="canEdit">
        <template #activator="{ props: menuProps }">
          <v-btn-secondary
            class="align-self-start"
            data-test="add-step"
            prepend-icon="mdi-plus"
            :text="t('blocks.addStep')"
            v-bind="menuProps"
          />
        </template>

        <v-list>
          <v-list-item
            v-for="op in stepOps"
            :key="op"
            :data-test="`add-step-${op}`"
            :prepend-icon="stepIcons[op]"
            :subtitle="t(`blocks.about.${op}`)"
            :title="t(`blocks.step.${op}`)"
            @click="addStep(op)"
          />
        </v-list>
      </v-menu>
    </v-card-text>
  </v-card-section>
</template>

<script lang="ts" setup>
  import type { AggregateFunction, Operand, OutputBlock, Start, Step, StepOp } from '../model/lua-blocks'
  import type { EndpointText } from './presentation'
  import { computed } from 'vue'
  import { useI18n } from '../i18n'
  import { units, unitsLike } from '../model/lua-blocks'
  import NumberField from './NumberField.vue'

  // The blocks of one target: where its value starts and the steps that
  // change it, top to bottom, each a row with its settings and a menu to
  // move or remove it.

  const props = defineProps<{
    output: OutputBlock
    /** The target with the output's SinkId; none if it was removed. */
    target: EndpointText | undefined
    sourceIds: string[]
    /** The unit of a source, if its interface states one. */
    unitOf: (sourceId: string) => string | undefined
    canEdit: boolean
  }>()
  const emit = defineEmits<{ update: [output: OutputBlock], remove: [] }>()
  const { t } = useI18n()

  const startIcons: Record<Start['kind'], string> = { source: 'mdi-import', aggregate: 'mdi-sigma', constant: 'mdi-numeric' }
  const stepIcons: Record<StepOp, string> = {
    linear: 'mdi-chart-line-variant',
    arithmetic: 'mdi-calculator-variant-outline',
    unit: 'mdi-swap-horizontal',
    round: 'mdi-decimal',
    clamp: 'mdi-arrow-collapse-vertical',
    abs: 'mdi-plus-minus-variant',
    compare: 'mdi-scale-balance',
    not: 'mdi-exclamation',
    map: 'mdi-format-list-bulleted-type',
    convert: 'mdi-format-text-variant',
  }
  const stepOps = Object.keys(stepIcons) as StepOp[]
  const unitNames = Object.keys(units)

  const startKinds = computed(() => (['source', 'aggregate', 'constant'] as const).map(kind => ({ title: t(`blocks.startKind.${kind}`), value: kind })))
  const aggregateFunctions = computed(() => (['sum', 'mean', 'min', 'max', 'all', 'any', 'countTrue'] as const).map(fn => ({ title: t(`blocks.aggregate.${fn}`), value: fn })))
  const arithmeticOperators = [{ title: '+', value: '+' }, { title: '−', value: '-' }, { title: '×', value: '*' }, { title: '÷', value: '/' }]
  const compareOperators = [{ title: '>', value: '>' }, { title: '≥', value: '>=' }, { title: '<', value: '<' }, { title: '≤', value: '<=' }, { title: '=', value: '==' }, { title: '≠', value: '~=' }]
  const conversions = computed(() => (['number', 'string', 'boolean'] as const).map(to => ({ title: t(`blocks.type.${to}`), value: to })))
  const operandKinds = computed(() => [{ title: t('blocks.number'), value: 'number' }, ...props.sourceIds.map(id => ({ title: id, value: `source:${id}` }))])

  /** The start as an aggregate, for the fields that change one part of it. */
  const aggregate = computed(() => props.output.start as { kind: 'aggregate', fn: AggregateFunction, ids: string[] })

  function update (change: Partial<OutputBlock>) {
    emit('update', { ...props.output, ...change })
  }

  function setStart (start: Start) {
    update({ start })
  }

  function setStartKind (kind: Start['kind']) {
    const first = props.sourceIds[0] ?? ''
    if (kind === 'source') {
      setStart({ kind, id: first })
    } else if (kind === 'aggregate') {
      setStart({ kind, fn: 'mean', ids: props.sourceIds.slice(0, 2) })
    } else {
      setStart({ kind, value: 0 })
    }
  }

  /** A fixed value as typed: a number, true or false, otherwise text. */
  function parseConstant (text: string): number | boolean | string {
    const trimmed = text.trim()
    if (trimmed === 'true' || trimmed === 'false') {
      return trimmed === 'true'
    }
    return trimmed !== '' && Number.isFinite(Number(trimmed)) ? Number(trimmed) : text
  }

  function operandOf (kind: string): Operand {
    return kind.startsWith('source:') ? { kind: 'source', id: kind.slice('source:'.length) } : { kind: 'number', value: 0 }
  }

  function setStep (position: number, step: Step) {
    update({ steps: props.output.steps.map((existing, index) => index === position ? step : existing) })
  }

  function setEntry (position: number, step: Extract<Step, { op: 'map' }>, row: number, entry: { from: string, to: string }) {
    setStep(position, { ...step, entries: step.entries.map((existing, index) => index === row ? entry : existing) })
  }

  function removeStep (position: number) {
    update({ steps: props.output.steps.filter((_, index) => index !== position) })
  }

  function move (position: number, by: -1 | 1) {
    const steps = [...props.output.steps]
    const [step] = steps.splice(position, 1)
    steps.splice(position + by, 0, step!)
    update({ steps })
  }

  /** The unit the value has where a step is added: the start's, changed by unit steps before it. */
  function currentUnit (): string | undefined {
    let unit = props.output.start.kind === 'source' ? props.unitOf(props.output.start.id) : undefined
    for (const step of props.output.steps) {
      if (step.op === 'unit') {
        unit = step.to
      }
    }
    return unit && units[unit] ? unit : undefined
  }

  function newStep (op: StepOp): Step {
    switch (op) {
      case 'linear': { return { op, factor: 1, offset: 0 } }
      case 'arithmetic': { return { op, operator: '*', operand: { kind: 'number', value: 1 } } }
      case 'unit': {
        const from = currentUnit() ?? 'W'
        return { op, from, to: unitsLike(from)[0] ?? from }
      }
      case 'round': { return { op, digits: 2 } }
      case 'clamp': { return { op, min: 0 } }
      case 'compare': { return { op, operator: '>', operand: { kind: 'number', value: 0 } } }
      case 'map': { return { op, entries: [{ from: '0', to: 'off' }, { from: '1', to: 'on' }] } }
      case 'convert': { return { op, to: 'number' } }
      default: { return { op } as Step }
    }
  }

  function addStep (op: StepOp) {
    update({ steps: [...props.output.steps, newStep(op)] })
  }
</script>
