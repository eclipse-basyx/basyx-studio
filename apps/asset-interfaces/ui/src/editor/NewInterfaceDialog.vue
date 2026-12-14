<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog max-width="720" :model-value="true" scrollable @update:model-value="emit('close')">
    <v-card data-test="new-interface-dialog">
      <v-card-header>
        <v-card-title>{{ t('newInterface.title') }}</v-card-title>

        <template #append>
          <v-btn :aria-label="t('editor.close')" icon="mdi-close" @click="emit('close')" />
        </template>
      </v-card-header>

      <v-stepper v-model="step" hide-actions :items="steps">
        <template #[`item.1`]>
          <div class="d-flex flex-column ga-3 pt-2">
            <v-select
              data-test="new-interface-binding"
              item-title="label"
              item-value="id"
              :items="bindings"
              :label="t('newInterface.protocol')"
              :model-value="protocol"
              @update:model-value="setProtocol"
            >
              <template #item="{ props: itemProps, item: option }">
                <v-list-item v-bind="itemProps" :prepend-icon="option.icon" />
              </template>
            </v-select>

            <v-text-field
              v-model="name"
              autofocus
              data-test="new-interface-name"
              :label="t('editor.title')"
            />

            <p class="text-body-medium text-medium-emphasis">{{ t('newInterface.protocolHint') }}</p>
          </div>
        </template>

        <template #[`item.2`]>
          <connection-section
            v-if="item"
            can-edit
            :item="item"
            @change="change"
          />
        </template>

        <template #[`item.3`]>
          <security-section
            v-if="item"
            can-edit
            :item="item"
            @change="change"
          />

          <p class="text-body-medium text-medium-emphasis px-4">{{ t('newInterface.afterHint') }}</p>
        </template>
      </v-stepper>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn v-if="step > 1" data-test="new-interface-back" :text="t('newInterface.back')" @click="step--" />
        <v-btn v-else :text="t('editor.cancel')" @click="emit('close')" />

        <v-btn-primary
          v-if="step < 3"
          append-icon="mdi-chevron-right"
          data-test="new-interface-next"
          :disabled="!name.trim()"
          :text="step === 1 ? t('newInterface.toConnection') : t('newInterface.toSecurity')"
          @click="step++"
        />

        <v-btn-primary
          v-else
          data-test="new-interface-create"
          prepend-icon="mdi-check"
          :text="t('newInterface.create')"
          @click="emit('create', scratch, path)"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { BindingId } from '../model/bindings'
  import type { JsonObject } from '@basyx/studio-sdk'
  import { computed, ref, shallowRef, watch } from 'vue'
  import { useI18n } from '../i18n'
  import { readAid } from '../model/aid'
  import { addInterface, setInterfaceField } from '../model/aid-edit'
  import { bindingOf, bindings } from '../model/bindings'
  import { clone } from '../model/elements'
  import ConnectionSection from './ConnectionSection.vue'
  import SecuritySection from './SecuritySection.vue'

  // A new interface in three steps: its protocol and name, where it is
  // reached, and how a client signs in. The steps edit a copy of the
  // submodel with the interface added; Create hands it to the editor as one
  // change, Cancel leaves the draft as it was.

  const props = defineProps<{ binding: BindingId, submodel: JsonObject }>()
  const emit = defineEmits<{ close: [], create: [submodel: JsonObject, path: string] }>()
  const { t } = useI18n()

  const step = ref(1)
  const protocol = ref<BindingId>(props.binding)
  const name = ref(t('editor.newInterfaceTitle', { protocol: bindingOf(props.binding).label }))
  const scratch = shallowRef<JsonObject>(props.submodel)
  const path = ref('')
  /** Bumped on every change, so the forms read the copy again. Not a key:
   *  remounting the forms would take the focus from the field being typed in. */
  const version = ref(0)

  const steps = computed(() => [t('newInterface.protocol'), t('editor.connection'), t('aid.security')])
  const item = computed(() => {
    void version.value
    return readAid(scratch.value).interfaces.find(entry => entry.path === path.value)
  })

  /** Starts over from the editor's draft with an interface of the protocol. */
  function setProtocol (binding: BindingId) {
    const wasDefault = name.value === t('editor.newInterfaceTitle', { protocol: bindingOf(protocol.value).label })
    protocol.value = binding
    if (wasDefault) {
      name.value = t('editor.newInterfaceTitle', { protocol: bindingOf(binding).label })
    }
    const copy = clone(props.submodel)
    path.value = addInterface(copy, binding, name.value)
    scratch.value = copy
    version.value++
  }

  function change (apply: (submodel: JsonObject) => void) {
    apply(scratch.value)
    version.value++
  }

  watch(name, value => change(submodel => setInterfaceField(submodel, path.value, 'title', value.trim())))

  setProtocol(props.binding)
</script>
