<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-view-card>
    <v-card-item>
      <v-card-subtitle class="d-flex align-center ga-2" data-test="aimc-version">
        {{ version }}
        <v-icon
          v-if="model.version === '1.0'"
          v-tooltip="t('aimc.version1')"
          aria-hidden="false"
          :aria-label="t('aimc.version1')"
          data-test="version-1"
          icon="mdi-information-outline"
          role="img"
          size="small"
        />
      </v-card-subtitle>

      <template #append>
        <div class="d-flex align-center ga-2">
          <findings-button :findings="findings" @show="show" />

          <v-chip
            v-if="!loading && !error"
            data-test="mapping-count"
            prepend-icon="mdi-transit-connection-variant"
            :text="t('aimc.mappingCount', { count: model.configurations.length })"
          />

          <v-btn
            v-if="!loading && !error && model.configurations.length > 0"
            v-tooltip="t('nodeRed.title')"
            :aria-label="t('nodeRed.title')"
            data-test="export-node-red"
            icon="mdi-export-variant"
            :loading="exporting"
            @click="exportFlow"
          />

          <!-- The full-screen dialog of this view is the mapping editor (App.vue). -->
          <v-btn-secondary
            v-if="canEdit && !loading && !error"
            data-test="open-editor"
            prepend-icon="mdi-pencil-outline"
            :text="t('aid.edit')"
            @click="client.ui.openFullscreen('editor', { header: false })"
          />
        </div>
      </template>
    </v-card-item>

    <v-progress-linear v-if="loading" />

    <v-alert v-else-if="error" class="ma-4" :text="error" type="error" />

    <div v-else class="d-flex flex-column ga-3 px-4 pb-4">

      <!-- DataLink's status needs the role datalink-viewer: without it, only why (ADR 0064). -->
      <v-alert
        v-if="status && !status.ok"
        data-test="status-problem"
        density="compact"
        :text="problemText(t, 'listMappings', status.problem)"
        type="warning"
      />

      <div v-if="model.configurations.length === 0" class="text-body-medium text-medium-emphasis" data-test="aimc-empty">
        {{ t('aimc.empty') }}
      </div>

      <v-expansion-panels v-else v-model="openPanels" multiple>
        <v-expansion-panel
          v-for="configuration in model.configurations"
          :key="configuration.path"
          :data-path="configuration.path"
          data-test="mapping"
          :value="configuration.path"
        >
          <v-expansion-panel-title>
            <div class="d-flex flex-wrap align-center ga-2 flex-grow-1 me-2">
              <div class="text-body-large flex-grow-1">{{ t('aimc.mapping', { number: configuration.index + 1 }) }}</div>

              <v-chip :text="t('aimc.flow', { sources: configuration.sources.length, sinks: configuration.sinks.length })" />
              <v-chip v-if="configuration.transformation !== undefined" color="primary" prepend-icon="mdi-language-lua" :text="t('aimc.lua')" />

              <v-chip
                v-if="configuration.defaultPollingInterval !== undefined"
                prepend-icon="mdi-timer-outline"
                :text="t('aimc.polling', { seconds: configuration.defaultPollingInterval })"
              />
            </div>
          </v-expansion-panel-title>

          <v-expansion-panel-text>
            <mapping-status v-if="status?.ok" class="mb-4" :status="status.value.get(configuration.index) ?? status.value.get(-1)" />

            <!-- Without a transformation, sources and targets pair by ID: side
                 by side, or one below the other where the frame is narrow. -->
            <v-table-sheet v-if="configuration.transformation === undefined" data-test="pairs">
              <thead v-if="smAndUp">
                <tr>
                  <th>{{ t('aimc.id') }}</th>
                  <th>{{ t('aimc.source') }}</th>
                  <th />
                  <th>{{ t('aimc.sink') }}</th>
                </tr>
              </thead>

              <tbody>
                <tr v-for="pair in pairs(configuration)" :key="pair.id" data-test="pair">
                  <template v-if="smAndUp">
                    <td class="text-no-wrap">{{ pair.id }}</td>

                    <td :class="['py-2 w-50', marked(pair.source?.path)]" :data-path="pair.source?.path">
                      <endpoint-label v-if="pair.source" :can-open="canOpen(pair.source.reference)" :resolved="resolve(pair.source.reference)" @open="open" />
                      <span v-else class="text-medium-emphasis">—</span>
                    </td>

                    <td><v-icon icon="mdi-arrow-right" size="small" /></td>

                    <td :class="['py-2 w-50', marked(pair.sink?.path)]" :data-path="pair.sink?.path">
                      <endpoint-label v-if="pair.sink" :can-open="canOpen(pair.sink.reference)" :resolved="resolve(pair.sink.reference)" @open="open" />
                      <span v-else class="text-medium-emphasis">—</span>
                    </td>
                  </template>

                  <td v-else class="py-2">
                    <div class="text-body-small text-medium-emphasis mb-1">{{ pair.id }}</div>

                    <div :class="['rounded', marked(pair.source?.path)]" :data-path="pair.source?.path">
                      <endpoint-label v-if="pair.source" :can-open="canOpen(pair.source.reference)" :resolved="resolve(pair.source.reference)" @open="open" />
                      <span v-else class="text-medium-emphasis">—</span>
                    </div>

                    <v-icon class="my-1" icon="mdi-arrow-down" size="small" />

                    <div :class="['rounded', marked(pair.sink?.path)]" :data-path="pair.sink?.path">
                      <endpoint-label v-if="pair.sink" :can-open="canOpen(pair.sink.reference)" :resolved="resolve(pair.sink.reference)" @open="open" />
                      <span v-else class="text-medium-emphasis">—</span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </v-table-sheet>

            <div v-else class="d-flex flex-column ga-4">
              <v-row>
                <v-col cols="12" md="6">
                  <div class="text-title-small mb-2">{{ t('aimc.sources') }}</div>

                  <v-table-sheet data-test="sources">
                    <tbody>
                      <tr v-for="source in configuration.sources" :key="source.sourceId" :class="marked(source.path)" :data-path="source.path">
                        <td v-if="smAndUp" class="text-no-wrap">{{ source.sourceId }}</td>

                        <td class="py-2 w-100">
                          <div v-if="!smAndUp" class="d-flex align-center ga-2 mb-1">
                            <span class="text-body-small text-medium-emphasis flex-grow-1">{{ source.sourceId }}</span>

                            <v-chip
                              v-if="source.pollingInterval !== undefined"
                              prepend-icon="mdi-timer-outline"
                              :text="t('aimc.polling', { seconds: source.pollingInterval })"
                            />
                          </div>

                          <endpoint-label :can-open="canOpen(source.reference)" :resolved="resolve(source.reference)" @open="open" />
                        </td>

                        <td v-if="smAndUp" class="text-no-wrap">
                          <v-chip
                            v-if="source.pollingInterval !== undefined"
                            prepend-icon="mdi-timer-outline"
                            :text="t('aimc.polling', { seconds: source.pollingInterval })"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </v-table-sheet>
                </v-col>

                <v-col cols="12" md="6">
                  <div class="text-title-small mb-2">{{ t('aimc.sinks') }}</div>

                  <v-table-sheet data-test="sinks">
                    <tbody>
                      <tr v-for="sink in configuration.sinks" :key="sink.sinkId" :class="marked(sink.path)" :data-path="sink.path">
                        <td v-if="smAndUp" class="text-no-wrap">{{ sink.sinkId }}</td>

                        <td class="py-2 w-100">
                          <div v-if="!smAndUp" class="text-body-small text-medium-emphasis mb-1">{{ sink.sinkId }}</div>
                          <endpoint-label :can-open="canOpen(sink.reference)" :resolved="resolve(sink.reference)" @open="open" />
                        </td>
                      </tr>
                    </tbody>
                  </v-table-sheet>
                </v-col>
              </v-row>

              <div>
                <div class="text-title-small mb-2">{{ t('aimc.transformation') }}</div>

                <lua-code data-test="transformation" :label="t('aimc.transformation')" :model-value="configuration.transformation" />
              </div>
            </div>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </div>
  </v-view-card>
