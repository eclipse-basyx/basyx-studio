<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog v-model="open" max-width="720" scrollable>
    <DialogCard :title="readonly ? t('admin.view') : t('admin.edit')">
      <!-- Sections as in the BaSyx AAS Web UI, fields 12 px apart. A managed
           infrastructure, or any when the deployment fixes them, is shown
           read-only: the form passes `readonly` to every input. -->
      <v-form ref="form" class="d-flex flex-column ga-3" :readonly="readonly" @submit.prevent="save">
        <v-alert
          v-if="readonly"
          density="compact"
          :text="existing.managed ? t('admin.managedHint') : t('admin.fixedByDeployment')"
          type="info"
        />

        <v-text-field v-model="model.name" :label="t('admin.name')" :rules="[required]" />
        <v-text-field v-model="model.description" :label="t('admin.description')" />

        <v-divider />
        <div class="text-title-small">{{ t('admin.deployment') }}</div>

        <v-select
          v-model="model.template"
          :hint="t(`admin.templates.${model.template}.help`)"
          :item-props="item => ({ subtitle: t(`admin.templates.${item.value}.short`) })"
          :items="templates"
          :label="t('admin.template')"
          persistent-hint
        />

        <v-text-field
          v-for="endpointType in endpointFields"
          :key="endpointType"
          v-model="model.urls[endpointType]"
          :hint="t(`admin.endpointHints.${endpointType}`)"
          :label="t(`admin.endpointTypes.${endpointType}`)"
          persistent-hint
          :placeholder="endpointType === endpointFields[0] ? exampleUrl : undefined"
          :rules="endpointRules(model.template, model.urls, endpointType)"
        />

        <v-checkbox v-model="model.allowPrivateNetwork" :label="t('admin.allowPrivateNetwork')" />

        <InfrastructureRegistryFields v-model:list-source="model.listSource" v-model:sync="model.sync" :deployment="filled" :readonly="readonly" />

        <v-divider />
        <div class="text-title-small">{{ t('admin.security') }}</div>

        <InfrastructureAccessFields v-model="model.access" />

        <v-divider />
        <InfrastructureCertificateFields v-model="model.certificate" :existing="existing.clientCertificate" :readonly="readonly" />

        <v-divider />
        <div class="text-title-small">{{ t('admin.connections.title') }}</div>

        <InfrastructureConnections
          v-model="model.connections"
          :infrastructure-id="existing.id"
          :readonly="readonly"
          :security-mode="model.access.mode"
        />

        <v-divider />
        <div class="text-title-small">{{ t('admin.appSettings.title') }}</div>

        <InfrastructureAppSettings v-model="model.apps" :readonly="readonly" />

        <ProblemAlert v-if="error" :error="error" />

        <ul v-if="violations.length > 0" class="text-body-small my-0">
          <li v-for="violation in violations" :key="violation.path">{{ violation.path }}: {{ violation.message }}</li>
        </ul>
      </v-form>

      <template #actions>
        <v-btn :text="readonly ? t('common.close') : t('admin.cancel')" @click="open = false" />

        <v-btn-primary
          v-if="!readonly"
          :disabled="saving"
          :loading="saving"
          :text="t('admin.save')"
          @click="save"
        />
      </template>
    </DialogCard>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { Infrastructure } from '#shared/contract'
  import { infrastructureTemplates, templateRules } from '#shared/contract'
  import { StudioApiError } from '~/composables/useStudioApi'

  const props = defineProps<{ existing: Infrastructure, readonly?: boolean }>()
  const emit = defineEmits<{ saved: [Infrastructure] }>()
  const open = defineModel<boolean>({ required: true })

  const { t } = useI18n()
  const api = useStudioApi()
  const invalidate = useInvalidate()
  const session = useSessionStore()

  const form = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
  const saving = ref(false)
  const error = ref<unknown>(null)

  const model = ref(infrastructureFormOf(session.isDesktop, props.existing))
  watch(open, isOpen => {
    if (isOpen) {
      model.value = infrastructureFormOf(session.isDesktop, props.existing)
      error.value = null
    }
  })

  const templates = computed(() => infrastructureTemplates.map(template => ({ value: template, title: t(`admin.templates.${template}.title`) })))

  // A constant: vue-tsc 3.3 garbles `//` inside bound template expressions.
  const exampleUrl = 'https://aas.example.com'

  // The endpoints the template takes, and what they add up to with the current URLs.
  const endpointFields = computed(() => templateRules[model.value.template].allowed)
  const filled = computed(() => ({
    template: model.value.template,
    endpoints: endpointFields.value.filter(type => model.value.urls[type].trim()).map(type => ({ type, url: model.value.urls[type].trim() })),
  }))
  const violations = computed(() => error.value instanceof StudioApiError ? error.value.problem?.violations ?? [] : [])

  const { required, endpointRules } = useInfrastructureRules()

  async function save () {
    if (props.readonly || saving.value) {
      return
    }
    saving.value = true
    try {
      if (!(await form.value?.validate())?.valid) {
        return
      }
      error.value = null
      const existing = props.existing
      const body = await infrastructureInputOf(model.value, filled.value.endpoints, session.isDesktop)
      const saved = await api<Infrastructure>(`/infrastructures/${existing.id}`, {
        method: 'PUT',
        body,
        headers: { 'If-Match': `"${existing.revision}"` },
      })
      emit('saved', saved)
      // Open app frames read their settings and bindings again (ADR 0048).
      void invalidate(['app-context'])
      open.value = false
    } catch (error_) {
      error.value = error_
    } finally {
      saving.value = false
    }
  }
</script>
