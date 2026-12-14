<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- In the side sheet, beside the interface's page. -->
  <div class="px-4" data-test="security">
    <form-section :hint="t('editor.endpointSecurityHint')" :title="t('editor.endpointSecurity')">
      <v-select
        chips
        data-test="endpoint-security"
        :items="item.securitySchemes.map(scheme => ({ title: schemeLabel(scheme.scheme), subtitle: scheme.name, value: scheme.name }))"
        :label="t('editor.schemes')"
        :model-value="item.security.filter(Boolean)"
        multiple
        :readonly="!canEdit"
        @update:model-value="(names: string[]) => emit('change', submodel => setEndpointSecurity(submodel, item.path, names))"
      />
    </form-section>

    <form-section :badge="item.securitySchemes.length" last :title="t('editor.definedSchemes')">
      <template v-if="canEdit && available.length > 0" #actions>
        <v-menu>
          <template #activator="{ props: menuProps }">
            <v-btn
              append-icon="mdi-chevron-down"
              data-test="add-scheme"
              prepend-icon="mdi-plus"
              :text="t('editor.addScheme')"
              v-bind="menuProps"
            />
          </template>

          <v-list>
            <v-list-item
              v-for="scheme in available"
              :key="scheme.name"
              :data-test="`add-scheme-${scheme.name}`"
              :prepend-icon="schemeIcon(scheme.scheme)"
              :subtitle="scheme.name"
              :title="schemeLabel(scheme.scheme)"
              @click="add(scheme.name)"
            />
          </v-list>
        </v-menu>
      </template>

      <v-expansion-panels multiple>
        <v-expansion-panel v-for="scheme in item.securitySchemes" :key="scheme.name" data-test="scheme" :value="scheme.name">
          <v-expansion-panel-title>
            <div class="d-flex align-center ga-3 flex-grow-1 me-2">
              <v-avatar :color="item.security.includes(scheme.name) ? 'primary' : undefined" rounded="lg" size="32" variant="tonal">
                <v-icon :icon="schemeIcon(scheme.scheme)" size="18" />
              </v-avatar>

              <div class="flex-grow-1">
                <div class="text-body-medium font-weight-medium">{{ schemeLabel(scheme.scheme) }}</div>
                <div class="text-body-small text-medium-emphasis text-mono">{{ scheme.name }}</div>
              </div>

              <v-chip v-if="item.security.includes(scheme.name)" color="primary" :text="t('editor.inUse')" />
            </div>
          </v-expansion-panel-title>

          <v-expansion-panel-text>
            <div class="d-flex flex-column ga-3">
              <div v-if="fieldsOf(scheme.name).length === 0" class="text-body-medium text-medium-emphasis">{{ t('editor.schemeNoFields') }}</div>

              <template v-for="field in fieldsOf(scheme.name)" :key="field">
                <v-combobox
                  v-if="suggestions[field]"
                  clearable
                  :data-test="`scheme-field-${field}`"
                  :items="suggestions[field]"
                  :label="t(`schemeField.${field}`)"
                  :model-value="valueOf(scheme.name, field) ?? null"
                  :readonly="!canEdit"
                  @update:model-value="(value: string | null) => emit('change', submodel => setSchemeField(submodel, item.path, scheme.name, field, value ?? undefined))"
                />

                <v-text-field
                  v-else
                  :label="t(`schemeField.${field}`)"
                  :model-value="valueOf(scheme.name, field) ?? ''"
                  :readonly="!canEdit"
                  @update:model-value="value => emit('change', submodel => setSchemeField(submodel, item.path, scheme.name, field, value))"
                />
              </template>

              <div v-if="canEdit" class="d-flex justify-end">
                <v-btn
                  base-color="error"
                  :data-test="`remove-scheme-${scheme.name}`"
                  prepend-icon="mdi-delete-outline"
                  :text="t('editor.removeScheme')"
                  @click="emit('change', submodel => removeSecurityScheme(submodel, item.path, scheme.name))"
                />
              </div>
            </div>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>

      <v-alert density="compact" :text="t('editor.noSecrets')" type="info" />
    </form-section>
  </div>
</template>

<script lang="ts" setup>
  import type { AidInterface } from '../model/aid'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed } from 'vue'
  import { useI18n } from '../i18n'
  import { addSecurityScheme, removeSecurityScheme, schemeTemplates, setEndpointSecurity, setSchemeField } from '../model/aid-edit'
  import { children } from '../model/elements'
  import FormSection from './FormSection.vue'

  // An interface's security schemes as WoT defines them (basic, bearer, API
  // key, OAuth 2, …), and for OPC UA the binding's secure channel and user
  // authentication, with their settings, and the ones the endpoint
  // requires. An AID says how to authenticate, never with what: credentials
  // belong to the runtime that connects to the asset.

  const props = defineProps<{ item: AidInterface, canEdit: boolean }>()
  const emit = defineEmits<{ change: [apply: (submodel: JsonObject) => void] }>()
  const { t } = useI18n()

  /** The scheme definitions of the interface's binding template: name and scheme, and the fields each has. */
  const templates = computed(() => schemeTemplates(props.item.binding).map(scheme => ({
    name: String(scheme.idShort),
    scheme: String(children(scheme).find(field => field.idShort === 'scheme')?.value ?? ''),
    // Combo schemes refer to other schemes by lists; the editor leaves them to the AAS editor.
    fields: children(scheme).filter(field => field.modelType === 'Property' && field.idShort !== 'scheme').map(field => String(field.idShort)),
  })))

  const available = computed(() => templates.value.filter(scheme => scheme.scheme !== 'combo' && !props.item.securitySchemes.some(defined => defined.name === scheme.name)))

  const icons: Record<string, string> = {
    nosec: 'mdi-lock-open-variant-outline',
    basic: 'mdi-account-key-outline',
    digest: 'mdi-account-key-outline',
    bearer: 'mdi-ticket-confirmation-outline',
    apikey: 'mdi-key-outline',
    psk: 'mdi-key-chain-variant',
    oauth2: 'mdi-shield-account-outline',
    uav_channelsec: 'mdi-shield-lock-outline',
    uav_authentication: 'mdi-account-lock-outline',
  }

  /** Values to choose from, by field; any other value can be typed (a security policy's URI). */
  const suggestions: Record<string, string[]> = {
    in: ['header', 'query', 'body', 'cookie', 'uri', 'auto'],
    uav_securityMode: ['None', 'Sign', 'SignAndEncrypt'],
    uav_securityPolicy: ['None', 'Basic256Sha256', 'Aes128_Sha256_RsaOaep', 'Aes256_Sha256_RsaPss'],
    uav_userIdentityToken: ['anonymous', 'username', 'certificate', 'issuedtoken'],
  }

  function schemeIcon (scheme: string | undefined): string {
    return icons[scheme ?? ''] ?? 'mdi-lock-outline'
  }

  function schemeLabel (scheme: string | undefined): string {
    return t(`scheme.${scheme ?? 'undefined'}`)
  }

  function fieldsOf (name: string): string[] {
    return templates.value.find(scheme => scheme.name === name)?.fields ?? []
  }

  function valueOf (name: string, field: string): string | undefined {
    return props.item.securitySchemes.find(scheme => scheme.name === name)?.fields.find(entry => entry.idShort === field)?.value
  }

  function add (name: string) {
    emit('change', submodel => {
      addSecurityScheme(submodel, props.item.path, name)
      if (props.item.security.filter(Boolean).length === 0) {
        setEndpointSecurity(submodel, props.item.path, [name])
      }
    })
  }
</script>
