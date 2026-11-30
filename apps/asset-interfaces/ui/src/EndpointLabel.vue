<template>
  <div class="d-flex align-center ga-2" data-test="endpoint">
    <v-icon :color="resolved.found ? undefined : 'error'" :icon="icon" size="small" />

    <div class="flex-grow-1 text-break">
      <div>{{ title }}</div>
      <div class="text-body-small text-medium-emphasis">{{ subtitle }}</div>
    </div>

    <v-btn
      v-if="canOpen"
      v-tooltip="t('aimc.open')"
      :aria-label="t('aimc.open')"
      data-test="open-endpoint"
      icon="mdi-arrow-top-right"
      size="small"
      @click="emit('open', resolved.location!.submodelId)"
    />
  </div>
</template>

<script lang="ts" setup>
  import type { Resolved } from './model/resolve'
  import { computed } from 'vue'
  import { useI18n } from './i18n'
  import { bindingOf } from './model/bindings'
  import { displayValue } from './model/resolve'

  // A source or sink of a mapping: an AID property with its interface and
  // protocol, or an AAS element with its submodel and current value.

  const props = defineProps<{ resolved: Resolved, canOpen: boolean }>()
  const emit = defineEmits<{ open: [submodelId: string] }>()
  const { t } = useI18n()

  const icon = computed(() => {
    const { found, aid } = props.resolved
    if (!found) {
      return 'mdi-alert-circle-outline'
    }
    return aid?.item.binding ? bindingOf(aid.item.binding).icon : 'mdi-tag-outline'
  })

  const title = computed(() => {
    const { aid, location } = props.resolved
    if (aid) {
      return aid.property.title || aid.property.idShort
    }
    return location?.idShortPath || '—'
  })

  const subtitle = computed(() => {
    const { found, aid, location, submodelIdShort, element } = props.resolved
    if (!location) {
      return t('aimc.noReference')
    }
    if (!found) {
      return t('aimc.notFound', { submodel: submodelIdShort ?? location.submodelId })
    }
    if (aid) {
      return t('aimc.interfaceLabel', { interface: aid.item.title || aid.item.idShort, protocol: aid.item.binding ? bindingOf(aid.item.binding).label : '—' })
    }
    const value = displayValue(element)
    return value === undefined || value === ''
      ? submodelIdShort ?? location.submodelId
      : t('aimc.elementValue', { submodel: submodelIdShort ?? location.submodelId, value })
  })
</script>
