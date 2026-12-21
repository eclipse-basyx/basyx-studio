<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- In the side sheet, beside the interface's page. -->
  <div class="px-4" data-test="connection">
    <form-section :hint="item.binding === 'can' ? t('editor.canBusHint') : t('editor.endpointHint')" :title="t('editor.section.endpoint')">
      <v-text-field
        v-if="item.binding !== 'can' || item.base"
        data-test="field-base"
        :hint="item.binding === 'ethernetip' ? 'enip://plc.example.org:44818' : item.binding === 'mtconnect' ? 'https://agent.example.org/OKUMA' : item.binding === 's7' ? 's7://plc.example.org:102' : t('editor.baseHint')"
        :label="t('aid.base')"
        :model-value="item.base ?? ''"
        persistent-hint
        :readonly="!canEdit"
        @update:model-value="(value: string) => emit('change', submodel => setInterfaceField(submodel, item.path, 'base', value))"
      />

      <v-row>
        <v-col v-if="item.binding !== 'mtconnect' && item.binding !== 'ethernetip'" cols="12" md="6">
          <v-combobox
            :items="contentTypes"
            :label="t('aid.contentType')"
            :model-value="item.contentType ?? ''"
            :readonly="!canEdit"
            @update:model-value="value => emit('change', submodel => setInterfaceField(submodel, item.path, 'contentType', value ?? ''))"
          />
        </v-col>

        <v-col cols="12" md="6">
          <v-text-field
            :label="t('aid.protocolVersion')"
            :model-value="item.protocolVersion ?? ''"
            :readonly="!canEdit"
            @update:model-value="value => emit('change', submodel => setInterfaceField(submodel, item.path, 'protocolVersion', value))"
          />
        </v-col>
      </v-row>
    </form-section>

    <form-section v-if="endpointTerms.length > 0" :hint="t('editor.bindingHint', { protocol: bindingOf(item.binding!).label })" :title="t('editor.section.binding')">
      <v-row>
        <v-col v-for="term in endpointTerms" :key="term.idShort" cols="12" md="6">
          <term-field
            :can-edit="canEdit"
            :term="term"
            :value="termValue(item.endpointTerms, term.idShort)"
            @update="value => emit('change', submodel => setEndpointTerm(submodel, item.path, term.idShort, value))"
          />
        </v-col>
      </v-row>
    </form-section>

    <form-section last :title="t('editor.section.about')">
      <v-text-field
        data-test="field-title"
        :label="t('editor.title')"
        :model-value="item.title ?? ''"
        :readonly="!canEdit"
        @update:model-value="value => emit('change', submodel => setInterfaceField(submodel, item.path, 'title', value))"
      />

      <v-text-field
        :hint="t('editor.supportHint')"
        :label="t('aid.support')"
        :model-value="item.support ?? ''"
        persistent-hint
        :readonly="!canEdit"
        @update:model-value="value => emit('change', submodel => setInterfaceField(submodel, item.path, 'support', value))"
      />
    </form-section>
  </div>
</template>

<script lang="ts" setup>
  import type { AidInterface } from '../model/aid'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed } from 'vue'
  import { useI18n } from '../i18n'
  import { termValue } from '../model/aid'
  import { setEndpointTerm, setInterfaceField } from '../model/aid-edit'
  import { bindingOf } from '../model/bindings'
  import FormSection from './FormSection.vue'
  import TermField from './TermField.vue'

  // Where and how the asset is reached: the endpoint, the protocol's own
  // settings of the endpoint (Modbus byte order, …) and the interface's
  // title and support contact.

  const props = defineProps<{ item: AidInterface, canEdit: boolean }>()
  const emit = defineEmits<{ change: [apply: (submodel: JsonObject) => void] }>()
  const { t } = useI18n()

  const contentTypes = ['application/json', 'application/octet-stream', 'text/plain', 'application/xml', 'application/cbor']
  const endpointTerms = computed(() => props.item.binding ? bindingOf(props.item.binding).endpointTerms : [])
</script>
