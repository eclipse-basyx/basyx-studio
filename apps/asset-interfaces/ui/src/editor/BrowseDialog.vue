<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog max-width="720" :model-value="true" scrollable @update:model-value="emit('close')">
    <v-card data-test="browse-dialog">
      <v-card-header class="flex-shrink-0">
        <v-card-title>{{ t('datalink.browseTitle') }}</v-card-title>
        <v-card-subtitle class="text-mono">{{ base }}</v-card-subtitle>
      </v-card-header>

      <v-divider />

      <v-card-text class="pa-4 d-flex flex-column ga-3">
        <!-- The nodes from the Objects folder down; going back shows a level read before, and a level without a result loads again. -->
        <div class="d-flex flex-wrap align-center ga-1" data-test="browse-path">
          <template v-for="(level, index) in levels" :key="index">
            <v-icon v-if="index > 0" icon="mdi-chevron-right" size="small" />
            <v-btn :disabled="loading || (index === levels.length - 1 && level.result !== undefined)" :text="level.title" @click="back(index)" />
          </template>
        </div>

        <v-progress-linear v-if="loading" />

        <v-alert v-if="problem" data-test="browse-error" :text="problem" type="error" />

        <v-alert v-if="current?.truncated" :text="t('datalink.truncated')" type="info" />

        <div v-if="current && current.nodes.length === 0" class="text-body-medium text-medium-emphasis">{{ t('datalink.noNodes') }}</div>

        <v-list v-else-if="current">
          <template v-for="node in current.nodes" :key="node.nodeId">
            <v-list-item
              v-if="node.nodeClass === 'Object'"
              append-icon="mdi-chevron-right"
              data-test="browse-object"
              :disabled="loading"
              prepend-icon="mdi-folder-outline"
              :subtitle="node.browseName"
              :title="node.displayName || node.browseName"
              @click="open(node)"
            />

            <v-list-item
              v-else
              data-test="browse-variable"
              :subtitle="variableSubtitle(node)"
              :title="node.displayName || node.browseName"
              @click="toggle(node)"
            >
              <template #prepend>
                <!-- The row toggles it; the box only shows the state. -->
                <v-checkbox-btn class="pe-none" :model-value="picked.has(node.nodeId)" tabindex="-1" />
              </template>
            </v-list-item>
          </template>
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
          @click="emit('apply', [...picked.values()].map(propertyOfNode))"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { BrowseLevel, BrowseNode, BrowseTarget } from '../datalink'
  import type { ImportedProperty } from '../model/imports'
  import type { StudioClient } from '@basyx/studio-sdk'
  import { computed, onMounted, reactive, ref } from 'vue'
  import { browse, problemText, propertyOfNode } from '../datalink'
  import { useI18n } from '../i18n'

  // Browsing an OPC UA server through DataLink (ADR 0062): one level per
  // call, from the Objects folder down, of the interface's base, or of the
  // saved interface with its security (`target`). Objects open the next level; picked variables become
  // properties with their href, browse path and the type DataLink suggests.

  const props = defineProps<{ client: StudioClient, base: string, target: BrowseTarget }>()
  const emit = defineEmits<{ close: [], apply: [properties: ImportedProperty[]] }>()
  const { t } = useI18n()

  /** The levels opened so far, the Objects folder first. */
  const levels = ref<Array<{ title: string, node?: BrowseNode, result?: BrowseLevel }>>([{ title: 'Objects' }])
  const loading = ref(false)
  const problem = ref<string | null>(null)
  /** Picked variables, on any level, by node ID. */
  const picked = reactive(new Map<string, BrowseNode>())

  const current = computed(() => levels.value.at(-1)?.result)

  async function load () {
    const level = levels.value.at(-1)!
    loading.value = true
    problem.value = null
    const result = await browse(props.client, props.target, level.node)
    loading.value = false
    if (result.ok) {
      level.result = { nodes: Array.isArray(result.value.nodes) ? result.value.nodes : [], truncated: result.value.truncated === true }
    } else {
      problem.value = problemText(t, 'browse', result.problem)
    }
  }

  function open (node: BrowseNode) {
    levels.value.push({ title: node.displayName || node.browseName, node })
    void load()
  }

  function back (index: number) {
    levels.value = levels.value.slice(0, index + 1)
    problem.value = null
    if (!current.value) {
      void load()
    }
  }

  function toggle (node: BrowseNode) {
    if (picked.has(node.nodeId)) {
      picked.delete(node.nodeId)
    } else {
      picked.set(node.nodeId, node)
    }
  }

  function variableSubtitle (node: BrowseNode): string {
    return [node.dataType, node.type ?? t('datalink.notReadable')].filter(Boolean).join(' · ')
  }

  onMounted(load)
</script>
