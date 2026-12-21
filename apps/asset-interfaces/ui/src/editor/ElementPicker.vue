<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog
    max-width="880"
    :model-value="true"
    :persistent="!entered"
    :scrim="false"
    scrollable
    @after-enter="entered = true"
    @update:model-value="emit('close')"
  >
    <v-card data-test="element-picker">
      <v-card-header class="flex-shrink-0">
        <v-card-title>{{ title }}</v-card-title>
        <v-card-subtitle>{{ t(`picker.${mode}Hint`) }}</v-card-subtitle>
      </v-card-header>

      <v-divider />

      <div class="d-flex flex-wrap ga-3 pa-4 flex-shrink-0">
        <v-autocomplete
          v-model="shellId"
          data-test="picker-shell"
          hide-details
          :items="shellItems"
          :label="t('picker.shell')"
          :loading="loadingShells"
          max-width="420"
        />

        <v-text-field-search v-model="search" data-test="picker-search" :label="t('picker.search')" max-width="320" />
      </div>

      <v-divider />

      <v-card-text class="pa-0">
        <v-progress-linear v-if="loading" />

        <div v-else-if="groups.length === 0" class="pa-6 text-body-medium text-medium-emphasis">{{ t(mode === 'target' && targets === 'device' ? 'picker.targetDeviceNone' : `picker.${mode}None`) }}</div>

        <v-list v-else class="py-0" lines="two">
          <template v-for="group in groups" :key="group.key">
            <v-list-subheader class="d-flex align-center ga-2">
              <v-icon class="me-2" :icon="group.icon" size="small" />
              {{ group.title }}
            </v-list-subheader>

            <v-list-item
              v-for="entry in group.entries"
              :key="entry.key"
              :active="selected.has(entry.key)"
              color="primary"
              data-test="picker-entry"
              :disabled="taken.has(entry.key) || (selectedKind !== undefined && entry.kind !== selectedKind)"
              :subtitle="entry.subtitle"
              :title="entry.title"
              @click="toggle(entry)"
            >
              <template #prepend>
                <v-checkbox-btn v-if="multiple" class="me-2" :model-value="selected.has(entry.key) || taken.has(entry.key)" tabindex="-1" />

                <v-avatar class="me-3" rounded="lg" size="32" variant="tonal">
                  <v-icon :icon="entry.icon" size="18" />
                </v-avatar>
              </template>

              <template v-if="taken.has(entry.key)" #append>
                <v-chip :text="t('picker.inMapping')" />
              </template>
            </v-list-item>
          </template>
        </v-list>
      </v-card-text>

      <template v-if="multiple">
        <v-divider />

        <v-card-actions>
          <span class="text-body-medium text-medium-emphasis ms-2">{{ t('picker.selected', { count: selected.size }) }}</span>
          <v-spacer />
          <v-btn :text="t('editor.cancel')" @click="emit('close')" />
          <v-btn-primary data-test="picker-apply" :disabled="selected.size === 0" :text="t('picker.add', { count: selected.size })" @click="apply" />
        </v-card-actions>
      </template>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { AidInterface, AidProperty } from '../model/aid'
  import type { Reference } from '../model/references'
  import type { Catalog } from './catalog'
  import type { JsonObject, ShellSummary } from '@basyx/studio-sdk'
  import { computed, onMounted, ref, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { addressOf, aidVersionOf, flatProperties, readAid } from '../model/aid'
  import { aimcVersionOf } from '../model/aimc'
  import { bindingOf } from '../model/bindings'
  import { canAddress, canDisplayAddress, canParent } from '../model/can'
  import { semanticId } from '../model/elements'
  import { locate, referenceTo } from '../model/references'
  import { displayValue } from '../model/resolve'
  import { valueElements } from '../model/targets'
  import { bacnetProblem, deviceSinkProblems, enipAddress, mtconnectReads, s7Address, sparkplugProblem } from '../model/validate'
  import { shellName } from './catalog'

  /** An element the user picked, with a name for its ID in the mapping. */
  export interface PickedElement {
    reference: Reference
    name: string
  }

  // Picks the elements a mapping reads (sources) or writes (targets), in
  // the current shell or any other of the target: for sources the
  // properties of the shell's interfaces first, then any element with a
  // value (an AAS-to-AAS mapping); for targets the elements with a value of
  // the other submodels, then the interface properties DataLink can write
  // (ADR 0064). Elements already in the mapping are marked.

  const props = defineProps<{
    catalog: Catalog
    mode: 'source' | 'target'
    /** The shell to start in. */
    shellId: string | null
    /** References already in the mapping. */
    existing: Array<Reference | null>
    /** Pick several and confirm (adding), or one at a click (changing). */
    multiple: boolean
    /** A title of the caller's own, e.g. the step of adding a pair. */
    title?: string
    /** The kind of targets offered, once the mapping has a sink: AAS elements or AID properties; both without. */
    targets?: 'aas' | 'device'
    /** Offers elements already in the mapping again, for ordered writes to one property. */
    repeat?: boolean
  }>()
  const emit = defineEmits<{ pick: [elements: PickedElement[]], close: [] }>()
  const { t, locale } = useI18n()
  const entered = ref(false)

  const shells = ref<ShellSummary[]>([])
  const loadingShells = ref(true)
  const shellId = ref<string | null>(props.shellId)
  const loading = ref(false)
  const submodels = ref<JsonObject[]>([])
  const search = ref('')
  const selected = ref(new Map<string, PickedElement>())
  /** The kind of the targets picked so far. */
  const selectedKind = ref<'aas' | 'device'>()

  const title = computed(() => props.title ?? (props.multiple ? t(`picker.${props.mode}Title`) : t(`picker.${props.mode}Change`)))
  const shellItems = computed(() => shells.value.map(shell => ({
    title: shell.id === props.shellId ? t('picker.thisShell', { name: shellName(shell, locale.value) }) : shellName(shell, locale.value),
    value: shell.id,
  })))

  function keyOf (reference: Reference | null) {
    const location = locate(reference)
    return location ? `${location.submodelId}#${location.idShortPath}` : ''
  }
  const taken = computed(() => new Set(props.repeat ? [] : props.existing.map(reference => keyOf(reference)).filter(Boolean)))

  /** `kind` of a target: one pick takes AAS elements or AID properties, not both (ADR 0064). */
  interface Entry { key: string, title: string, subtitle: string, icon: string, picked: PickedElement, kind?: 'aas' | 'device' }
  interface Group { key: string, title: string, icon: string, entries: Entry[] }

  const groups = computed<Group[]>(() => {
    const query = search.value.trim().toLowerCase()
    const matches = (entry: Entry) => !query || `${entry.title} ${entry.subtitle}`.toLowerCase().includes(query)
    /** The interfaces' properties that `offered` takes, by interface. */
    const interfaceGroups = (offered: (item: AidInterface, property: AidProperty) => boolean): Group[] => submodels.value.filter(item => aidVersionOf(semanticId(item))).flatMap(submodel => readAid(submodel).interfaces.map(item => {
      const candidates = item.binding === 'can' ? flatProperties(item.properties) : item.properties
      const entries = candidates.filter(property => offered(item, property)).map(property => {
        const reference = referenceTo(submodel, property.path)!
        const parent = item.binding === 'can' ? canParent(item, property) : undefined
        const name = parent && parent.path !== property.path ? `${parent.idShort}.${property.idShort}` : property.idShort
        const address = item.binding === 'can' ? canDisplayAddress(item, property) : addressOf(item.binding, item.base, property.form)
        return {
          key: keyOf(reference),
          title: property.title || property.idShort,
          subtitle: [name, address, property.unit].filter(Boolean).join(' · '),
          icon: item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline',
          picked: { reference, name: property.key ?? property.idShort },
          kind: props.mode === 'target' ? 'device' as const : undefined,
        }
      }).filter(entry => matches(entry))
      return { key: `${String(submodel.id)}#${item.path}`, title: `${item.title || item.idShort} · ${item.binding ? bindingOf(item.binding).label : '—'}`, icon: 'mdi-connection', entries }
    })).filter(group => group.entries.length > 0)
    const result: Group[] = []
    // Interfaces first: what an asset offers is what a mapping reads most.
    if (props.mode === 'source') {
      result.push(...interfaceGroups((item, property) => item.binding === 'can'
        ? !!canAddress(item, property)
        : property.form !== undefined
          && (item.binding !== 'ethernetip' || !!enipAddress(item, property))
          && (item.binding !== 'mtconnect' || mtconnectReads(item, property))
          && (item.binding !== 's7' || !!s7Address(item, property)) && (item.binding !== 'bacnet' || !bacnetProblem(item, property, false)) && (item.binding !== 'mqtt' || !sparkplugProblem(item, property, false))))
    }
    if (props.mode === 'source' || props.targets !== 'device') {
      for (const submodel of submodels.value.filter(item => !aidVersionOf(semanticId(item)) && !aimcVersionOf(semanticId(item)))) {
        const entries = valueElements(submodel).map(candidate => {
          const reference = referenceTo(submodel, candidate.path)!
          const value = displayValue(candidate.element)
          return {
            key: keyOf(reference),
            title: candidate.path,
            subtitle: [String(candidate.element.modelType), value === undefined || value === '' ? undefined : value].filter(Boolean).join(' · '),
            icon: 'mdi-tag-outline',
            picked: { reference, name: String(candidate.element.idShort ?? candidate.path) },
            kind: props.mode === 'target' ? 'aas' as const : undefined,
          }
        }).filter(entry => matches(entry))
        if (entries.length > 0) {
          result.push({ key: String(submodel.id), title: String(submodel.idShort ?? submodel.id), icon: 'mdi-folder-outline', entries })
        }
      }
    }
    // Writing to assets: after the AAS elements, the properties whose form writes.
    if (props.mode === 'target' && props.targets !== 'aas') {
      result.push(...interfaceGroups((item, property) => deviceSinkProblems(item, property).length === 0))
    }
    return result
  })

  // A shell picked while another one loads wins: only the latest load fills the list.
  let request = 0

  async function loadShell (id: string | null) {
    const current = ++request
    submodels.value = []
    if (!id) {
      loading.value = false
      return
    }
    loading.value = true
    try {
      const list = await props.catalog.submodelsOf(id)
      const contents = await Promise.all(list.filter(item => item.status === 'available').map(item => props.catalog.submodel(item.id)))
      if (current === request) {
        submodels.value = contents.filter((item): item is JsonObject => item !== null)
      }
    } finally {
      if (current === request) {
        loading.value = false
      }
    }
  }

  function toggle (entry: Entry) {
    if (taken.value.has(entry.key)) {
      return
    }
    if (!props.multiple) {
      emit('pick', [entry.picked])
      return
    }
    const next = new Map(selected.value)
    if (next.has(entry.key)) {
      next.delete(entry.key)
    } else {
      next.set(entry.key, entry.picked)
    }
    selected.value = next
    selectedKind.value = next.size === 0 ? undefined : (selectedKind.value ?? entry.kind)
  }

  function apply () {
    emit('pick', [...selected.value.values()])
  }

  watch(shellId, id => void loadShell(id))

  onMounted(async () => {
    void loadShell(shellId.value)
    try {
      shells.value = await props.catalog.shells()
      shellId.value ??= shells.value[0]?.id ?? null
    } finally {
      loadingShells.value = false
    }
  })
</script>
