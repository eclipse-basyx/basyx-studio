<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The content of the shell list's drawer, which the layout renders
       (default.vue): this component loads data on the server, which renders
       it after its siblings, so a drawer of its own would register with the
       layout only after v-main has left out its room. -->
  <div class="d-flex flex-column h-100">
    <!-- Files dropped on the list are imported into the target. -->
    <FileDropZone
      class="d-flex flex-column flex-grow-1 overflow-hidden"
      :disabled="!canImport || !canCreate"
      :text="t('upload.dropTypes')"
      :title="t('upload.dropHere', { name: target?.name ?? '' })"
      @file="ui.openUpload($event)"
    >
      <!-- The search of the Web UI: suggestions for filters, the advanced query in its menu. -->
      <!-- As high as the page's header beside it, so their borders line up. -->
      <v-sheet-pane-header class="px-3 pt-3 pb-1">
        <SearchExpressionField
          v-model="search"
          :advanced-enabled="Boolean(queryTarget)"
          :loading="searching && found.isLoading.value"
          :query-active="rawQuery !== null"
          :scannable="canScan"
          @advanced="queryDialog = true"
          @clear-query="rawQuery = null"
          @scan="scanOpen = true"
        />

        <div v-if="localOnly && search" class="text-body-small text-medium-emphasis mt-1">{{ t('shells.localOnly') }}</div>

        <!-- Adding where the target and the user allow it (UX-006), as everywhere: new, pasted, from text or a file (A1). -->
        <AddMenu
          v-if="canCreate"
          block
          class="mt-2"
          :importable="canImport"
          :label="t('copies.add.shell')"
          :new-items="[{ title: t('wizard.newShell'), icon: 'mdi-plus', onClick: () => (wizardOpen = true) }]"
          :paste-label="copies.pasteable('shell')?.label ?? null"
          @import="ui.openUpload()"
          @paste="copies.paste(targetId)"
          @text="textOpen = true"
        />

        <!-- On the header's lower edge, as the page's tabs beside it. -->
        <v-chip-group v-model="filter" class="mt-auto" mandatory selected-class="text-primary">
          <v-chip filter :text="t('shells.all')" value="all" />
          <v-chip filter :text="t('shells.instances')" value="Instance" />
          <v-chip filter :text="t('shells.types')" value="Type" />
        </v-chip-group>
      </v-sheet-pane-header>

      <!-- Several open packages: one group each (package editing plan, M1). -->
      <PackageListGroups
        v-if="grouped"
        :active-key="activeKey"
        :current-target-id="targetId"
        :expression="applied"
        kind="shells"
        :kind-filter="filter"
        :search-state="searchState"
        @menu="(item, id, event) => openMenu(item as ShellSummary, event, id)"
      />

      <template v-else>
        <!-- A deep link to a shell the list has not loaded yet keeps it in sight (DoD 6). -->
        <v-list v-if="pinned" class="flex-shrink-0 px-2 py-1" lines="two" nav>
          <v-list-item
            active
            prepend-icon="mdi-pin-outline"
            :subtitle="pinned.id"
            :title="pinned.title"
            :to="{ path: `/targets/${targetId}/shells/${activeKey}`, query: searchState }"
          />
        </v-list>

        <ProblemAlert
          v-if="source.error.value && items.length === 0"
          class="ma-2"
          :error="source.error.value"
          retry
          @retry="source.refetch()"
        />

        <v-skeleton-loader v-else-if="loading && items.length === 0" type="list-item-avatar-two-line@6" />

        <!-- Virtualized (DoD 6): only the visible rows exist, so thousands of shells scroll smoothly.
           Rows near the end load the next page. -->
        <v-list
          v-else-if="filtered.length > 0"
          class="flex-grow-1 px-2 py-0"
          height="0"
          lines="two"
          nav
        >
          <v-virtual-scroll ref="scroller" height="100%" item-key="key" :items="filtered">
            <template #default="{ item: shell, index }">
              <v-list-item
                v-intersect.once="(visible: boolean) => visible && onRowSeen(shell.key, index)"
                :active="shell.key === activeKey"
                :class="[index === 0 ? 'mt-2' : undefined, menuOpen && menu?.shell.key === shell.key ? 'bg-surface-light' : undefined]"
                :title="shellTitle(shell)"
                :to="{ path: `/targets/${targetId}/shells/${shell.key}`, query: searchState }"
                @click="onOpen"
                @contextmenu="openMenu(shell, $event)"
              >
                <template #prepend>
                  <ShellAvatar :shell="shell" size="36" :target-id="targetId" :thumbnails="thumbnails" />
                </template>

                <template #subtitle>{{ shell.id }}</template>

                <!-- The marker sits at the edge, so it lines up from row to row. -->
                <template #append>
                  <v-chip
                    v-if="shell.assetKind === 'Type'"
                    class="me-1"
                    color="warning"
                    size="x-small"
                    :text="t('shells.type')"
                  />

                  <v-icon
                    v-if="availability[shell.key] && availability[shell.key] !== 'available'"
                    v-tooltip="t(`shells.availability.${availability[shell.key]}`)"
                    :aria-label="t(`shells.availability.${availability[shell.key]}`)"
                    class="me-1"
                    color="error"
                    :icon="availabilityIcons[availability[shell.key]!]"
                    size="small"
                  />
                </template>
              </v-list-item>
            </template>
          </v-virtual-scroll>
        </v-list>

        <!-- A target without any shell yet: the ways to add the first one. -->
        <v-empty-state
          v-else-if="source.data.value && unfiltered"
          icon="mdi-tray-arrow-down"
          size="64"
          :text="canImport && canCreate ? t('shells.emptyTextImport') : t('shells.emptyText')"
          :title="t('shells.empty')"
        >
          <template v-if="canImport && canCreate" #actions>
            <v-btn :text="t('upload.action')" variant="tonal" @click="ui.openUpload()" />
          </template>
        </v-empty-state>

        <v-empty-state
          v-else-if="source.data.value"
          icon="mdi-cube-off-outline"
          size="64"
          :text="t('shells.noneText')"
          :title="t('shells.none')"
        >
          <template #actions>
            <v-btn :text="t('shells.reset')" variant="tonal" @click="reset" />
          </template>
        </v-empty-state>

        <!-- Outside the v-if chain above: the next page is loading below the rows. -->
        <v-progress-linear v-if="loadingMore" class="flex-shrink-0" />
      </template>
    </FileDropZone>

    <v-divider />

    <v-list class="px-2 flex-shrink-0">
      <v-list-item
        :prepend-icon="target ? targetIcon(target) : 'mdi-server-network'"
        :subtitle="preferences.preferences.value.autoRefresh ? t('shells.refreshOn', { seconds: preferences.preferences.value.refreshIntervalSeconds }) : t('shells.refreshOff')"
        :title="target?.name"
        :to="`/targets/${targetId}`"
      />
    </v-list>
  </div>

  <ShellQueryDialog
    v-if="queryTarget"
    v-model="queryDialog"
    :expression="search ?? ''"
    :query="rawQuery"
    :query-target="queryTarget"
    :target-id="targetId"
    @apply="rawQuery = $event"
  />

  <QrScanDialog v-if="canScan" v-model="scanOpen" :target-id="targetId" />

  <template v-if="canCreate">
    <ShellWizard v-model="wizardOpen" :target-id="targetId" @created="onCreated" />

    <AasTextDialog v-model="textOpen" kind="shell" :target-id="targetId" :title="t('copies.text.title.shell')" />
  </template>

  <!-- A right-click on a row: the shell's actions at the pointer, without
       opening it; the row stays highlighted while the menu is open. -->
  <ShellActions
    v-if="menu"
    v-slot="{ actions }"
    :asset-kind="menu.shell.assetKind"
    :edit="editFromMenu"
    :global-asset-id="menu.shell.globalAssetId"
    :id-short="menu.shell.idShort"
    :label="shellTitle(menu.shell)"
    :shell-key="menu.shell.key"
    :target-id="menu.targetId"
    @deleted="onDeleted"
  >
    <v-menu v-model="menuOpen" :target="menu.at">
      <ResourceActionList :actions="splitActions(actions, 'narrow').menu" />
    </v-menu>
  </ShellActions>
