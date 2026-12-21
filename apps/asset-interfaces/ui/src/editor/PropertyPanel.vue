<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column h-100" data-test="property-panel">
    <v-toolbar class="px-1 flex-shrink-0">
      <v-toolbar-title class="text-title-medium">{{ heading }}</v-toolbar-title>

      <v-btn
        :aria-label="t('editor.close')"
        data-test="property-close"
        icon="mdi-close"
        size="small"
        @click="emit('close')"
      />
    </v-toolbar>

    <v-divider />

    <div class="flex-grow-1 overflow-y-auto px-4">
      <form-section :title="t('editor.section.identity')">
        <v-text-field
          v-model="state.name"
          :autofocus="target.mode === 'add'"
          data-test="property-name"
          :hint="t('editor.nameHint')"
          :label="t('editor.idShort')"
          persistent-hint
          :readonly="!canEdit"
        />

        <v-text-field v-model="state.title" data-test="property-title" :label="t('editor.title')" :readonly="!canEdit" />

        <v-text-field
          v-model="state.key"
          :hint="t('editor.keyHint')"
          :label="t('editor.key')"
          persistent-hint
          :readonly="!canEdit"
        />
      </form-section>

      <form-section :last="!topLevel && item.binding !== 'can'" :title="t('editor.section.value')">
        <v-select
          v-model="state.type"
          clearable
          data-test="property-type"
          :items="types"
          :label="t('aid.type')"
          :readonly="!canEdit"
        >
          <template #item="{ props: itemProps, item: type }">
            <v-list-item v-bind="itemProps" :prepend-icon="typeIcon(type)" />
          </template>
        </v-select>

        <v-combobox
          v-model="state.unit"
          clearable
          data-test="property-unit"
          :hint="t('editor.unitHint')"
          :items="units"
          :label="t('aid.unit')"
          persistent-hint
          :readonly="!canEdit"
        />

        <div class="d-flex ga-3">
          <v-text-field v-model="state.min" :label="t('editor.min')" :readonly="!canEdit" />
          <v-text-field v-model="state.max" :label="t('editor.max')" :readonly="!canEdit" />
        </div>

        <v-text-field v-model="state.defaultValue" :label="t('editor.default')" :readonly="!canEdit" />

        <v-switch
          v-model="state.observable"
          data-test="property-observable"
          :hint="t('editor.observableHint')"
          :label="t('editor.observable')"
          persistent-hint
          :readonly="!canEdit"
        />
      </form-section>

      <form-section v-if="topLevel || item.binding === 'can'" :hint="t(`editor.formHint.${item.binding ?? 'other'}`)" last :title="t('editor.form')">
        <opc-ua-node-field v-if="item.binding === 'opcua'" v-model="state.href" :readonly="!canEdit" />

        <v-text-field
          v-else-if="topLevel && (!isExtension(item.binding) || state.href)"
          v-model="state.href"
          data-test="property-href"
          :hint="resolved ? t('editor.resolvesTo', { address: resolved }) : undefined"
          :label="t(`editor.href.${item.binding === 'mtconnect' || item.binding === 'ethernetip' ? 'other' : item.binding ?? 'other'}`)"
          persistent-hint
          :placeholder="item.binding === 'can' ? 'can://0x123' : undefined"
          :readonly="!canEdit"
        />

        <term-field
          v-for="term in formTerms"
          :key="term.idShort"
          :can-edit="canEdit"
          :term="term"
          :value="state.terms[term.idShort]"
          @update="value => (state.terms[term.idShort] = value)"
        />

        <template v-if="item.binding === 'can' && state.type === 'string'">
          <div v-for="(pair, index) in state.labels" :key="index" class="d-flex ga-2 align-center">
            <v-text-field v-model="pair.code" :label="t('editor.canCode')" :readonly="!canEdit" />
            <v-text-field v-model="pair.label" :label="t('editor.canLabel')" :readonly="!canEdit" />

            <v-btn
              v-if="canEdit"
              :aria-label="t('editor.canRemove')"
              icon="mdi-delete-outline"
              @click="state.labels.splice(index, 1)"
            />
          </div>

          <v-btn v-if="canEdit" prepend-icon="mdi-plus" variant="tonal" @click="state.labels.push({ code: '', label: '' })">{{ t('editor.canAdd') }}</v-btn>
        </template>

        <v-select
          v-if="item.binding === 'bacnet'"
          v-model="state.bacnetType"
          :clearable="!existing?.form?.terms.some(term => term.keepBacnetType)"
          data-test="bacnet-data-type"
          :items="['Real', 'Double', 'Unsigned', 'Signed', 'Enumerated', 'Boolean', 'String']"
          :label="t('term.type')"
          :readonly="!canEdit"
        />

        <v-combobox
          v-if="!isExtension(item.binding) && item.binding !== 'can'"
          v-model="state.contentType"
          clearable
          data-test="property-content-type"
          :items="['application/json', 'application/octet-stream', 'text/plain', ...(item.binding === 'mqtt' ? [sparkplugContentType] : [])]"
          :label="t('aid.contentType')"
          :readonly="!canEdit"
        />

        <v-text-field
          v-if="sparkplug"
          v-model="state.terms.sparkplug_metric"
          data-test="term-sparkplug_metric"
          :hint="state.terms.mqv_controlPacket === 'publish' ? 'spBv1.0/group/DCMD/node/device' : 'spBv1.0/group/DDATA/node/device'"
          :label="t('term.sparkplug_metric')"
          persistent-hint
          :readonly="!canEdit"
        />

        <v-text-field v-if="!isExtension(item.binding) && item.binding !== 'can'" v-model="state.subprotocol" :label="t('editor.subprotocol')" :readonly="!canEdit" />

        <!-- The stored property's value, read once through DataLink (ADR 0062). -->
        <div v-if="read && target.mode === 'edit'" class="d-flex flex-column ga-2">
          <v-btn
            class="align-self-start"
            data-test="read-once"
            :disabled="dirty"
            :loading="read.loading"
            prepend-icon="mdi-play-outline"
            :text="t('datalink.readOnce')"
            @click="emit('read')"
          />

          <v-alert
            v-if="read.result"
            data-test="read-once-result"
            density="compact"
            :text="read.result.text"
            :type="read.result.ok ? 'success' : 'error'"
          />
        </div>
      </form-section>
    </div>

    <!-- Always in view below the scrolling form, as Studio's details drawer has it. -->
    <div v-if="canEdit" class="bg-surface border-t px-4 py-3 d-flex align-center ga-2 flex-shrink-0">
      <v-chip v-if="dirty" color="warning" :text="t('editor.unapplied')" />
      <v-spacer />
      <v-btn data-test="property-cancel" :text="target.mode === 'add' ? t('editor.cancel') : t('editor.discard')" @click="target.mode === 'add' ? emit('close') : reset()" />
      <v-btn-primary data-test="property-apply" :disabled="!state.name.trim() || (!dirty && target.mode === 'edit')" :text="target.mode === 'add' ? t('editor.create') : t('editor.apply')" @click="apply" />
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { AidInterface, AidProperty } from '../model/aid'
  import type { PropertyFields } from '../model/aid-edit'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed, reactive, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { bacnetType, flatProperties, resolveHref } from '../model/aid'
  import { addProperty, renameProperty, setCanSignal, setFormFields, setPropertyFields } from '../model/aid-edit'
  import { bindingOf, isExtension, isSparkplug, sparkplugContentType } from '../model/bindings'
  import { canLabels, canTerms } from '../model/can'
  import FormSection from './FormSection.vue'
  import OpcUaNodeField from './OpcUaNodeField.vue'
  import { typeIcon } from './presentation'
  import TermField from './TermField.vue'

  /** A new property below an interface or object property, or an existing one. */
  export type PanelTarget = { mode: 'add', parentPath: string } | { mode: 'edit', path: string }

  // A property in the editor's details drawer, as Studio edits elements: its
  // identity, its value's schema (type, unit, range, …) and, for properties
  // of the interface itself, where the value is in the asset (href) with
  // the binding's terms, such as the HTTP method, the MQTT QoS or the Modbus
  // function. Nested properties of objects have no form of their own.
  // Changes apply to the draft with Apply (Create for a new one).

  const props = defineProps<{
    item: AidInterface
    target: PanelTarget
    canEdit: boolean
    /** Read once through DataLink, where one is bound: the read in flight and its outcome. */
    read?: { loading: boolean, result?: { ok: boolean, text: string } }
  }>()
  const emit = defineEmits<{ apply: [apply: (submodel: JsonObject) => string], close: [], dirty: [dirty: boolean], read: [] }>()
  const { t } = useI18n()

  const types = ['number', 'integer', 'boolean', 'string', 'object', 'array', 'null']
  const units = ['V', 'A', 'W', 'kW', 'kWh', 'Wh', 'Hz', 'Cel', 'K', 'Pa', 'bar', 'm', 'mm', 's', 'ms', 'min', 'h', '%', 'rpm', 'm/s', 'l/min', 'kg']

  const existing = computed<AidProperty | undefined>(() => props.target.mode === 'edit'
    ? flatProperties(props.item.properties).find(property => property.path === (props.target as { path: string }).path)
    : undefined)
  const topLevel = computed(() => props.target.mode === 'add'
    ? props.target.parentPath === props.item.path
    : props.item.properties.some(property => property.path === existing.value?.path))
  function applies (name: string): boolean {
    if (props.item.binding === 'can') {
      return state.type !== 'object' && (name !== 'canv_valueOffset' || state.type === 'number' || state.type === 'integer')
    }
    if (['enip_class', 'enip_instance', 'enip_attribute'].includes(name)) {
      return !state.terms.enip_tag || !!state.terms[name]
    }
    if (name === 's7_db') {
      return state.terms.s7_area === 'DB'
    }
    if (name === 's7_bit') {
      return state.terms.s7_type === 'BOOL'
    }
    return name !== 's7_length' || state.terms.s7_type === 'STRING'
  }
  const formTerms = computed(() => {
    const binding = props.item.binding
    const terms = binding ? bindingOf(binding).formTerms.filter(term => applies(term.idShort) && term.valueType !== 'collection' && term.valueType !== 'reference') : []
    // Let the operator correct a conflicting imported method. New forms always use GET.
    if (binding === 'mtconnect' && state.terms.htv_methodName && state.terms.htv_methodName !== 'GET') {
      const method = bindingOf('http').formTerms.find(term => term.idShort === 'htv_methodName')!
      terms.push({ ...method, values: ['GET'] })
    }
    return terms
  })
  const heading = computed(() => props.target.mode === 'add' ? t('editor.newProperty') : (existing.value?.title || existing.value?.idShort || ''))

  /** New properties start with the terms most devices need. */
  const defaults: Record<string, Record<string, string>> = {
    s7: { s7_area: 'DB' },
    bacnet: { bacv_useService: 'ReadProperty' },
    http: { htv_methodName: 'GET' },
    mqtt: { mqv_controlPacket: 'subscribe' },
    modbus: { modv_function: 'readHoldingRegisters' },
  }

  function initial () {
    const source = existing.value
    const terms = props.item.binding === 'can' && source ? canTerms(props.item, source) : source?.form?.terms
    return {
      labels: canLabels(terms),
      name: source?.idShort ?? '',
      title: source?.title ?? '',
      key: source?.key ?? '',
      type: source?.type ?? null as string | null,
      unit: source?.unit ?? null as string | null,
      observable: source?.observable ?? false,
      min: source?.min ?? '',
      max: source?.max ?? '',
      defaultValue: source?.defaultValue ?? '',
      bacnetType: bacnetType(source) ?? null as string | null,
      href: source?.form?.href ?? '',
      contentType: source?.form?.contentType ?? null as string | null,
      subprotocol: source?.form?.subprotocol ?? '',
      // Only terms with a value: Apply removes a term set to none, and
      // collections and references such as iolv_payloadMapping have none.
      terms: Object.fromEntries((terms ?? Object.entries(source ? {} : defaults[props.item.binding ?? ''] ?? {}).map(([idShort, value]) => ({ idShort, value })))
        .filter(term => term.value !== undefined)
        .map(term => [term.idShort, term.value])) as Record<string, string | undefined>,
    }
  }

  const state = reactive(initial())
  const sparkplug = computed(() => props.item.binding === 'mqtt' && isSparkplug(state.contentType || props.item.contentType))
  const start = JSON.stringify(state)
  const dirty = computed(() => JSON.stringify(state) !== start)
  // The editor asks before closing or switching while the panel has changes.
  watch(dirty, value => emit('dirty', value))

  function reset () {
    Object.assign(state, JSON.parse(start))
  }

  const resolved = computed(() => {
    const address = resolveHref(props.item.base, state.href.trim() || undefined)
    return address && address !== state.href.trim() ? address : undefined
  })

  function apply () {
    const fields: PropertyFields = {
      title: state.title.trim() || undefined,
      key: state.key.trim() || undefined,
      type: state.type ?? undefined,
      unit: state.unit?.trim() || undefined,
      // AID's observable defaults to false: only a true one is written.
      observable: state.observable ? true : undefined,
      min: state.min.trim() || undefined,
      max: state.max.trim() || undefined,
      defaultValue: state.defaultValue.trim() || undefined,
    }
    const form = {
      href: state.href.trim() || undefined,
      contentType: state.contentType ?? undefined,
      subprotocol: state.subprotocol.trim() || undefined,
      ...(state.bacnetType === (bacnetType(existing.value) ?? null) ? {} : { bacnetType: state.bacnetType }),
      terms: { ...state.terms },
    }
    if (props.item.binding === 's7') {
      for (const name of Object.keys(form.terms)) {
        if (!applies(name)) {
          form.terms[name] = undefined
        }
      }
    }
    if (props.item.binding === 'mqtt' && !sparkplug.value) {
      form.terms.sparkplug_metric = undefined
    }
    const name = state.name.trim()
    const target = props.target
    const isTopLevel = topLevel.value
    emit('apply', submodel => {
      const path = target.mode === 'add'
        ? addProperty(submodel, target.parentPath, name, fields, isTopLevel ? form : undefined)
        : renameProperty(submodel, target.path, name)
      if (target.mode === 'edit') {
        setPropertyFields(submodel, path, fields)
        if (isTopLevel) {
          setFormFields(submodel, path, form)
        }
      }
      if (props.item.binding === 'can') {
        const terms = fields.type === 'object' ? {} : { ...form.terms, canv_valueOffset: applies('canv_valueOffset') ? form.terms.canv_valueOffset : undefined }
        setCanSignal(submodel, path, terms, fields.type === 'string' ? state.labels : [])
      }
      return path
    })
  }
</script>
