<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog max-width="720" :model-value="true" scrollable @update:model-value="emit('close')">
    <v-card data-test="browse-topics-dialog">
      <v-card-header class="flex-shrink-0">
        <v-card-title>{{ t('datalink.browseTopicsTitle') }}</v-card-title>
        <v-card-subtitle class="text-mono">{{ base }}</v-card-subtitle>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4 d-flex flex-column ga-3">
        <!-- No <form>: app frames are sandboxed without allow-forms, which drops submits. -->
        <div class="d-flex align-start ga-2">
          <v-text-field
            v-model="filter"
            data-test="browse-filter"
            :disabled="loading"
            :hint="t('datalink.topicFilterHint')"
            :label="t('datalink.topicFilter')"
            persistent-hint
            @keydown.enter="list"
          />

          <v-btn data-test="browse-list" :disabled="loading" :text="t('datalink.listTopics')" @click="list" />
        </div>

        <v-progress-linear v-if="loading" />

        <v-alert v-if="problem" data-test="browse-error" :text="problem" type="error" />

        <v-alert v-if="result?.truncated" :text="t('datalink.topicsTruncated')" type="info" />

        <div v-if="result && result.topics.length === 0" class="text-body-medium text-medium-emphasis">{{ t('datalink.noTopics') }}</div>

        <v-list v-else-if="result">
          <v-list-item
            v-for="topic in result.topics"
            :key="topic.topic"
            data-test="browse-topic"
            :subtitle="[topic.type, topic.contentType].filter(Boolean).join(' · ')"
            :title="topic.topic"
            @click="toggle(topic)"
          >
            <template #prepend>
              <!-- The row toggles it; the box only shows the state. -->
              <v-checkbox-btn class="pe-none" :model-value="picked.has(topic.topic)" tabindex="-1" />
            </template>
          </v-list-item>
        </v-list>
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn :text="t('editor.cancel')" @click="emit('close')" />

        <v-btn-primary
          data-test="browse-apply"
          :disabled="picked.size === 0"
          :text="t('datalink.addPicked', { count: picked.size })"
          @click="emit('apply', [...picked.values()].map(propertyOfTopic))"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { BrowsedTopics, BrowseTarget, BrowseTopic } from '../datalink'
  import type { ImportedProperty } from '../model/imports'
  import type { StudioClient } from '@basyx/studio-sdk'
  import { reactive, ref } from 'vue'
  import { browseTopics, problemText, propertyOfTopic } from '../datalink'
  import { useI18n } from '../i18n'

  // Browsing an MQTT broker through DataLink (ADR 0062): DataLink subscribes
  // the filter on the interface's broker (`target`), listens for five seconds and lists the topics it got a
  // message on. Picked topics, from any listing, become subscribed
  // properties with the href, type and content type DataLink suggests.

  const props = defineProps<{ client: StudioClient, base: string, target: BrowseTarget }>()
  const emit = defineEmits<{ close: [], apply: [properties: ImportedProperty[]] }>()
  const { t } = useI18n()

  const filter = ref('#')
  const result = ref<BrowsedTopics | null>(null)
  const loading = ref(false)
  const problem = ref<string | null>(null)
  /** Picked topics, from any listing, by name. */
  const picked = reactive(new Map<string, BrowseTopic>())

  async function list () {
    if (loading.value) {
      return
    }
    loading.value = true
    problem.value = null
    result.value = null
    const answer = await browseTopics(props.client, props.target, filter.value.trim() || '#')
    loading.value = false
    if (answer.ok) {
      result.value = { topics: Array.isArray(answer.value.topics) ? answer.value.topics : [], truncated: answer.value.truncated === true }
    } else {
      problem.value = problemText(t, 'browse', answer.problem)
    }
  }

  function toggle (topic: BrowseTopic) {
    if (picked.has(topic.topic)) {
      picked.delete(topic.topic)
    } else {
      picked.set(topic.topic, topic)
    }
  }
</script>
