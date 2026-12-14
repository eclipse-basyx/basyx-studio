<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-select
    v-if="term.valueType === 'xs:boolean'"
    clearable
    :data-test="`term-${term.idShort}`"
    :items="['true', 'false']"
    :label="label"
    :model-value="value ?? null"
    :readonly="!canEdit"
    @update:model-value="update"
  />

  <v-combobox
    v-else-if="term.values"
    clearable
    :data-test="`term-${term.idShort}`"
    :items="term.values"
    :label="label"
    :model-value="value ?? null"
    :readonly="!canEdit"
    @update:model-value="update"
  />

  <v-text-field
    v-else
    :data-test="`term-${term.idShort}`"
    :label="label"
    :model-value="value ?? ''"
    :readonly="!canEdit"
    :type="numeric ? 'number' : 'text'"
    @update:model-value="update"
  />
</template>

<script lang="ts" setup>
  import type { Term } from '../model/bindings'
  import { computed } from 'vue'
  import { useI18n } from '../i18n'

  // A binding term of a form or an endpoint (`mqv_qos`, `modv_function`): a
  // choice for booleans and fixed vocabularies, a field otherwise. The label
  // is the term without the binding's prefix, as the protocol shows it.

  const props = defineProps<{ term: Term, value: string | undefined, canEdit: boolean }>()
  const emit = defineEmits<{ update: [value: string | undefined] }>()
  const { t } = useI18n()

  const name = computed(() => props.term.idShort.replace(/^[a-z]+v_/, ''))
  const label = computed(() => {
    const key = `term.${name.value}`
    const translated = t(key)
    return translated === key ? name.value : translated
  })
  const numeric = computed(() => /integer|double/.test(props.term.valueType))

  function update (value: string | null) {
    emit('update', value === null || value === '' ? undefined : String(value))
  }
</script>
