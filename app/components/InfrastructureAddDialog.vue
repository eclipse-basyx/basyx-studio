<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- Adding an infrastructure: one address first, which Studio asks what it
       serves; the deployment it suggests, then how to sign in, then a name.
       Saving checks every endpoint with the supplied access settings. -->
  <v-dialog-infrastructure v-model="open">
    <DialogCard flush :title="t('targets.add.title')">
      <template #header>
        <ol :aria-label="t('targets.add.stepsLabel')" class="d-flex flex-wrap gc-4-5 gr-1-5 mt-1-5 mb-0 ps-0 text-body-compact text-medium-emphasis">
          <li
            v-for="(item, index) in steps"
            :key="item"
            :aria-current="index + 1 === step ? 'step' : undefined"
            class="d-inline-flex align-center ga-1-5"
            :class="index + 1 <= step ? 'text-primary-strong font-weight-medium' : undefined"
          >
            <v-sheet
              v-if="index + 1 === step"
              class="d-inline-flex align-center justify-center text-label-small"
              color="primary"
              height="18"
              rounded="circle"
              width="18"
            >{{ index + 1 }}</v-sheet>

            <v-sheet
              v-else-if="index + 1 < step"
              class="d-inline-flex align-center justify-center text-primary-strong"
              color="accent-selected"
              height="18"
              rounded="circle"
              width="18"
            >
              <v-icon icon="mdi-check" size="12" />
            </v-sheet>

            <v-sheet
              v-else
              border
              class="d-inline-flex align-center justify-center text-label-small font-weight-regular border-outline-bold border-opacity-100"
              color="transparent"
              height="18"
              rounded="circle"
              width="18"
            >{{ index + 1 }}</v-sheet>
            {{ t(`targets.add.steps.${item}`) }}
          </li>
        </ol>
      </template>

      <template #header-append>
        <v-btn
          :aria-label="t('common.close')"
          class="text-ink-muted"
          :disabled="saving"
          height="40"
          min-width="0"
          width="40"
          @click="open = false"
        >
          <v-icon icon="mdi-close" size="20" />
        </v-btn>
      </template>

      <v-window v-model="step" class="text-body-page" :touch="false">
        <v-window-item :value="1">
          <v-form ref="addressForm" class="d-flex flex-column ga-6 pa-6" @submit.prevent="next">
            <div class="d-flex flex-column ga-2">
              <label class="font-weight-medium" for="infrastructure-address">{{ t('targets.add.where') }}</label>

              <v-text-field-address
                id="infrastructure-address"
                v-model="address"
                autofocus
                :loading="pendingDetection !== null"
                :placeholder="exampleUrl"
                :rules="[required, httpUrl]"
                @blur="detect()"
                @keydown.enter.prevent="detect(true)"
              >
                <template #prepend-inner>
                  <v-icon class="text-medium-emphasis" icon="mdi-web" size="18" />
                </template>

                <template v-if="detection && !pendingDetection && (answers || !detection.reachable)" #append-inner>
                  <v-sheet
                    class="d-inline-flex align-center ga-1-5 px-2-5 text-label-medium"
                    :class="answers ? 'text-online-text' : 'text-problem-text'"
                    :color="answers ? 'online-tint' : 'problem-tint'"
                    height="30"
                    rounded="pill"
                  >
                    <v-icon :icon="answers ? 'mdi-check' : 'mdi-close'" size="14" />
                    {{ answers ? t('targets.add.answers') : t('targets.add.noAnswer') }}
                  </v-sheet>
                </template>
              </v-text-field-address>

              <span class="text-body-compact text-medium-emphasis">{{ t('targets.add.whereHint') }}</span>
              <v-checkbox v-model="allowPrivateNetwork" :disabled="httpUrl(address) !== true" :label="t('admin.allowPrivateNetwork')" />
            </div>

            <!-- What the address answered. -->
            <v-sheet
              v-if="answers && detection?.template"
              border
              class="d-flex flex-column ga-3-5 pa-4 border-accent-border border-opacity-100"
              color="surface-accent-subtle"
              rounded="tile"
            >
              <div class="d-flex align-center ga-2-5">
                <v-sheet
                  border
                  class="d-flex align-center justify-center flex-0-0 text-primary border-accent-border border-opacity-100"
                  height="32"
                  rounded="lg"
                  width="32"
                >
                  <v-icon :icon="templateIcons[detection.template]" size="18" />
                </v-sheet>

                <div class="d-flex flex-column">
                  <span class="font-weight-medium">{{ t(`targets.add.found.${detection.template}`) }}</span>

                  <span class="text-body-compact text-ink-muted">
                    {{ t(`targets.add.lead.${detection.template}`) }}
                    {{ t('targets.add.foundText', { count: detection.services.length, ms: detection.latencyMs ?? 0 }, detection.services.length) }}
                  </span>
                </div>
              </div>

              <div class="d-flex flex-wrap ga-1-5">
                <v-sheet-pill
                  v-for="service in detection.services"
                  :key="service"
                  border
                  class="border-line border-opacity-100"
                  color="surface"
                >
                  <v-sheet-dot color="online" height="6" width="6" />
                  {{ t(`targets.services.${service}`) }}
                </v-sheet-pill>
              </div>

              <div v-if="detectedFeatures.length > 0" class="d-flex flex-wrap gc-4 gr-1-5 text-body-compact text-ink-muted">
                <span v-for="feature in detectedFeatures" :key="feature.key" class="d-inline-flex align-center ga-1-5">
                  <v-icon :class="feature.color" :icon="feature.icon" size="14" />
                  {{ feature.text }}
                </span>
              </div>
            </v-sheet>

            <v-alert v-else-if="detection?.signIn && !pendingDetection" :text="t('targets.add.signInDetected')" type="info" />

            <v-alert
              v-else-if="detection && !pendingDetection"
              :text="detection.reachable ? t('targets.add.noServices') : t('targets.add.nothing', { error: detection.error ?? '' })"
              type="warning"
            />

            <ProblemAlert v-if="detectError" :error="detectError" />

            <v-btn
              v-if="xs"
              class="align-self-start"
              prepend-icon="mdi-tray-arrow-up"
              :text="t('targets.add.importYaml')"
              @click="importInstead"
            />

            <!-- The deployment, as detected, and changeable. -->
            <div class="d-flex flex-column ga-2-5">
              <span id="infrastructure-shape" class="font-weight-medium">{{ t('targets.add.shape') }}</span>

              <div aria-labelledby="infrastructure-shape" role="radiogroup">
                <v-row :gap="10">
                  <v-col
                    v-for="option in shapes"
                    :key="option"
                    cols="12"
                    md="3"
                    sm="6"
                  >
                    <v-card
                      class="d-flex flex-column ga-2-5 h-100 pa-3-5 position-relative border-opacity-100 cursor-pointer"
                      :class="template === option ? 'border-md border-primary' : 'border-outline'"
                      :color="template === option ? 'surface-accent-subtle' : undefined"
                      rounded="tile"
                      tag="label"
                    >
                      <input
                        v-model="template"
                        :aria-label="t(`targets.add.shapes.${option}.title`)"
                        class="position-absolute top-0 right-0 mt-3 me-3"
                        name="deployment"
                        type="radio"
                        :value="option"
                        @change="templateChosen = true"
                        @click="templateChosen = true"
                      >

                      <!-- The deployment, drawn: one box for everything, a column
                           and two registries, six services, or one repository. -->
                      <v-sheet aria-hidden="true" class="d-flex align-center justify-center ga-1" color="transparent" height="52">
                        <v-sheet
                          v-if="option === 'mono-all'"
                          border
                          class="d-flex flex-column ga-0-75 pa-1-25 border-1-5 border-opacity-100"
                          :class="template === option ? 'border-primary' : 'border-diagram-line'"
                          color="surface"
                          height="44"
                          rounded="lg"
                          width="92"
                        >
                          <div v-for="row in 2" :key="row" class="d-flex flex-1-1 ga-0-75">
                            <v-sheet
                              v-for="cell in 3"
                              :key="cell"
                              class="flex-1-1"
                              :color="template === option ? 'accent-bar' : 'diagram-fill'"
                              rounded="sm"
                            />
                          </div>
                        </v-sheet>

                        <template v-else-if="option === 'mono-repo'">
                          <v-sheet
                            border
                            class="d-flex flex-column ga-0-75 pa-1-25 border-1-5 border-opacity-100"
                            :class="template === option ? 'border-primary' : 'border-diagram-line'"
                            color="surface"
                            height="44"
                            rounded="lg"
                            width="40"
                          >
                            <v-sheet
                              v-for="cell in 3"
                              :key="cell"
                              class="flex-1-1"
                              :color="template === option ? 'accent-bar' : 'diagram-fill'"
                              rounded="sm"
                            />
                          </v-sheet>

                          <v-sheet
                            v-for="box in 2"
                            :key="box"
                            border
                            class="border-1-5 border-opacity-100"
                            :class="template === option ? 'border-primary' : 'border-diagram-line'"
                            color="surface"
                            height="20"
                            rounded="tag"
                            width="22"
                          />
                        </template>

                        <div v-else-if="option === 'full'" class="d-flex flex-column ga-1">
                          <div v-for="row in 2" :key="row" class="d-flex ga-1">
                            <v-sheet
                              v-for="cell in 3"
                              :key="cell"
                              border
                              class="border-1-5 border-opacity-100"
                              :class="row === 2 && cell === 3 ? 'border-dashed border-outline-bold' : (template === option ? 'border-primary' : 'border-diagram-line')"
                              color="transparent"
                              height="20"
                              rounded="tag"
                              width="22"
                            />
                          </div>
                        </div>

                        <v-sheet
                          v-else
                          border
                          class="d-flex pa-1-25 border-1-5 border-opacity-100"
                          :class="template === option ? 'border-primary' : 'border-diagram-line'"
                          color="surface"
                          height="44"
                          rounded="lg"
                          width="44"
                        >
                          <v-sheet class="flex-1-1" :color="template === option ? 'accent-bar' : 'diagram-fill'" rounded="sm" />
                        </v-sheet>
                      </v-sheet>

                      <div class="d-flex flex-column ga-0-5">
                        <span class="text-body-compact font-weight-medium">{{ t(`targets.add.shapes.${option}.title`) }}</span>
                        <span class="text-body-small text-ink-muted">{{ t(`targets.add.shapes.${option}.short`) }}</span>
                      </div>

                      <div v-if="detection?.template === option">
                        <v-sheet class="d-inline-flex align-center px-2 text-label-small" color="primary" height="20" rounded="pill">
                          {{ t('targets.add.detected') }}
                        </v-sheet>
                      </div>
                    </v-card>
                  </v-col>
                </v-row>
              </div>
            </div>

            <!-- The other services of this deployment, where they have URLs of their own. -->
            <div v-if="extraFields.length > 0" class="d-flex flex-column ga-3">
              <span class="font-weight-medium">{{ t('targets.add.moreUrls') }}</span>

              <v-text-field
                v-for="type in extraFields"
                :key="type"
                :hint="t(`admin.endpointHints.${type}`)"
                :label="t(`admin.endpointTypes.${type}`)"
                :model-value="urls[type]"
                persistent-hint
                :rules="endpointRules(template, urls, type)"
                @update:model-value="setUrl(type, $event)"
              />
            </div>

            <v-expansion-panels v-model="settingsPanel">
              <v-expansion-panel :title="t('targets.add.registryOptions')" value="registry">
                <!-- Keep active rules registered when the panel is collapsed. -->
                <v-expansion-panel-text eager>
                  <div class="d-flex flex-column ga-3">
                    <InfrastructureRegistryFields v-model:list-source="model.listSource" v-model:sync="model.sync" :deployment="{ template, endpoints }" />
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-form>
        </v-window-item>

        <v-window-item :value="2">
          <v-form ref="accessForm" class="d-flex flex-column ga-3 pa-6" @submit.prevent="next">
            <InfrastructureAccessFields v-model="access" :sign-in-detected="detection?.signIn" @mode-selected="modeChosen = true" />

            <v-divider />
            <InfrastructureCertificateFields v-model="model.certificate" />
          </v-form>
        </v-window-item>

        <v-window-item :value="3">
          <v-form ref="nameForm" class="d-flex flex-column ga-3 pa-6" @submit.prevent="save">
            <v-text-field v-model="name" autofocus :label="t('admin.name')" :rules="[required]" />
            <v-text-field v-model="description" :label="t('admin.description')" />

            <v-divider />
            <div class="text-title-small">{{ t('admin.connections.title') }}</div>
            <InfrastructureConnections v-model="model.connections" :infrastructure-id="null" :security-mode="access.mode" />

            <v-divider />
            <div class="text-title-small">{{ t('admin.appSettings.title') }}</div>
            <InfrastructureAppSettings v-model="model.apps" />

            <v-sheet border class="d-flex flex-column ga-3 pa-4 border-line border-opacity-100" rounded="tile">
              <div v-for="item in summary" :key="item.title" class="d-flex align-start ga-3">
                <v-sheet
                  class="d-flex align-center justify-center flex-0-0 text-primary"
                  color="accent-tint"
                  height="32"
                  rounded="lg"
                  width="32"
                >
                  <v-icon :icon="item.icon" size="18" />
                </v-sheet>

                <div class="d-flex flex-column">
                  <span class="font-weight-medium">{{ item.title }}</span>
                  <span class="text-body-compact text-ink-muted text-break">{{ item.subtitle }}</span>
                </div>
              </div>
            </v-sheet>

            <ProblemAlert v-if="error" :error="error" />

            <ul v-if="violations.length > 0" class="text-body-small my-0">
              <li v-for="violation in violations" :key="violation.path">{{ violation.path }}: {{ violation.message }}</li>
            </ul>
          </v-form>
        </v-window-item>
      </v-window>

      <template #actions-start>
        <v-btn
          v-if="!xs && step === 1"
          class="text-none px-2-5"
          color="primary-strong"
          prepend-icon="mdi-tray-arrow-up"
          :text="t('targets.add.importYaml')"
          @click="importInstead"
        />

        <v-btn-outline
          v-if="step > 1"
          :disabled="saving"
          prepend-icon="mdi-arrow-left"
          :text="t('nav.back')"
          @click="step--"
        />
      </template>

      <template #actions>
        <v-btn-outline :disabled="saving" :text="t('common.cancel')" @click="open = false" />

        <v-btn-primary
          v-if="step === 1"
          append-icon="mdi-arrow-right"
          :text="xs ? t('targets.add.toName') : t('targets.add.toAccess')"
          @click="next"
        />

        <v-btn-primary
          v-else-if="step === 2"
          append-icon="mdi-arrow-right"
          :class="{ 'w-100': xs }"
          :text="t('targets.add.toName')"
          @click="next"
        />

        <v-btn-primary
          v-else
          :class="{ 'w-100': xs }"
          :disabled="saving"
          :loading="saving"
          :text="t('targets.add.save')"
          @click="save"
        />
      </template>
    </DialogCard>
  </v-dialog-infrastructure>
