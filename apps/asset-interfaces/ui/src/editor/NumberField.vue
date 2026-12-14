<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-text-field
    v-model="draft"
    :clearable="optional"
    inputmode="decimal"
    :label="label"
    min-width="120"
    :readonly="readonly"
    @blur="commit"
    @click:clear="clear"
    @keydown.enter="commit"
  />
</template>

<script lang="ts" setup>
  import { nextTick, ref, watch } from 'vue'

  // A number typed as text and taken on Enter or when the field is left, so
  // `-` or `1e` on the way to a number are not taken as zero. Empty is no
  // number where it is `optional`, otherwise the last number stays.

  const props = defineProps<{ label: string, optional?: boolean, readonly?: boolean }>()
  const value = defineModel<number | undefined>({ required: true })

  const draft = ref(value.value === undefined ? '' : String(value.value))
  watch(value, next => (draft.value = next === undefined ? '' : String(next)))

  async function commit () {
    const text = draft.value.trim().replace(',', '.')
    if (text === '') {
      if (props.optional) {
        value.value = undefined
      } else {
        draft.value = value.value === undefined ? '' : String(value.value)
      }
      return
    }
    const number = Number(text)
    if (Number.isFinite(number)) {
      value.value = number
      // The parent may limit the number (or keep the one it had): show what it took.
      await nextTick()
      draft.value = value.value === undefined ? '' : String(value.value)
    } else {
      draft.value = value.value === undefined ? '' : String(value.value)
    }
  }

  function clear () {
    draft.value = ''
    void commit()
  }
</script>