</template>

<script lang="ts" setup>
  import type { AimcModel, MappingConfiguration, MappingSink, MappingSource } from './model/aimc'
  import type { Reference } from './model/references'
  import type { Resolved } from './model/resolve'
  import type { Finding } from './model/validate'
  import type { JsonObject, StudioClient } from '@basyx/studio-sdk'
  import { loadSubmodel } from '@basyx/studio-app-kit'
  import { StudioError } from '@basyx/studio-sdk'
  import { computed, onMounted, ref, watch } from 'vue'
  import { useDisplay } from 'vuetify'
  import { useAutoRefresh, useStudioContext } from './context'
  import { problemText, useMappingStatus } from './datalink'
  import { createCatalog } from './editor/catalog'
  import EndpointLabel from './EndpointLabel.vue'
  import FindingsButton from './FindingsButton.vue'
  import { useI18n } from './i18n'
  import LuaCode from './LuaCode.vue'
  import MappingStatus from './MappingStatus.vue'
  import { fillBlobValues, readAimc } from './model/aimc'
  import { exportNodeRed, flowFileName } from './model/node-red'
  import { locate } from './model/references'
  import { resolvedFor, resolveReferences, valueSubmodels } from './model/resolve'
  import { validateAimcResolved } from './model/validate'
  import { containingPath, useReveal } from './reveal'

  // An Asset Interfaces Mapping Configuration (IDTA 02027): one panel per
  // mapping with its sources, targets and Lua transformation, each source
  // and target resolved to the AID property or AAS element it refers to.
  // AIMC 1.0 is shown as pairs; the editor will convert it to 2.0.

  const props = defineProps<{ client: StudioClient }>()
  const { t } = useI18n()
  const { smAndUp } = useDisplay()

  const loading = ref(true)
  const error = ref<string | null>(null)
  const submodel = ref<JsonObject | null>(null)
  const resolved = ref(new Map<string, Resolved>())
  /** The submodels of the shell the view is shown in, which Studio can open. */
  const shellSubmodels = ref(new Set<string>())

  const context = useStudioContext(props.client)
  const canEdit = computed(() => (context.value.target?.write ?? false) && context.value.mode === 'edit' && !context.value.embedded)
  /** DataLink's status of the mappings, where one is bound, whether or not the user may edit. */
  const { status, read: readStatus } = useMappingStatus(props.client, context, String(context.value.submodel?.id ?? ''))

  const model = computed<AimcModel>(() => submodel.value ? readAimc(submodel.value) : { version: undefined, configurations: [] })
  const version = computed(() => model.value.version ? t('aimc.version', { version: model.value.version }) : t('aimc.title'))

  function resolve (reference: Reference | null): Resolved {
    return resolvedFor(resolved.value, reference)
  }

  const findings = computed<Finding[]>(() => submodel.value ? validateAimcResolved(model.value, resolve) : [])

  // A finding chosen in the menu: its mapping opens, its source or target is marked.
  const { open: openPanels, shown, reveal } = useReveal()

  function show (path: string) {
    const configuration = model.value.configurations.find(entry => containingPath(path, [entry.path]))
    if (configuration) {
      const parts = [...configuration.sources, ...configuration.sinks].map(entry => entry.path)
      void reveal(configuration.path, containingPath(path, parts))
    }
  }

  function marked (path: string | undefined): string | undefined {
    return path !== undefined && path === shown.value ? 'bg-surface-light' : undefined
  }

  // The Node-RED flow, saved right away; what it needs and what it could not
  // carry over comes as a notification (the editor shows it before saving).
  const exporting = ref(false)

  async function exportFlow () {
    exporting.value = true
    try {
      const name = String(submodel.value?.idShort ?? '')
      const exported = exportNodeRed(model.value, resolve, name)
      const file = flowFileName(name)
      await props.client.ui.saveFile(file, `${JSON.stringify(exported.flow, null, 2)}\n`, 'application/json')
      const parts = [t('nodeRed.saved', { file })]
      if (exported.requirements.length > 0) {
        parts.push(t('nodeRed.needs', { packages: exported.requirements.join(', ') }))
      }
      if (exported.notes.length > 0) {
        parts.push(t('nodeRed.notesInEditor', { count: exported.notes.length }))
      }
      await props.client.ui.notify(parts.join(' '), exported.notes.length > 0 ? 'warning' : 'success')
    } catch (error_) {
      await props.client.ui.notify(error_ instanceof Error ? error_.message : String(error_), 'error')
    } finally {
      exporting.value = false
    }
  }

  /** Sources and sinks side by side by ID, the unpaired ones on their own. */
  function pairs (configuration: MappingConfiguration): Array<{ id: string, source?: MappingSource, sink?: MappingSink }> {
    const sinks = new Map(configuration.sinks.map(sink => [sink.sinkId, sink]))
    const list: Array<{ id: string, source?: MappingSource, sink?: MappingSink }> = configuration.sources.map(source => ({ id: source.sourceId, source, sink: sinks.get(source.sourceId) }))
    const paired = new Set(configuration.sources.map(source => source.sourceId))
    for (const sink of configuration.sinks.filter(entry => !paired.has(entry.sinkId))) {
      list.push({ id: sink.sinkId, sink })
    }
    return list
  }

  function canOpen (reference: Reference | null): boolean {
    const location = locate(reference)
    return Boolean(location && props.client.context.shell && shellSubmodels.value.has(location.submodelId) && resolve(reference).found)
  }

  async function open (submodelId: string) {
    const shell = props.client.context.shell
    if (shell) {
      await props.client.ui.openShell(shell.id, { submodelId })
    }
  }

  async function load () {
    try {
      const read = await loadSubmodel(props.client)
      // Submodel reads leave Blob values out: read each transformation's script.
      await fillBlobValues(read, async path => (await props.client.aas.getElement(String(read.id), path)).value)
      submodel.value = read
      catalog = createCatalog(props.client)
      const shell = props.client.context.shell
      const [, list] = await Promise.all([
        resolveAll(),
        shell ? props.client.aas.listSubmodels(shell.id).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
      ])
      shellSubmodels.value = new Set(list.items.map(item => item.id))
    } catch (error_) {
      error.value = error_ instanceof StudioError ? error_.message : String(error_)
    } finally {
      loading.value = false
    }
  }

  /** The submodels the references point to, each read once until auto-refresh reads the values again. */
  let catalog = createCatalog(props.client)
  /** Counts reads of the references, so a slower earlier one does not win. */
  let resolving = 0

  async function resolveAll () {
    const run = ++resolving
    const references = model.value.configurations.flatMap(configuration => [
      ...configuration.sources.map(source => source.reference),
      ...configuration.sinks.map(sink => sink.reference),
    ])
    const map = await resolveReferences(references, id => catalog.submodel(id))
    if (run === resolving) {
      resolved.value = map
    }
  }

  // Studio's auto-refresh: the values of sources and targets are read again,
  // the AIMC and the AIDs are not (ADR 0061).
  useAutoRefresh(context, async () => {
    await Promise.all([...valueSubmodels(resolved.value)].map(async ([id, paths]) => catalog.refresh(id, paths)))
    await resolveAll()
  })

  // What the full-screen mapping editor saved shows once it closes.
  watch(() => context.value.fullscreenOpen, (open, before) => {
    if (before && !open) {
      void load()
      void readStatus()
    }
  })

  onMounted(load)
</script>