</template>

<script lang="ts" setup>
  import type { LangString, Page, ShellAvailability, ShellCreateResult, ShellDetail, ShellSearchPage, ShellSummary } from '#shared/contract'
  import type { ParsedSearch } from '#shared/search/expression'
  import { useInfiniteQuery, useQueryCache } from '@pinia/colada'
  import { useDisplay } from 'vuetify'
  import { parseSearch } from '#shared/search/expression'
  import { langText, targetIcon } from '~/utils/aas'
  import { splitActions } from '~/utils/resource-header'

  const props = defineProps<{ targetId: string, activeKey: string | null }>()

  const { t } = useI18n()
  const api = useStudioApi()
  const ui = useUiStore()
  const preferences = usePreferences()
  const { mobile } = useDisplay()
  const targetQuery = useTarget(() => props.targetId)
  const { grouped } = useOpenPackages(() => props.targetId)
  const target = targetQuery.data
  // Lookup by asset ID needs discovery or queries on the repository (lookupShells).
  const canScan = computed(() => Boolean(target.value?.capabilities.discovery || target.value?.capabilities.queryTarget === 'repository'))
  const scanOpen = ref(false)
  // The creation wizard (MVP-5 plan, T3), in edit mode only.
  const canCreate = computed(() => Boolean(target.value?.capabilities.createResources))
  const wizardOpen = ref(false)
  const textOpen = ref(false)
  const canImport = targetQuery.canImport
  const copies = useCopyActions()

  async function onCreated (result: ShellCreateResult) {
    await queryCache.invalidateQueries({ key: ['targets', props.targetId] })
    await router.push(`/targets/${props.targetId}/shells/${result.shell.key}`)
  }

  const router = useRouter()

  const filter = ref<'all' | 'Instance' | 'Type'>('all')

  // The search, kept in the URL (MVP-4 plan, S2).
  const { search, applied, rawQuery, searchState, clear: clearSearch } = useListSearch()
  const queryDialog = ref(false)

  const queryTarget = computed(() => target.value?.capabilities.queryTarget ?? null)
  // AASX workspaces evaluate expressions themselves; other targets need a query endpoint.
  const serverSearch = computed(() => target.value !== undefined && target.value.capabilities.search !== 'filter')
  const localOnly = computed(() => target.value !== undefined && !serverSearch.value)
  const kindFilter = computed(() => (filter.value === 'Instance' || filter.value === 'Type' ? `assetKind=${filter.value}` : ''))
  const expression = computed(() => [applied.value, kindFilter.value].filter(Boolean).join(' '))
  const searching = computed(() => serverSearch.value && (rawQuery.value !== null || expression.value !== ''))
  const unfiltered = computed(() => applied.value === '' && rawQuery.value === null && filter.value === 'all')

  const shells = useInfiniteQuery({
    key: () => ['targets', props.targetId, 'shells'],
    query: ({ pageParam, signal }) => api<Page<ShellSummary>>(`/targets/${props.targetId}/shells`, {
      query: { limit: 100, cursor: pageParam ?? undefined },
      signal,
    }),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.page.nextCursor,
    enabled: () => target.value !== undefined && target.value.authenticationState !== 'required',
  })

  const mounted = ref(false)
  onMounted(() => (mounted.value = true))
  const found = useInfiniteQuery({
    key: () => ['targets', props.targetId, 'shells', 'search', rawQuery.value ?? expression.value],
    query: ({ pageParam, signal }) => api<ShellSearchPage>(`/targets/${props.targetId}/searches`, {
      method: 'POST',
      body: {
        scope: 'shells',
        ...(rawQuery.value ? { query: rawQuery.value } : { expression: expression.value }),
        limit: 100,
        cursor: pageParam ?? undefined,
      },
      signal,
    }),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.page.nextCursor,
    // Searches are POST requests, which only the browser can make (they need
    // its Origin); the server renders the list as loading.
    enabled: () => mounted.value && searching.value && target.value?.authenticationState !== 'required',
  })
  const loading = computed(() => source.value.isLoading.value || (searching.value && !mounted.value))

  const source = computed(() => (searching.value ? found : shells))
  const items = computed(() => source.value.data.value?.pages.flatMap(page => page.items) ?? [])
  const thumbnails = computed(() => target.value?.capabilities.files ?? false)

  function shellTitle (shell: ShellSummary): string {
    return langText(shell.displayName) ?? shell.idShort ?? shell.id
  }

  // Without a query endpoint, the search filters the loaded shells by the
  // fields a list row has, with the hint that it does not cover the target.
  const summaryFields: Partial<Record<ParsedSearch['filters'][number]['field'], (shell: ShellSummary) => string | null>> = {
    id: shell => shell.id,
    idShort: shell => shell.idShort,
    assetKind: shell => shell.assetKind,
    globalAssetId: shell => shell.globalAssetId,
  }
  function matchesLocally (shell: ShellSummary, search: ParsedSearch): boolean {
    const needle = search.text.toLowerCase()
    if (needle && ![shellTitle(shell), shell.idShort, shell.id, shell.globalAssetId].some(value => value?.toLowerCase().includes(needle))) {
      return false
    }
    return search.filters.every(item => {
      const value = summaryFields[item.field]?.(shell) ?? null
      const found = value !== null && (item.operator === 'contains' ? value.includes(item.value) : value === item.value)
      return item.operator === 'not-equals' ? !found : found
    })
  }

  const filtered = computed(() => {
    const local = parseSearch(applied.value)
    const list = items.value.filter(shell => {
      // Server searches include the kind, except raw queries, which stay as written.
      const kindOnServer = searching.value && rawQuery.value === null
      if (!kindOnServer && (filter.value === 'Instance' || filter.value === 'Type') && shell.assetKind !== filter.value) {
        return false
      }
      return searching.value || matchesLocally(shell, local)
    })
    // In the infrastructure's order: sorting loaded pages would only sort what is loaded.
    return list
  })

  // The open shell stays in sight: the list scrolls to it once it is loaded,
  // and until then it is pinned above the list (DoD 6).
  const scroller = useTemplateRef<{ scrollToIndex: (index: number) => void }>('scroller')
  const queryCache = useQueryCache()
  let scrolledTo: string | null = null
  watch([() => props.activeKey, () => filtered.value.length], async ([key]) => {
    const index = key ? filtered.value.findIndex(shell => shell.key === key) : -1
    if (key && index >= 0 && scrolledTo !== key) {
      scrolledTo = key
      await nextTick()
      scroller.value?.scrollToIndex(Math.max(0, index - 2))
    }
  }, { immediate: true })
  const pinned = computed(() => {
    const key = props.activeKey
    if (!key || items.value.some(shell => shell.key === key)) {
      return null
    }
    const detail = queryCache.getQueryData<ShellDetail>(['targets', props.targetId, 'shells', key])
    const shell = detail?.shell as { id?: string, idShort?: string, displayName?: LangString[] } | undefined
    return shell?.id ? { id: shell.id, title: langText(shell.displayName ?? []) ?? shell.idShort ?? shell.id } : null
  })

  // The next page, once one of the last rows is on screen.
  const loadingMore = ref(false)
  async function onRowSeen (key: string, index: number) {
    seen(key)
    const list = source.value
    if (index < filtered.value.length - 20 || !list.hasNextPage.value || loadingMore.value) {
      return
    }
    loadingMore.value = true
    try {
      await list.loadNextPage()
    } finally {
      loadingMore.value = false
    }
  }

  // Online markers (as in the BaSyx AAS Web UI): registry entries may point to
  // shells that cannot be opened. Rows are checked once when they come into
  // view, in batches; the markers are a hint, so failures are ignored.
  type Status = ShellAvailability['items'][number]['status']
  const availabilityIcons: Record<Status, string> = {
    available: 'mdi-check',
    forbidden: 'mdi-lock-outline',
    not_found: 'mdi-help-circle-outline',
    blocked: 'mdi-link-variant-off',
    unreachable: 'mdi-cloud-off-outline',
  }
  const availability = ref<Record<string, Status>>({})
  const pending = new Set<string>()
  let checkTimer: ReturnType<typeof setTimeout> | undefined
  function seen (key: string) {
    if (target.value?.capabilities.listSource !== 'registry' || key in availability.value) {
      return
    }
    pending.add(key)
    clearTimeout(checkTimer)
    checkTimer = setTimeout(checkAvailability, 300)
  }
  async function checkAvailability () {
    const keys = [...pending].slice(0, 50)
    for (const key of keys) {
      pending.delete(key)
    }
    if (keys.length === 0) {
      return
    }
    const targetId = props.targetId
    try {
      const result = await api<ShellAvailability>(`/targets/${targetId}/shell-availability`, { method: 'POST', body: { keys } })
      if (targetId === props.targetId) {
        availability.value = { ...availability.value, ...Object.fromEntries(result.items.map(item => [item.key, item.status])) }
      }
    } catch {
      // Without markers the list still works.
    }
    if (pending.size > 0) {
      checkTimer = setTimeout(checkAvailability, 300)
    }
  }
  watch(() => props.targetId, () => {
    availability.value = {}
    pending.clear()
  })
  onScopeDispose(() => clearTimeout(checkTimer))

  function onOpen () {
    if (mobile.value) {
      ui.listDrawer = false
    }
  }

  // A right-click opens the shell's actions at the pointer; the shell stays closed.
  // With several packages open, a row may belong to another package than the page's.
  const menu = ref<{ shell: ShellSummary, targetId: string, at: [number, number] } | null>(null)
  const menuOpen = ref(false)
  function openMenu (shell: ShellSummary, event: MouseEvent, targetId = props.targetId) {
    event.preventDefault()
    menu.value = { shell, targetId, at: [event.clientX, event.clientY] }
    menuOpen.value = true
  }
  /** Edit opens the shell, whose page then opens its form. */
  function editFromMenu () {
    const entry = menu.value
    if (entry) {
      ui.pageRequest = { targetId: entry.targetId, key: entry.shell.key, action: 'edit' }
      void router.push({ path: `/targets/${entry.targetId}/shells/${entry.shell.key}`, query: searchState.value })
    }
  }
  function onDeleted () {
    if (menu.value?.targetId === props.targetId && menu.value.shell.key === props.activeKey) {
      void router.push({ path: `/targets/${props.targetId}/shells`, query: searchState.value })
    }
  }

  function reset () {
    clearSearch()
    filter.value = 'all'
  }
</script>
