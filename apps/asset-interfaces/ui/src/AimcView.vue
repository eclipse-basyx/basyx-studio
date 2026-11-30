<template>
  <v-view-card>
    <v-card-item>
      <v-card-subtitle data-test="aimc-version">{{ version }}</v-card-subtitle>

      <template #append>
        <v-chip
          v-if="!loading && !error"
          data-test="mapping-count"
          prepend-icon="mdi-transit-connection-variant"
          :text="t('aimc.mappingCount', { count: model.configurations.length })"
        />
      </template>
    </v-card-item>

    <v-progress-linear v-if="loading" />

    <v-alert v-else-if="error" class="ma-4" :text="error" type="error" />

    <div v-else class="d-flex flex-column ga-3 px-4 pb-4">
      <v-alert v-if="model.version === '1.0'" data-test="version-1" :text="t('aimc.version1')" type="info" />

      <finding-list :findings="findings" />

      <div v-if="model.configurations.length === 0" class="text-body-medium text-medium-emphasis" data-test="aimc-empty">
        {{ t('aimc.empty') }}
      </div>

      <v-expansion-panels v-else multiple>
        <v-expansion-panel
          v-for="configuration in model.configurations"
          :key="configuration.path"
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
            <!-- Without a transformation, sources and targets pair by ID. -->
            <v-table-sheet v-if="configuration.transformation === undefined" data-test="pairs">
              <thead>
                <tr>
                  <th>{{ t('aimc.id') }}</th>
                  <th>{{ t('aimc.source') }}</th>
                  <th />
                  <th>{{ t('aimc.sink') }}</th>
                </tr>
              </thead>

              <tbody>
                <tr v-for="pair in pairs(configuration)" :key="pair.id" data-test="pair">
                  <td class="text-no-wrap">{{ pair.id }}</td>

                  <td class="py-2 w-50">
                    <endpoint-label v-if="pair.source" :can-open="canOpen(pair.source.reference)" :resolved="resolve(pair.source.reference)" @open="open" />
                    <span v-else class="text-medium-emphasis">—</span>
                  </td>

                  <td><v-icon icon="mdi-arrow-right" size="small" /></td>

                  <td class="py-2 w-50">
                    <endpoint-label v-if="pair.sink" :can-open="canOpen(pair.sink.reference)" :resolved="resolve(pair.sink.reference)" @open="open" />
                    <span v-else class="text-medium-emphasis">—</span>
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
                      <tr v-for="source in configuration.sources" :key="source.sourceId">
                        <td class="text-no-wrap">{{ source.sourceId }}</td>

                        <td class="py-2 w-100">
                          <endpoint-label :can-open="canOpen(source.reference)" :resolved="resolve(source.reference)" @open="open" />
                        </td>

                        <td class="text-no-wrap">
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
                      <tr v-for="sink in configuration.sinks" :key="sink.sinkId">
                        <td class="text-no-wrap">{{ sink.sinkId }}</td>

                        <td class="py-2 w-100">
                          <endpoint-label :can-open="canOpen(sink.reference)" :resolved="resolve(sink.reference)" @open="open" />
                        </td>
                      </tr>
                    </tbody>
                  </v-table-sheet>
                </v-col>
              </v-row>

              <div>
                <div class="text-title-small mb-2">{{ t('aimc.transformation') }}</div>

                <v-sheet border class="pa-3 overflow-x-auto" data-test="transformation" rounded="lg">
                  <pre class="ma-0">{{ configuration.transformation }}</pre>
                </v-sheet>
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
  import { computed, onMounted, ref } from 'vue'
  import EndpointLabel from './EndpointLabel.vue'
  import FindingList from './FindingList.vue'
  import { useI18n } from './i18n'
  import { readAimc } from './model/aimc'
  import { locate } from './model/references'
  import { canHoldValue, resolvedFor, resolveReferences } from './model/resolve'
  import { validateAimc } from './model/validate'

  // An Asset Interfaces Mapping Configuration (IDTA 02027): one panel per
  // mapping with its sources, targets and Lua transformation, each source
  // and target resolved to the AID property or AAS element it refers to.
  // AIMC 1.0 is shown as pairs; the editor will convert it to 2.0.

  const props = defineProps<{ client: StudioClient }>()
  const { t } = useI18n()

  const loading = ref(true)
  const error = ref<string | null>(null)
  const submodel = ref<JsonObject | null>(null)
  const resolved = ref(new Map<string, Resolved>())
  /** The submodels of the shell the view is shown in, which Studio can open. */
  const shellSubmodels = ref(new Set<string>())

  const model = computed<AimcModel>(() => submodel.value ? readAimc(submodel.value) : { version: undefined, configurations: [] })
  const version = computed(() => model.value.version ? t('aimc.version', { version: model.value.version }) : t('aimc.title'))

  function resolve (reference: Reference | null): Resolved {
    return resolvedFor(resolved.value, reference)
  }

  const findings = computed<Finding[]>(() => {
    if (!submodel.value) {
      return []
    }
    const list = validateAimc(model.value, {
      bindingOfSource: (index, configuration) => resolve(configuration.sources[index]!.reference).aid?.item.binding,
    })
    for (const configuration of model.value.configurations) {
      for (const source of configuration.sources) {
        if (locate(source.reference) && !resolve(source.reference).found) {
          list.push({ severity: 'warning', code: 'sourceNotFound', path: source.path ?? configuration.path, params: { id: source.sourceId } })
        }
      }
      for (const sink of configuration.sinks) {
        const target = resolve(sink.reference)
        if (locate(sink.reference) && !target.found) {
          list.push({ severity: 'warning', code: 'sinkNotFound', path: sink.path ?? configuration.path, params: { id: sink.sinkId } })
        } else if (target.found && !canHoldValue(target.element)) {
          list.push({ severity: 'error', code: 'sinkCannotHoldValue', path: sink.path ?? configuration.path, params: { id: sink.sinkId } })
        }
      }
    }
    return list
  })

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
      submodel.value = await loadSubmodel(props.client)
      const references = model.value.configurations.flatMap(configuration => [
        ...configuration.sources.map(source => source.reference),
        ...configuration.sinks.map(sink => sink.reference),
      ])
      const shell = props.client.context.shell
      const [map, list] = await Promise.all([
        resolveReferences(references, async id => props.client.aas.getSubmodel(id)),
        shell ? props.client.aas.listSubmodels(shell.id).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
      ])
      resolved.value = map
      shellSubmodels.value = new Set(list.items.map(item => item.id))
    } catch (error_) {
      error.value = error_ instanceof StudioError ? error_.message : String(error_)
    } finally {
      loading.value = false
    }
  }

  onMounted(load)
</script>
