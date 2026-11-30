<template>
  <div class="d-flex flex-column ga-4" data-test="interface-pane">
    <div class="d-flex align-center ga-4">
      <v-avatar color="primary" rounded="lg" size="48" variant="tonal">
        <v-icon :icon="item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline'" size="26" />
      </v-avatar>

      <div class="flex-grow-1 overflow-hidden">
        <div class="text-title-large text-truncate" data-test="interface-title">{{ item.title || item.idShort }}</div>

        <div class="d-flex align-center ga-2 mt-1">
          <v-chip color="primary" :text="item.binding ? bindingOf(item.binding).label : t('aid.unknownBinding')" />
          <span class="text-body-medium text-medium-emphasis text-mono text-truncate">{{ item.base || t('editor.noEndpoint') }}</span>
        </div>
      </div>

      <v-btn data-test="export-td" prepend-icon="mdi-file-export-outline" :text="t('editor.exportTd')" @click="emit('export', item.path)" />

      <v-menu v-if="canEdit">
        <template #activator="{ props: menuProps }">
          <v-btn :aria-label="t('editor.actions')" data-test="interface-menu" icon="mdi-dots-vertical" v-bind="menuProps" />
        </template>

        <v-list>
          <v-list-item
            base-color="error"
            data-test="remove-interface"
            prepend-icon="mdi-delete-outline"
            :title="t('editor.removeInterface')"
            @click="confirmRemove = true"
          />
        </v-list>
      </v-menu>
    </div>

    <v-alert v-if="ownFindings.length > 0" density="compact" :type="ownFindings.some(finding => finding.severity === 'error') ? 'error' : 'warning'">
      <div v-for="(finding, index) in ownFindings" :key="index" class="text-body-medium">{{ t(`finding.${finding.code}`, finding.params) }}</div>
    </v-alert>

    <div>
      <v-tabs v-model="tab">
        <v-tab data-test="tab-properties" value="properties">
          {{ t('aid.properties') }}
          <v-chip class="ms-2" :text="String(propertyCount)" />
        </v-tab>

        <v-tab data-test="tab-connection" :text="t('editor.connection')" value="connection" />

        <v-tab data-test="tab-security" value="security">
          {{ t('aid.security') }}
          <v-chip class="ms-2" :text="String(item.securitySchemes.length)" />
        </v-tab>
      </v-tabs>

      <v-divider />
    </div>

    <v-tabs-window v-model="tab">
      <v-tabs-window-item value="properties">
        <property-table
          :can-edit="canEdit"
          :findings="findings"
          :item="item"
          :selected="selected"
          @add="parentPath => emit('add', parentPath)"
          @change="apply => emit('change', apply)"
          @import="kind => emit('import', kind)"
          @select="path => emit('select', path)"
        />
      </v-tabs-window-item>

      <v-tabs-window-item value="connection">
        <connection-tab :can-edit="canEdit" :item="item" @change="apply => emit('change', apply)" />
      </v-tabs-window-item>

      <v-tabs-window-item value="security">
        <security-tab :can-edit="canEdit" :item="item" @change="apply => emit('change', apply)" />
      </v-tabs-window-item>
    </v-tabs-window>

    <v-dialog v-model="confirmRemove" max-width="480">
      <v-card>
        <v-card-header>
          <v-card-title>{{ t('editor.removeInterfaceTitle') }}</v-card-title>
        </v-card-header>

        <v-divider />

        <v-card-text class="pa-4">{{ t('editor.removeInterfaceText', { name: item.title || item.idShort }) }}</v-card-text>

        <v-divider />

        <v-card-actions>
          <v-spacer />
          <v-btn :text="t('editor.cancel')" @click="confirmRemove = false" />
          <v-btn-primary data-test="confirm-remove" :text="t('editor.remove')" @click="remove" />
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script lang="ts" setup>
  import type { AidInterface } from '../model/aid'
  import type { Finding } from '../model/validate'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed, ref } from 'vue'
  import { useI18n } from '../i18n'
  import { flatProperties } from '../model/aid'
  import { bindingOf } from '../model/bindings'
  import ConnectionTab from './ConnectionTab.vue'
  import PropertyTable from './PropertyTable.vue'
  import SecurityTab from './SecurityTab.vue'

  // One interface: a header with its protocol, title and endpoint, the
  // findings about the interface itself, and tabs for its properties, its
  // connection and its security, as API tools arrange a request.

  const props = defineProps<{ item: AidInterface, canEdit: boolean, selected: string | null, findings: Finding[] }>()
  const emit = defineEmits<{
    change: [apply: (submodel: JsonObject) => void]
    export: [path: string]
    import: [kind: 'csv' | 'topics']
    remove: [path: string]
    select: [path: string]
    add: [parentPath: string]
  }>()
  const { t } = useI18n()

  const tab = ref<'properties' | 'connection' | 'security'>('properties')
  const confirmRemove = ref(false)

  const propertyCount = computed(() => flatProperties(props.item.properties).length)
  /** Findings about the interface, not about one of its properties (the table marks those). */
  const ownFindings = computed(() => props.findings.filter(finding => !finding.path.includes('.InteractionMetadata.')))

  function remove () {
    confirmRemove.value = false
    emit('remove', props.item.path)
  }
</script>
