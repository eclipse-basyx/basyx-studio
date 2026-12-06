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
       (`menuAt`), searchable once it is long. -->
  <v-menu
    location="bottom start"
    :model-value="menuAt !== null"
    :target="menuAt ?? undefined"
    @after-enter="search?.focus()"
    @after-leave="query = ''"
    @update:model-value="open => open || (menuAt = null)"
  >
    <v-card class="d-flex flex-column" max-height="480" min-width="320">
      <!-- Clicks in the field keep the menu open; items close it. -->
      <div v-if="count > searchFrom" class="pa-2 flex-shrink-0" @click.stop>
        <v-text-field-search
          ref="search"
          v-model="query"
          data-test="list-search"
          :label="t('editor.searchList')"
          @keydown.enter="pickFirst"
        />
      </div>

      <div ref="items" class="overflow-y-auto">
        <slot :query="query.trim().toLowerCase()" />
      </div>
    </v-card>
  </v-menu>
</template>

<script lang="ts" setup>
  import { ref, useTemplateRef } from 'vue'
  import { useI18n } from '../i18n'

  // The editors' bar and their list (interfaces or mappings). The list is a
  // menu at the page's title, so the page keeps the app's whole width. The
  // default slot gets the search in lower case (`query`) to filter by.

  defineProps<{ count: number }>()
  /** The title the menu opens at; null while it is closed. */
  const menuAt = defineModel<HTMLElement | null>('menuAt', { default: null })
  const { t } = useI18n()

  /** Up to this many items the menu shows them without a search field. */
  const searchFrom = 6

  const query = ref('')
  const search = useTemplateRef<{ focus: () => void }>('search')
  const items = useTemplateRef<HTMLElement>('items')

  /** Enter in the search opens the first item that matches. */
  function pickFirst () {
    items.value?.querySelector<HTMLElement>('.v-list-item')?.click()
  }
</script>
