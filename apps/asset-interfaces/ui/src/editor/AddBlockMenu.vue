<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-menu max-height="480">
    <template #activator="{ props: menuProps }">
      <slot name="activator" :props="menuProps" />
    </template>

    <v-list>
      <template v-for="(family, index) in blockFamilies" :key="family">
        <v-divider v-if="index > 0" />
        <v-list-subheader>{{ t(`blocks.family.${family}`) }}</v-list-subheader>

        <v-list-item
          v-for="op in opsOf(family)"
          :key="op"
          :data-test="`add-block-${op}`"
          :prepend-icon="blockKinds[op].icon"
          :subtitle="t(`blocks.about.${op}`)"
          :title="t(`blocks.op.${op}`)"
          @click="emit('add', blockKinds[op].create())"
        />
      </template>
    </v-list>
  </v-menu>
</template>

<script lang="ts" setup>
  import type { Block, BlockFamily, BlockOp } from '../model/flow'
  import { useI18n } from '../i18n'
  import { blockFamilies, blockKinds } from '../model/flow'

  // The blocks by family, to add one to a transformation or to put one on a
  // wire. The activator is the caller's.

  const emit = defineEmits<{ add: [block: Block] }>()
  const { t } = useI18n()

  const opsOf = (family: BlockFamily) => (Object.keys(blockKinds) as BlockOp[]).filter(op => blockKinds[op].family === family)
</script>
