<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- An href that is no node ID stays text, so nothing is lost. -->
  <v-text-field
    v-if="!editable"
    v-model="href"
    data-test="property-href"
    :hint="t('opcua.notNodeId')"
    :label="t('editor.href.opcua')"
    persistent-hint
    :readonly="readonly"
  />

  <div v-else class="d-flex flex-column ga-3" data-test="opcua-node">
    <div class="d-flex ga-3">
      <v-text-field
        v-model="parts.namespace"
        data-test="opcua-namespace"
        :hint="t('opcua.namespaceHint')"
        :label="t('opcua.namespace')"
        persistent-hint
        placeholder="0"
        :readonly="readonly"
      />

      <v-select
        v-model="parts.type"
        class="flex-0-0"
        data-test="opcua-type"
        :items="types"
        :label="t('opcua.type')"
        :readonly="readonly"
        width="170"
      />
    </div>

    <v-text-field
      v-model="parts.identifier"
      class="text-mono"
      data-test="opcua-identifier"
      :error-messages="problem ? t(`opcua.problem.${problem}`) : undefined"
      :hint="href ? t('opcua.href', { href }) : undefined"
      :label="t('opcua.identifier')"
      persistent-hint
      :readonly="readonly"
    />
  </div>
</template>

<script lang="ts" setup>
  import type { NodeIdType } from '../model/opcua'
  import { computed, reactive, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { hrefOfNodeId, nodeIdOfHref, nodeIdProblem } from '../model/opcua'

  // Where an OPC UA property is in the server: its node ID, as namespace,
  // identifier type and identifier, written to the form's href as the WoT
  // OPC UA binding has it (`?id=ns=2;s=Temperature`). The browse path is a
  // term of its own in the form below.

  defineProps<{ readonly?: boolean }>()
  const href = defineModel<string>({ required: true })
  const { t } = useI18n()

  const types = computed(() => (['i', 's', 'g', 'b'] as const).map(value => ({ title: t(`opcua.types.${value}`), value })))

  const initial = nodeIdOfHref(href.value)
  /** Parts are edited while the href is empty or a node ID. */
  const editable = ref(href.value.trim() === '' || initial !== undefined)
  const parts = reactive({ namespace: initial?.namespace ?? '', type: initial?.type ?? 's' as NodeIdType, identifier: initial?.identifier ?? '' })
  const problem = computed(() => parts.identifier === '' ? undefined : nodeIdProblem(parts))

  watch(parts, value => {
    href.value = value.identifier === '' ? '' : hrefOfNodeId(value, href.value)
  })
  // A change from outside (Discard, plain text that became a node ID) gets
  // the parts again; the field's own writes are recognised and left alone.
  watch(href, value => {
    if (editable.value && value === (parts.identifier === '' ? '' : hrefOfNodeId(parts, value))) {
      return
    }
    const node = nodeIdOfHref(value)
    if (value.trim() === '' || node) {
      Object.assign(parts, node ?? { namespace: '', type: 's', identifier: '' })
      editable.value = true
    } else {
      editable.value = false
    }
  })
</script>
