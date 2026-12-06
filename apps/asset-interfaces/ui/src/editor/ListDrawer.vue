<template>
  <!-- The list, the whole height of the page: what to add on top, the
       items, and at its foot the submodel and the toggle that folds it to
       a rail of icons. -->
  <v-navigation-drawer
    v-if="!tight"
    :model-value="list.shown.value"
    permanent
    :rail="folds"
    rail-width="64"
    width="300"
  >
    <div class="d-flex flex-column h-100">
      <div class="d-flex flex-column align-stretch ga-3 pa-3">
        <slot :header="false" name="top" :rail="folds" />
      </div>

      <div class="flex-grow-1 overflow-y-auto overflow-x-hidden">
        <slot query="" :rail="folds" />
      </div>

      <v-divider />

      <div :class="['d-flex align-center ga-1 pa-2', folds ? 'flex-column' : undefined]">
        <slot :header="false" name="foot" :rail="folds" />

        <v-btn
          v-if="list.ownToggle.value"
          v-tooltip="folds ? t('editor.showList') : t('editor.foldList')"
          :aria-label="folds ? t('editor.showList') : t('editor.foldList')"
          data-test="toggle-list"
          :icon="folds ? listClosedIcon : listOpenIcon"
          @click="list.toggle"
        />
      </div>
    </div>
  </v-navigation-drawer>

  <!-- In a tight app the list is a menu at the selected item's name, in a
       bar with the rest of the list's controls as icons. -->
  <v-app-bar v-if="tight" data-test="list-bar">
    <div class="d-flex align-center ga-1 px-2 flex-grow-1 overflow-hidden">
      <slot :header="true" name="top" :rail="true" />

      <v-menu
        v-model="menu"
        location="bottom start"
        @after-enter="search?.focus()"
        @after-leave="query = ''"
      >
        <template #activator="{ props: menuProps }">
          <v-btn
            append-icon="mdi-menu-down"
            class="flex-shrink-1"
            data-test="list-menu"
            min-width="0"
            :prepend-icon="current?.icon"
            v-bind="menuProps"
          >
            <span class="text-truncate">{{ current?.title ?? label }}</span>
          </v-btn>
        </template>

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
            <slot :query="query.trim().toLowerCase()" :rail="false" />
          </div>
        </v-card>
      </v-menu>

      <v-spacer />

      <slot :header="true" name="foot" :rail="true" />
    </div>
  </v-app-bar>
</template>

<script lang="ts" setup>
  import type { useListToggle } from '../context'
  import { computed, ref, useTemplateRef } from 'vue'
  import { useI18n } from '../i18n'
  import { listClosedIcon, listOpenIcon } from '../icons'

  // The editors' list (interfaces or mappings). It folds while a side sheet
  // is open below 1920 px (`folded`), so the page keeps its width. In a tight
  // app (`tight`), e.g. next to Studio's shell list in a small window, it
  // is a menu in a bar on top instead, searchable once it is long. The
  // default slot gets the search in lower case (`query`) to filter by.

  const props = defineProps<{
    list: ReturnType<typeof useListToggle>
    label: string
    count: number
    current?: { title: string, icon: string }
    folded?: boolean
    tight?: boolean
  }>()
  const { t } = useI18n()

  /** Up to this many items the menu shows them without a search field. */
  const searchFrom = 6

  const menu = ref(false)
  const query = ref('')
  const search = useTemplateRef<{ focus: () => void }>('search')
  const items = useTemplateRef<HTMLElement>('items')
  const folds = computed(() => props.list.folded.value || props.folded === true)

  /** Enter in the search opens the first item that matches. */
  function pickFirst () {
    items.value?.querySelector<HTMLElement>('.v-list-item')?.click()
  }
</script>
