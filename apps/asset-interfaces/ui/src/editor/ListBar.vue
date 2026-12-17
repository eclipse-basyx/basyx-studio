<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The editor's bar: at its start what to show and what to add, at its
       end the submodel and what concerns all of it. -->
  <v-app-bar data-test="list-bar">
    <div class="d-flex align-center ga-2 px-3 flex-grow-1 overflow-hidden">
      <slot name="start" />

      <v-spacer />

      <slot name="end" />
    </div>
  </v-app-bar>

  <!-- The list of interfaces or mappings, as a menu at the page's title
       (`activator`), searchable once it is long. -->
  <v-menu
    v-if="activator"
    v-model="open"
    :activator="activator"
    location="bottom start"
    @after-enter="search?.focus()"
    @after-leave="query = ''"
  >
    <v-card class="d-flex flex-column" max-height="480" min-width="320">
      <!-- Clicks in the field keep the menu open; items close it. -->
      <div v-if="items.length > searchFrom" class="pa-2 flex-shrink-0" @click.stop>
        <v-text-field-search
          ref="search"
          v-model="query"
          data-test="list-search"
          :label="t('editor.searchList')"
          @keydown.enter="pickFirst"
        />
      </div>

      <v-list class="overflow-y-auto">
        <v-list-subheader>{{ heading }}</v-list-subheader>

        <v-list-item
          v-for="item in shown"
          :key="item.key"
          :active="item.active"
          :data-test="itemTest"
          :prepend-icon="item.icon"
          :subtitle="item.subtitle"
          :title="item.title"
          @click="emit('select', item.key)"
          @contextmenu="(event: MouseEvent) => emit('contextmenu', event, item.key)"
        >
          <template v-if="item.unsaved || item.severity" #append>
            <div class="d-flex align-center ga-1">
              <v-badge-unsaved
                v-if="item.unsaved"
                v-tooltip="t('editor.unsaved')"
                :aria-label="t('editor.unsaved')"
                data-test="item-unsaved"
                role="img"
              />

              <v-icon
                v-if="item.severity"
                v-tooltip="item.severity.text"
                aria-hidden="false"
                :aria-label="item.severity.text"
                :color="item.severity.level"
                :icon="item.severity.level === 'error' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'"
                role="img"
              />
            </div>
          </template>
        </v-list-item>
      </v-list>
    </v-card>
  </v-menu>
</template>

<script lang="ts" setup>
  import { computed, ref, useTemplateRef } from 'vue'
  import { matchesQuery } from '../context'
  import { useI18n } from '../i18n'

  // The editors' bar and their list (interfaces or mappings). The list is a
  // menu at the page's title, so the page keeps the app's whole width.

  export interface ListBarItem {
    key: string
    title: string
    subtitle: string
    icon: string
    active: boolean
    /** Texts besides the title and subtitle that the search finds it by. */
    search?: Array<string | undefined>
    unsaved?: boolean
    severity?: { level: 'error' | 'warning', text: string }
  }

  const props = defineProps<{
    items: ListBarItem[]
    heading: string
    /** The items' `data-test`. */
    itemTest: string
    /** The page's title, which opens the list. */
    activator?: HTMLElement
  }>()
  const emit = defineEmits<{ select: [key: string], contextmenu: [event: MouseEvent, key: string] }>()
  const { t } = useI18n()

  /** Up to this many items the menu shows them without a search field. */
  const searchFrom = 6

  const open = ref(false)
  const query = ref('')
  const search = useTemplateRef<{ focus: () => void }>('search')

  const shown = computed(() => {
    const words = query.value.trim().toLowerCase()
    return props.items.filter(item => matchesQuery(words, item.title, item.subtitle, ...item.search ?? []))
  })

  /** Enter in the search opens the first item that matches. */
  function pickFirst () {
    const first = shown.value[0]
    if (first) {
      open.value = false
      emit('select', first.key)
    }
  }
</script>