</template>

<script lang="ts" setup>
  import type { EndpointType, Infrastructure, InfrastructureDetection, InfrastructureTemplate } from '#shared/contract'
  import { useDisplay } from 'vuetify'
  import { templateRules } from '#shared/contract'
  import { StudioApiError } from '~/composables/useStudioApi'
  import { accessIcons, templateIcons } from '~/utils/target-health'

  const emit = defineEmits<{ saved: [Infrastructure], import: [] }>()
  const open = defineModel<boolean>({ required: true })

  const { t } = useI18n()
  const { xs } = useDisplay()
  const api = useStudioApi()
  const session = useSessionStore()
  const notifications = useNotificationsStore()

  type Form = { validate: () => Promise<{ valid: boolean }> } | null
  const addressForm = ref<Form>(null)
  const accessForm = ref<Form>(null)
  const nameForm = ref<Form>(null)

  const step = ref(1)
  const address = ref('')
  const settingsPanel = ref<string>()
  const detection = ref<InfrastructureDetection | null>(null)
  const pendingDetection = shallowRef<Promise<void> | null>(null)
  const detectError = ref<unknown>(null)
  const model = reactive(infrastructureFormOf(session.isDesktop))
  const { name, description, template, access, allowPrivateNetwork } = toRefs(model)
  const templateChosen = ref(false)
  const modeChosen = ref(false)
  const manualUrls = ref<Partial<Record<EndpointType, string>>>({})
  const saving = ref(false)
  const error = ref<unknown>(null)

  watch(open, isOpen => {
    if (isOpen) {
      step.value = 1
      address.value = ''
      settingsPanel.value = undefined
      Object.assign(model, infrastructureFormOf(session.isDesktop))
      templateChosen.value = false
      modeChosen.value = false
      manualUrls.value = {}
      error.value = null
    }
  })

  // A constant: vue-tsc 3.3 garbles `//` inside bound template expressions.
  const exampleUrl = 'https://aas.example.com/api'

  const steps = ['address', 'access', 'name'] as const
  /** The deployments, from the simplest. */
  const shapes: InfrastructureTemplate[] = ['mono-all', 'mono-repo', 'full', 'identifiable']

  const { required, httpUrl, endpointRules } = useInfrastructureRules()

  /** The address as the endpoint's URL: without a trailing slash, as Studio normalizes it. */
  const base = computed(() => detection.value?.url ?? address.value.trim().replace(/\/+$/, ''))

  /** The endpoint the address is: the environment, the AAS repository, or each detected service. */
  function primaryTypes (shape: InfrastructureTemplate): EndpointType[] {
    if (shape === 'mono-all' || shape === 'mono-repo') {
      return ['aasEnvironment']
    }
    if (shape === 'identifiable') {
      return ['aasRepository']
    }
    const detected = detection.value?.services ?? []
    return detected.length > 0 ? [...detected] : ['aasRepository', 'submodelRepository']
  }

  // An edited service also confirms its deployment. A later suggestion must
  // neither hide the field nor fill an intentionally cleared URL.
  function setUrl (type: EndpointType, value: string | null) {
    templateChosen.value = true
    manualUrls.value[type] = value ?? ''
  }

  const urls = computed(() => {
    const next = endpointUrlsOf(detection.value?.template === template.value ? detection.value.endpoints : [])
    for (const type of primaryTypes(template.value)) {
      next[type] ||= base.value
    }
    return { ...next, ...manualUrls.value }
  })

  watch(detection, result => {
    if (!modeChosen.value) {
      access.value.mode = result?.signIn ? 'delegated_user' : 'unsecured'
    }
    if (!templateChosen.value) {
      template.value = result?.template ?? 'mono-all'
    }
  })

  // Debounce typing. Blur, Enter and Continue share the same request for this address.
  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined
  watch([open, address, allowPrivateNetwork], ([isOpen, url], [, previousUrl], onCleanup) => {
    if (isOpen && previousUrl && url !== previousUrl) {
      if (detection.value && name.value === new URL(detection.value.url).hostname) {
        name.value = ''
      }
      if (allowPrivateNetwork.value) {
        // Resetting permission restarts this watcher for the new address.
        allowPrivateNetwork.value = false
        return
      }
    }
    detection.value = null
    detectError.value = null
    pendingDetection.value = null
    if (isOpen && httpUrl(url) === true) {
      controller = new AbortController()
      timer = setTimeout(detect, 700)
      onCleanup(() => {
        clearTimeout(timer)
        controller?.abort()
        controller = undefined
      })
    }
  }, { flush: 'sync' })

  function detect (retry = false) {
    clearTimeout(timer)
    if (controller && !pendingDetection.value && (!detection.value || (retry && !answers.value))) {
      pendingDetection.value = detectAddress(address.value.trim(), controller.signal)
    }
    return pendingDetection.value
  }

  async function detectAddress (url: string, signal: AbortSignal) {
    detectError.value = null
    try {
      const body = { url, allowPrivateNetwork: allowPrivateNetwork.value }
      const result = await api<InfrastructureDetection>('/infrastructures/detect', { method: 'POST', body, signal })
      if (signal.aborted) {
        return
      }
      detection.value = result
      if (!name.value) {
        name.value = new URL(result.url).hostname
      }
    } catch (error_) {
      if (!signal.aborted) {
        detection.value = null
        detectError.value = error_
      }
    } finally {
      if (!signal.aborted) {
        pendingDetection.value = null
      }
    }
  }

  /** The address answered as an AAS service. */
  const answers = computed(() => !!detection.value?.reachable && detection.value.services.length > 0)

  /** The other endpoints the deployment takes. */
  const extraFields = computed(() => templateRules[template.value].allowed.filter(type => !primaryTypes(template.value).includes(type) || template.value === 'full'))

  /** The endpoints to save: the fields, and the address for the deployment's own endpoint. */
  const endpoints = computed(() => templateRules[template.value].allowed
    .map(type => ({ type, url: extraFields.value.includes(type) ? urls.value[type].trim() : base.value }))
    .filter(endpoint => endpoint.url))

  const detectedFeatures = computed(() => {
    const result = detection.value
    if (!result) {
      return []
    }
    return [
      ...(['history', 'changeFeed', 'rebac'] as const).filter(key => result.announced[key]).map(key => ({ key, icon: { history: 'mdi-history', changeFeed: 'mdi-pulse', rebac: 'mdi-account-multiple-outline' }[key], color: 'text-primary', text: t(`targets.add.announces.${key}`) })),
      ...(result.signIn ? [{ key: 'signIn', icon: 'mdi-lock-outline', color: 'text-secondary', text: t('targets.add.signIn') }] : []),
      ...(result.privateNetwork ? [{ key: 'private', icon: 'mdi-lan', color: 'text-medium-emphasis', text: t('targets.add.privateNetwork') }] : []),
    ]
  })

  const summary = computed(() => [
    { icon: templateIcons[template.value], title: t(`admin.templates.${template.value}.title`), subtitle: endpoints.value.map(endpoint => endpoint.url).filter((url, index, all) => all.indexOf(url) === index).join(', ') },
    { icon: accessIcons[access.value.mode], title: t(`security.${access.value.mode}`), subtitle: access.value.mode === 'unsecured' ? t('admin.modeHelp.unsecured') : access.value.issuer },
  ])

  async function next () {
    const currentStep = step.value
    const signal = controller?.signal
    const form = step.value === 1 ? addressForm.value : accessForm.value
    if (step.value === 1) {
      await detect()
      if (model.sync.idScheme === 'iri' && required(model.sync.idPrefix) !== true) {
        settingsPanel.value = 'registry'
      }
    }
    if ((await form?.validate())?.valid && open.value && !signal?.aborted && step.value === currentStep) {
      step.value++
    }
  }

  function importInstead () {
    open.value = false
    emit('import')
  }

  const violations = computed(() => error.value instanceof StudioApiError ? error.value.problem?.violations ?? [] : [])

  async function save () {
    if (saving.value) {
      return
    }
    saving.value = true
    error.value = null
    try {
      if (!(await nameForm.value?.validate())?.valid) {
        return
      }
      const body = await infrastructureInputOf(model, endpoints.value, session.isDesktop)
      const saved = await api<Infrastructure>('/infrastructures', { method: 'POST', body })
      notifications.notify({ text: t('targets.add.added', { name: saved.name }), color: 'success' })
      emit('saved', saved)
      open.value = false
    } catch (error_) {
      error.value = error_
    } finally {
      saving.value = false
    }
  }
</script>
