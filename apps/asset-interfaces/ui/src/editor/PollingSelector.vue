<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- As the time series view's auto refresh: a button with the interval, a menu to set it. -->
  <v-menu v-model="open" :close-on-content-click="false" location="bottom start" width="min(340px, calc(100vw - 32px))">
    <template #activator="{ props: menuProps }">
      <v-btn :data-test="dataTest" prepend-icon="mdi-timer-outline" v-bind="menuProps">
        {{ label }}
        <v-icon end icon="mdi-menu-down" />
      </v-btn>
    </template>

    <v-card>
      <v-card-title class="text-title-small">{{ title }}</v-card-title>

      <v-card-text class="d-flex flex-column ga-3">
        <div class="text-body-small text-medium-emphasis">{{ hint }}</div>

        <v-switch v-model="enabled" :disabled="readonly" :label="switchLabel" />

        <div class="d-flex ga-3 align-center">
          <v-text-field
            v-model.number="amount"
            :aria-label="t('polling.every')"
            :disabled="!enabled || readonly"
            hide-details
            :label="t('polling.every')"
            min="0"
            step="0.1"
            type="number"
          />

          <v-btn-toggle v-model="unit" class="flex-shrink-0" :disabled="!enabled || readonly" mandatory>
            <v-btn
              v-for="option in units"
              :key="option.unit"
              :aria-label="t(`polling.unit.${option.unit}`)"
              :text="option.short"
              :value="option.unit"
            />
          </v-btn-toggle>
        </div>

        <!-- Applied here, at the apps' button density: a menu needs no action bar. -->
        <div v-if="!readonly" class="d-flex justify-end">
          <v-btn-primary :disabled="enabled && !(seconds > 0)" :text="t('editor.apply')" @click="apply" />
        </div>
      </v-card-text>
    </v-card>
  </v-menu>
</template>

<script lang="ts" setup>
  import { computed, ref, watch } from 'vue'
  import { closeOnBlur } from '../closeOnBlur'
  import { useI18n } from '../i18n'

  // A polling interval in seconds, as AIMC stores it: the mapping's default
  // (`fallback` undefined), or a source's own interval, which falls back to
  // the mapping's default (`fallback`). Shown in seconds, minutes or hours.

  const props = defineProps<{
    modelValue: number | undefined
    /** For a source: the mapping's default it falls back to (`null` when the mapping has none). */
    fallback?: number | null
    hint: string
    readonly: boolean
    dataTest?: string
  }>()
  const emit = defineEmits<{ 'update:model-value': [seconds: number | undefined] }>()
  const { t } = useI18n()

  type Unit = 's' | 'min' | 'h'
  const units: Array<{ unit: Unit, short: string, factor: number }> = [
    { unit: 's', short: 's', factor: 1 },
    { unit: 'min', short: 'min', factor: 60 },
    { unit: 'h', short: 'h', factor: 3600 },
  ]

  const isSource = computed(() => props.fallback !== undefined)
  const title = computed(() => isSource.value ? t('polling.sourceTitle') : t('polling.defaultTitle'))
  const switchLabel = computed(() => isSource.value ? t('polling.own') : t('polling.hasDefault'))

  /** `90` → `1.5 min`, `2` → `2 s`. */
  function format (seconds: number): string {
    const best = units.findLast(option => seconds >= option.factor && Number.isInteger(Math.round(seconds / option.factor * 100) / 100)) ?? units[0]!
    return `${Math.round(seconds / best.factor * 100) / 100} ${best.short}`
  }

  const label = computed(() => {
    if (props.modelValue !== undefined) {
      return t('polling.everyValue', { interval: format(props.modelValue) })
    }
    if (!isSource.value) {
      return t('polling.noDefault')
    }
    return props.fallback === null || props.fallback === undefined ? t('polling.none') : t('polling.inherited', { interval: format(props.fallback) })
  })

  const open = ref(false)
  closeOnBlur(open)
  const enabled = ref(false)
  const amount = ref(1)
  const unit = ref<Unit>('s')
  const seconds = computed(() => Number(amount.value) * units.find(option => option.unit === unit.value)!.factor)

  function reset () {
    enabled.value = props.modelValue !== undefined
    const value = props.modelValue ?? props.fallback ?? 1
    const best = units.findLast(option => value >= option.factor && Number.isInteger(value / option.factor)) ?? units[0]!
    unit.value = best.unit
    amount.value = value / best.factor
  }

  watch(open, value => value && reset())

  function apply () {
    emit('update:model-value', enabled.value ? seconds.value : undefined)
    open.value = false
  }
</script>
