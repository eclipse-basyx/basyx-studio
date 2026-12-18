<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column h-100">
    <!-- The shell list is the layout's (default.vue); the details drawer
         registers from here. The header stays at the top and the content
         below it scrolls; a full-page app's tab fills the height below the
         header (appFills), as does the JSON's code view. -->

    <!-- The shell's header and its tabs, in the drawers' colour (ADR 0060):
         they say which shell the tabs below belong to, also while an app's
         tab is open. -->
    <v-sheet-page-header v-if="headerShown">
      <!-- Shell header: thumbnail, title, meta line and actions, with the
           identifiers in ⋮ and the global asset ID as a QR code (package
           editing plan, H1). -->
      <ShellActions
        v-slot="{ actions, open }"
        :asset-kind="assetKind"
        :edit="editShell"
        :global-asset-id="globalAssetId"
        :id-short="shellJson.idShort ?? null"
        :label="shellLabel"
        :past="Boolean(asOfIso)"
        :shell-key="shellKey"
        :target-id="targetId"
        @deleted="router.push(`/targets/${targetId}/shells`)"
      >
        <ResourceHeader
          :actions="tab === 'submodels' ? actions : actions.filter(action => action.id !== 'edit')"
          :collapsed="collapsed"
          :identifiers="identifiers"
          :meta="headerMeta"
          :title="shellLabel"
          @toggle="toggleHeader"
        >
          <template #avatar="{ size, iconSize }">
            <ShellAvatar
              :icon-size="iconSize"
              :shell="{ key: shellKey, idShort: shellJson.idShort ?? null, assetKind, thumbnail: hasThumbnail, thumbnailUrl }"
              :size="size"
              :target-id="targetId"
              :thumbnails="capabilities.files"
            />
          </template>

          <template v-if="globalAssetId" #actions-append>
            <v-btn-secondary
              v-tooltip="t('qr.show')"
              :aria-label="t('qr.show')"
              icon="mdi-qrcode"
              size="small"
              @click="open('qr')"
            />
          </template>

          <template #tabs="{ compact }">
            <!-- The tabs sit on the header's lower edge. The active tab's own
               actions sit at the end of the row (#shell-tab-actions, e.g. the
               Overview's widgets). -->
            <div class="d-flex align-center">
              <PageViewTabs
                v-model="tab"
                :add-title="addTabShown ? t('shell.addTab') : undefined"
                :apps="appViews"
                class="flex-1-1-0 overflow-hidden"
                :more="moreViews"
                :views="mainViews"
                @add="addMenu = true"
              >
                <!-- Named where the expanded header has room, as a bare + says
                     nothing before the first app tab; on phones in the view
                     menu, and its apps open below that. -->
                <template v-if="addTabShown" #append="{ labelled }">
                  <v-menu ref="addTabMenu" v-model="addMenu" :target="phone ? '[data-test=tab-more]' : undefined">
                    <template v-if="!phone" #activator="{ props: menuProps }">
                      <v-btn
                        v-tooltip="{ text: t('shell.addTab'), disabled: labelled }"
                        :aria-label="t('shell.addTab')"
                        class="align-self-center flex-shrink-0"
                        data-test="shell-add-tab"
                        :icon="labelled ? undefined : 'mdi-plus'"
                        :prepend-icon="labelled ? 'mdi-plus' : undefined"
                        :size="labelled ? undefined : 'small'"
                        :text="labelled ? t('shell.addTab') : undefined"
                        v-bind="menuProps"
                      />
                    </template>

                    <v-list>
                      <template v-if="addableApps.length > 0">
                        <v-list-subheader :title="t('shell.addTabTitle')" />

                        <v-list-item
                          v-for="app in addableApps"
                          :key="app.key"
                          :data-test="`shell-add-${app.module.route}`"
                          :prepend-icon="app.module.icon ?? 'mdi-puzzle-outline'"
                          :subtitle="label(app.module.appTitle) === label(app.module.title) ? undefined : label(app.module.appTitle)"
                          :title="label(app.module.title)"
                          @click="addTab(app.key)"
                        />
                      </template>

                      <template v-if="session.isAdmin">
                        <v-divider v-if="addableApps.length > 0" />

                        <v-list-item prepend-icon="mdi-puzzle-outline" :title="t('shell.moreApps')" @click="panel.open('apps')" />
                      </template>
                    </v-list>
                  </v-menu>
                </template>
              </PageViewTabs>

              <!-- The open app's unsaved changes (ADR 0060): Studio saves them for it.
                   Compact on phones and tablets and in a crowded collapsed row:
                   Discard and Save are icons, the count is Save's badge, not a chip. -->
              <div v-if="activeUnsaved" class="d-flex align-center flex-shrink-0 ga-2 ms-2" data-test="shell-tab-unsaved">
                <!-- Neutral, so the count reads in both themes; the dot carries the warning colour. -->
                <v-chip v-if="!compact || !activeUnsaved.canSave" :text="t('unsaved.chip', activeUnsaved.changes.length)">
                  <template #prepend>
                    <v-icon color="warning" icon="mdi-circle-medium" start />
                  </template>
                </v-chip>

                <template v-if="activeUnsaved.canSave">
                  <v-btn
                    v-tooltip="{ text: t('unsaved.discard'), disabled: !compact }"
                    :aria-label="t('unsaved.discard')"
                    data-test="shell-tab-discard"
                    :disabled="pendingAction === 'save'"
                    :icon="compact ? 'mdi-delete-outline' : undefined"
                    :loading="pendingAction === 'discard'"
                    :size="compact ? 'small' : undefined"
                    :text="compact ? undefined : t('unsaved.discard')"
                    @click="discardOpen = true"
                  />

                  <v-badge color="warning" :content="activeUnsaved.changes.length" :model-value="compact">
                    <v-btn-primary
                      v-tooltip="{ text: `${t('unsaved.save')} · ${t('unsaved.chip', activeUnsaved.changes.length)}`, disabled: !compact }"
                      :aria-label="compact ? `${t('unsaved.save')} · ${t('unsaved.chip', activeUnsaved.changes.length)}` : undefined"
                      data-test="shell-tab-save"
                      :disabled="pendingAction === 'discard'"
                      :icon="compact ? 'mdi-content-save' : undefined"
                      :loading="pendingAction === 'save'"
                      :size="compact ? 'small' : undefined"
                      :text="compact ? undefined : t('unsaved.save')"
                      @click="actOnApp('save')"
                    />
                  </v-badge>
                </template>

                <!-- Asked first, as the app drops all of them at once. -->
                <v-dialog v-model="discardOpen" max-width="480">
                  <DialogCard data-test="shell-tab-discard-dialog" :title="t('unsaved.discardTitle', activeUnsaved.changes.length)">
                    {{ t('unsaved.discardText', { app: activeAppTitle }) }}

                    <template #actions>
                      <v-btn data-test="shell-tab-keep-editing" :text="t('unsaved.keepEditing')" @click="discardOpen = false" />
                      <v-btn-primary color="error" data-test="shell-tab-discard-confirm" :text="t('unsaved.discard')" @click="discard" />
                    </template>
                  </DialogCard>
                </v-dialog>
              </div>

              <div id="shell-tab-actions" class="d-flex align-center flex-shrink-0 ga-1" />
            </div>
          </template>
        </ResourceHeader>
      </ShellActions>
    </v-sheet-page-header>

    <div class="flex-grow-1" :class="fills ? 'd-flex flex-column overflow-hidden' : 'overflow-y-auto'" @scroll="onScroll">
      <ProblemAlert v-if="actionError" class="ma-4 mb-0" :error="actionError" />

      <!-- The tree and the changes centred, at most 1440 px wide, so names
           and values stay close; the Overview, a dashboard, and the JSON
           use the whole width, as the header does. -->
      <v-container v-show="!appTabShown && !jsonShown" :max-width="tab === 'overview' ? 'none' : 1440">
        <ProblemAlert v-if="target.error.value" :error="target.error.value" retry @retry="target.refetch()" />

        <TargetAuthorization
          v-else-if="target.data.value && (target.needsAuthorization.value || authRequired)"
          :target="target.data.value"
          @authorized="onAuthorized"
        />

        <ProblemAlert v-else-if="shell.error.value" :error="shell.error.value" retry @retry="shell.refetch()" />

        <v-skeleton-loader v-else-if="!shell.data.value || !target.data.value" type="card, article" />

        <template v-else>
          <!-- Hidden at once for an app tab, so the app's pane does not wait
             below the leaving tab's transition. -->
          <v-tabs-window v-show="!appTabShown" v-model="tab">
            <!-- Eager: the card's dialogs serve the palette's structure actions on every tab. -->
            <v-tabs-window-item eager value="submodels">
              <ElementTreeCard
                :empty="Boolean(refs.data.value) && submodelRefs.length === 0"
                :empty-text="t('shell.noSubmodels')"
                :refs-error="refs.error.value"
                :refs-loading="refs.isLoading.value"
                @retry="refs.refetch()"
              >
                <!-- Submodels of this shell: new, pasted, from text or a file (A1). -->
                <template #toolbar>
                  <AddMenu
                    v-if="canEditShell"
                    compact
                    importable
                    :label="t('copies.add.submodel')"
                    :new-items="[{ title: t('wizard.addSubmodel'), icon: 'mdi-plus', onClick: () => (addSubmodelOpen = true) }]"
                    :paste-label="pastedSubmodel?.label ?? null"
                    @import="ui.openUpload(null, shellKey)"
                    @paste="pasteSubmodel"
                    @text="textOpen = true"
                  />
                </template>

                <template #submodel-actions="{ item }">
                  <v-list-item
                    v-if="capabilities.submodelListSource"
                    prepend-icon="$sm"
                    :title="t('edit.openInSubmodels')"
                    :to="{ path: `/targets/${targetId}/submodels`, query: { submodel: item.submodelKey } }"
                  />

                  <v-divider v-if="canEditShell" />

                  <v-list-item
                    v-if="canEditShell"
                    base-color="error"
                    prepend-icon="mdi-file-remove-outline"
                    :title="t('edit.removeSubmodel')"
                    @click="removeSubmodelTarget = item"
                  />
                </template>
              </ElementTreeCard>
            </v-tabs-window-item>

            <v-tabs-window-item value="overview">
              <ShellOverview
                v-if="tab === 'overview'"
                :at="asOfIso"
                :can-update="key => tree.canIn(key, 'update')"
                :overview-key="shellKey"
                :refresh-seconds="refreshSeconds"
                :refs="submodelRefs"
                :shell-id="shellId"
                :signals="liveSignals"
                :target="target.data.value"
                :unit-of="unitOf"
                @open="tree.openFromOverview"
                @select="tree.select"
              />
            </v-tabs-window-item>

            <v-tabs-window-item value="changes">
              <ShellChanges
                v-if="tab === 'changes'"
                :refs="submodelRefs"
                :shell-id="shellId"
                :shell-label="shellLabel"
                :target-id="targetId"
              />
            </v-tabs-window-item>

          </v-tabs-window>

          <AasTextDialog
            v-if="canEditShell"
            v-model="textOpen"
            :destination-shell-key="shellKey"
            kind="submodel"
            :target-id="targetId"
            :title="t('copies.text.title.submodel')"
          />

          <v-dialog max-width="480" :model-value="removeSubmodelTarget !== null" @update:model-value="open => { if (!open) removeSubmodelTarget = null }">
            <DialogCard :title="t('edit.removeSubmodelTitle', { name: removeSubmodelTarget?.title ?? '' })">
              {{ t('edit.removeSubmodelText') }}

              <v-checkbox
                v-if="removeSubmodelTarget && tree.canIn(removeSubmodelTarget.submodelKey, 'delete')"
                v-model="alsoDelete"
                class="mt-2"
                :label="t('edit.alsoDelete')"
              />

              <template #actions>
                <v-btn :text="t('common.cancel')" @click="removeSubmodelTarget = null" />
                <v-btn-primary color="error" :loading="removingSubmodel" :text="t('edit.removeSubmodel')" @click="removeSubmodel" />
              </template>
            </DialogCard>
          </v-dialog>

          <SubmodelAddDialog v-model="addSubmodelOpen" :shell-key="shellKey" :target-id="targetId" @added="afterShellChange" />
        </template>
      </v-container>

      <!-- The JSON fills the height below the header; only its code scrolls. -->
      <v-container v-if="jsonShown" class="d-flex flex-column flex-grow-1 overflow-hidden" max-width="none">
        <v-card class="d-flex flex-column flex-grow-1">
          <JsonPanel :file-name="jsonFileName" :label="t('shell.jsonLabel')" :value="shellJson" />
        </v-card>
      </v-container>

      <!-- Each app tab's frame stays once opened, so switching tabs keeps
         what the app shows and has not saved. A full-page app fills the
         window below the header, edge to edge; another sits in a card on
         the page, as a module page shows it (ADR 0045). -->
      <template v-if="headerShown">
        <!-- An app tab from a link, for an app that is not installed (anymore). -->
        <v-container v-if="appTabShown && !openApp" data-test="shell-app-unavailable">
          <ProblemAlert v-if="contributions.error.value" :error="contributions.error.value" retry @retry="contributions.refetch()" />

          <v-progress-linear v-else-if="contributions.isPending.value" />

          <v-alert v-else :text="t('apps.notInstalled')" type="info" />
        </v-container>

        <template v-for="app in appTabs" :key="`${shellKey}:${app.key}`">
          <div
            v-if="visitedApps.includes(app.key) && app.module.layout === 'fullPage'"
            v-show="tab === app.key"
            class="d-flex flex-column flex-grow-1 overflow-hidden"
            :data-test="`shell-app-${app.module.route}`"
          >
            <AppFrame :ref="frame => setAppFrame(app.key, frame)" v-bind="appFrameBindings(app.key, app.module)" />
          </div>

          <v-container v-else-if="visitedApps.includes(app.key)" v-show="tab === app.key" :data-test="`shell-app-${app.module.route}`">
            <v-card-pane>
              <AppFrame :ref="frame => setAppFrame(app.key, frame)" v-bind="appFrameBindings(app.key, app.module)" />
            </v-card-pane>
          </v-container>
        </template>
      </template>
    </div>

    <ElementDetailsDrawer
      v-if="target.data.value && shell.data.value"
      v-model:mode="detailsMode"
      v-model:view="detailsView"
      :at="asOfIso"
      :can-invoke="canInvoke"
      :can-write="canWrite"
      :capabilities="capabilities"
      :creating="creating"
      :editing-shell="editingShell"
      :history="selectedHistory"
      :item="selectedItem"
      :overview-key="shellKey"
      :refreshing="Boolean(refreshSeconds)"
      :shell-detail="shell.data.value"
      :shell-id="shellId"
      :submodel-label="selectedSubmodelLabel"
      :submodel-ref="selectedRef"
      :target="target.data.value"
      @cancel-create="creating = null"
      @changed="tree.onElementChanged"
      @close-shell="editingShell = false"
      @created="tree.onCreated"
      @select="tree.select"
      @shell-changed="onShellChanged"
    />
  </div>
</template>

<script lang="ts" setup>
  import type { EffectiveRights, ModuleContributionInfo, ShellDetail, SubmodelRef, TargetCapabilities, UnsavedAction, UnsavedChange } from '#shared/contract'
  import type { ShellTreeItem } from '~/composables/useShellTrees'
  import { useQuery, useQueryCache } from '@pinia/colada'
  import { useDisplay } from 'vuetify'
  import { noCapabilities } from '#shared/contract'
  import { provideElementTree, useElementTree } from '~/composables/useElementTree'
  import { StudioApiError } from '~/composables/useStudioApi'
  import { keepsPath } from '~/stores/unsaved'
  import { langText } from '~/utils/aas'

  const { t } = useI18n()
  const notifications = useNotificationsStore()
  const route = useRoute()
  const router = useRouter()
  const api = useStudioApi()
  const invalidate = useInvalidate()
  const queryCache = useQueryCache()
  const ui = useUiStore()
  const preferences = usePreferences()
  const session = useSessionStore()
  const panel = usePanel()
  const label = useLocalizedLabel()

  const targetId = computed(() => String(route.params.targetId))
  const shellKey = computed(() => String(route.params.shellKey))
  const target = useTarget(targetId)
  const ready = () => target.data.value !== undefined && !target.needsAuthorization.value

  const shell = useQuery({
    key: () => ['targets', targetId.value, 'shells', shellKey.value],
    query: ({ signal }) => api<ShellDetail>(`/targets/${targetId.value}/shells/${shellKey.value}`, { signal }),
    enabled: ready,
  })

  const refs = useQuery({
    key: () => ['targets', targetId.value, 'shells', shellKey.value, 'submodel-refs'],
    query: ({ signal }) => api<{ items: SubmodelRef[] }>(`/targets/${targetId.value}/shells/${shellKey.value}/submodel-refs`, { signal }),
    enabled: ready,
  })

  const capabilities = computed<TargetCapabilities>(() => target.data.value?.capabilities ?? noCapabilities)
  const rights = useQuery({
    key: () => ['targets', targetId.value, 'shells', shellKey.value, 'rights'],
    query: ({ signal }) => api<EffectiveRights>(`/targets/${targetId.value}/shells/${shellKey.value}/rights`, { signal }),
    enabled: () => ready() && Boolean(target.data.value?.capabilities.sharing),
  })
  const can = (action: keyof EffectiveRights) => !capabilities.value.sharing || (rights.data.value?.[action] ?? false)

  const shellJson = computed(() => (shell.data.value?.shell ?? {}) as Record<string, any>)
  const shellId = computed(() => String(shellJson.value.id ?? ''))
  const jsonFileName = computed(() => `${String(shellJson.value.idShort ?? 'shell').replaceAll(/[^\w-]/g, '_')}.json`)
  const shellLabel = computed(() => langText(shellJson.value.displayName ?? [], preferences.preferences.value.valueLanguage) ?? shellJson.value.idShort ?? shellId.value)
  // The window's and the browser tab's name, also while the header is collapsed.
  const branding = useBranding()
  useHead(() => ({ title: `${shellLabel.value} · ${branding.name.value}` }))
  const assetKind = computed(() => (shellJson.value.assetInformation?.assetKind as string | undefined) ?? null)
  const assetType = computed(() => (shellJson.value.assetInformation?.assetType as string | undefined) ?? null)
  // The idShort only when the title is a display name, so nothing repeats.
  /** The muted line under the title: idShort, kind, submodels. The target is in the app bar. */
  const headerMeta = computed(() => [
    ...(shellJson.value.idShort && shellJson.value.idShort !== shellLabel.value ? [{ text: String(shellJson.value.idShort), icon: '$aasSmall', class: undefined }] : []),
    ...(assetKind.value ? [{ text: t(`editor.assetKinds.${assetKind.value}`), icon: 'mdi-shape-outline', class: assetKind.value === 'Type' ? 'text-warning' : undefined }] : []),
    { text: t('shell.submodelCount', submodelRefs.value.length), icon: '$smSmall', class: undefined },
  ])
  const thumbnailUrl = computed(() => {
    const path = shellJson.value.assetInformation?.defaultThumbnail?.path
    return typeof path === 'string' && /^https?:\/\//i.test(path) ? path : null
  })
  const hasThumbnail = computed(() => typeof shellJson.value.assetInformation?.defaultThumbnail?.path === 'string')
  const submodelRefs = computed(() => refs.data.value?.items ?? [])

  const identifiers = computed(() => [
    { label: t('shell.identifier'), value: shellId.value, icon: 'mdi-identifier' },
    ...(shellJson.value.assetInformation?.globalAssetId
      ? [{ label: t('shell.globalAssetId'), value: String(shellJson.value.assetInformation.globalAssetId), icon: 'mdi-barcode' }]
      : []),
    ...(assetType.value ? [{ label: t('shell.assetType'), value: assetType.value, icon: 'mdi-tag-outline' }] : []),
  ])

  // The submodels' tree, the selection and structure editing, shared with the submodel view.
  const editingShell = ref(false)
  const tree = useElementTree({
    targetId: () => targetId.value,
    target: () => target.data.value,
    refs: () => submodelRefs.value,
    can,
    onResourcesChanged: () => afterShellChange(),
    beforeSelect: () => (editingShell.value = false),
  })
  provideElementTree(tree)
  const {
    canWrite,
    canInvoke,
    asOfIso,
    refreshSeconds,
    liveSignals,
    unitOf,
    selectedItem,
    selectedSubmodelLabel,
    selectedRef,
    selectedHistory,
    detailsMode,
    detailsView,
    creating,
    actionError,
  } = tree

  // In view mode nothing can be changed (plan D8); with sharing, the user's rights decide (D15).
  // Structure actions need the target to accept structural writes (MVP-5 plan, P1).
  const canEditShell = tree.canCreate

  const tab = computed({
    get: () => {
      const value = typeof route.query.tab === 'string' ? route.query.tab : 'submodels'
      return value === 'changes' && !capabilities.value.changeFeed ? 'submodels' : value
    },
    set: (value: string) => {
      router.replace({ query: { ...route.query, tab: value === 'submodels' ? undefined : value, path: appPaths.value[value] || undefined } })
    },
  })
  tree.followTabs(() => tab.value, 'submodels')
  const mainViews = computed(() => [
    { value: 'submodels', title: t('shell.tabs.submodels'), icon: '$smSmall' },
    { value: 'overview', title: t('shell.tabs.overview'), icon: 'mdi-view-dashboard-variant-outline' },
  ])
  const moreViews = computed(() => [
    ...(capabilities.value.changeFeed ? [{ value: 'changes', title: t('shell.tabs.changes'), icon: 'mdi-timeline-clock-outline' }] : []),
    { value: 'json', title: t('shell.tabs.json'), icon: 'mdi-code-json' },
  ])

  // Apps that work across a shell's submodels are its tabs (ADR 0060): where
  // the shell has a submodel they name, or where the user added them.
  const contributions = useAppContributions()
  const appKey = (module: ModuleContributionInfo) => `app:${module.installationId}:${module.route}`
  const shellModules = computed(() => (contributions.data.value?.modules ?? [])
    .filter(module => module.context === 'shell')
    .map(module => ({ key: appKey(module), module })))
  const semanticIds = computed(() => new Set(submodelRefs.value.map(ref => ref.semanticId)))
  /** Tabs the user added on this shell, for apps whose data it has not yet. */
  const addedApps = ref<string[]>([])
  /** App tabs opened so far on this shell: they stay tabs, and their frames with what they have not saved. */
  const visitedApps = ref<string[]>([])
  const appTabs = computed(() => shellModules.value.filter(app => app.module.submodels === null
    || app.module.submodels.some(id => semanticIds.value.has(id))
    || addedApps.value.includes(app.key)
    || visitedApps.value.includes(app.key)
    || tab.value === app.key))
  const addableApps = computed(() => shellModules.value.filter(app => !appTabs.value.includes(app)))
  const addTabShown = computed(() => addableApps.value.length > 0 || session.isAdmin)
  const addMenu = ref(false)
  // Opened while the header still moves, it would stay where the button was.
  const addTabMenu = useTemplateRef<{ activatorEl?: HTMLElement, updateLocation?: () => void }>('addTabMenu')
  useMenuFollow(() => addTabMenu.value, addMenu)
  const { xs: phone } = useDisplay()
  const appViews = computed(() => appTabs.value.map(app => ({
    value: app.key,
    title: label(app.module.title),
    icon: app.module.icon ?? 'mdi-puzzle-outline',
    dataTest: `shell-tab-${app.module.route}`,
    unsaved: Boolean(appUnsaved.value[app.key]?.changes.length),
  })))
  /** Each app tab's sub-path; the open one's is `path` in the URL, so back and forward reach it. */
  const appPaths = ref<Record<string, string>>({})
  const appUnsaved = ref<Record<string, { changes: UnsavedChange[], canSave: boolean }>>({})
  const appFrames = new Map<string, { act: (action: UnsavedAction) => Promise<boolean> }>()
  const activeUnsaved = computed(() => {
    const unsaved = appUnsaved.value[tab.value]
    return unsaved && unsaved.changes.length > 0 ? unsaved : null
  })
  /** Save or Discard while the app does it: that button spins, the other waits. */
  const pendingAction = ref<UnsavedAction | null>(null)
  const discardOpen = ref(false)
  const activeAppTitle = computed(() => {
    const app = appTabs.value.find(app => app.key === tab.value)
    return app ? label(app.module.title) : ''
  })
  /** An app's tab is open: Studio's own tabs and their content step aside. */
  const appTabShown = computed(() => headerShown.value && tab.value.startsWith('app:'))
  /** The open app tab's app, if it is installed. */
  const openApp = computed(() => appTabs.value.find(app => app.key === tab.value))
  /** The open app fills the window below the header (`layout: fullPage`). */
  const appFills = computed(() => appTabShown.value && openApp.value?.module.layout === 'fullPage')
  const jsonShown = computed(() => headerShown.value && tab.value === 'json')
  const fills = computed(() => appFills.value || jsonShown.value)
  // Slim once the content scrolls, and where a view fills the height.
  const { collapsed, onScroll, toggle: toggleHeader } = useHeaderCollapse(() => tab.value, () => fills.value)

  /** What each app tab's frame gets and reports, the same in either layout. */
  function appFrameBindings (key: string, module: ModuleContributionInfo) {
    return {
      contribution: module,
      shellId: shellId.value,
      subPath: appPaths.value[key] ?? '',
      target: target.data.value ?? null,
      unsavedControl: true,
      // Not in a view of the past, as the Overview's widgets (ShellOverview).
      editable: !asOfIso.value,
      // Auto-refresh reaches the open tab only; the others' frames stay hidden.
      live: !asOfIso.value && tab.value === key,
      // The page keeps the frames of opened tabs while the shell stays.
      keeps: keepsPath,
      onNavigate: (subPath: string, history: 'push' | 'replace') => navigateApp(key, subPath, history),
      onUnsaved: (changes: UnsavedChange[], canSave: boolean) => (appUnsaved.value = { ...appUnsaved.value, [key]: { changes, canSave } }),
    }
  }

  watch(() => [tab.value, route.query.path] as const, ([value, path]) => {
    if (!value.startsWith('app:')) {
      return
    }
    appPaths.value = { ...appPaths.value, [value]: typeof path === 'string' ? path : '' }
    if (!visitedApps.value.includes(value)) {
      visitedApps.value = [...visitedApps.value, value]
    }
  }, { immediate: true })

  // Another shell starts with its own tabs.
  watch(shellKey, () => {
    addedApps.value = []
    appUnsaved.value = {}
    appPaths.value = tab.value.startsWith('app:') ? { [tab.value]: typeof route.query.path === 'string' ? route.query.path : '' } : {}
    visitedApps.value = tab.value.startsWith('app:') ? [tab.value] : []
  })

  function addTab (key: string) {
    addedApps.value = [...addedApps.value, key]
    tab.value = key
  }

  function setAppFrame (key: string, frame: unknown) {
    if (frame) {
      appFrames.set(key, frame as { act: (action: UnsavedAction) => Promise<boolean> })
    } else {
      appFrames.delete(key)
    }
  }

  function navigateApp (key: string, subPath: string, history: 'push' | 'replace') {
    appPaths.value = { ...appPaths.value, [key]: subPath }
    if (tab.value === key) {
      const location = { query: { ...route.query, path: subPath || undefined } }
      void (history === 'push' ? router.push(location) : router.replace(location))
    }
  }

  /** Studio's Save and Discard for the open app: the app does it and reports what is left. */
  async function actOnApp (action: UnsavedAction) {
    const app = activeAppTitle.value
    pendingAction.value = action
    try {
      const done = await appFrames.get(tab.value)?.act(action).catch(() => false)
      if (done === false) {
        notifications.notify({ text: t(action === 'save' ? 'unsaved.saveFailed' : 'unsaved.discardFailed', { app }), color: 'error' })
      }
    } finally {
      pendingAction.value = null
    }
  }

  function discard () {
    discardOpen.value = false
    void actOnApp('discard')
  }

  watch([targetId, shellKey], () => tree.resetView())
  // Remembered once the shell is loaded, with the title the user saw.
  watch(() => shell.data.value?.key, key => {
    if (key) {
      void preferences.rememberShell(targetId.value, key, shellLabel.value)
    }
  }, { immediate: true })
  // A submodel opened in the shell, once its title is known.
  watch(() => [route.query.submodel, tree.selectedSubmodelLabel.value] as const, ([submodel, label]) => {
    if (typeof submodel === 'string' && label) {
      void preferences.rememberSubmodel(targetId.value, submodel, label, shellKey.value)
    }
  }, { immediate: true })

  const addSubmodelOpen = ref(false)
  const removeSubmodelTarget = ref<ShellTreeItem | null>(null)
  const alsoDelete = ref(false)
  // A choice for one submodel never carries over to the next.
  watch(removeSubmodelTarget, target => {
    if (!target) {
      alsoDelete.value = false
    }
  })
  const removingSubmodel = ref(false)

  // The shell's form is in the details drawer of the Submodels tab.
  function editShell () {
    tab.value = 'submodels'
    creating.value = null
    editingShell.value = true
    ui.detailsDrawer = true
  }
  // Edit in the shell list's row menu opens the page first (ADR 0059).
  watch([() => ui.pageRequest, () => shell.data.value?.key], ([request, key]) => {
    if (request?.action === 'edit' && request.targetId === targetId.value && request.key === key) {
      ui.pageRequest = null
      editShell()
    }
  }, { immediate: true })

  /** Something about the shell changed: its header, references and tree are read again. */
  async function afterShellChange () {
    await queryCache.invalidateQueries({ key: ['targets', targetId.value] })
    await tree.trees.reload()
  }

  async function onShellChanged () {
    await queryCache.invalidateQueries({ key: ['targets', targetId.value] })
  }

  async function onRestored () {
    await afterShellChange()
  }
  // Undo and redo are the package bar's (package editing plan, H5).
  onWorkspaceRestored(() => targetId.value, onRestored)

  async function removeSubmodel () {
    const item = removeSubmodelTarget.value
    if (!item) {
      return
    }
    removingSubmodel.value = true
    await tree.guard(async () => {
      await api(`/targets/${targetId.value}/shells/${shellKey.value}/submodel-refs/${item.submodelKey}`, {
        method: 'DELETE',
        query: { deleteSubmodel: String(alsoDelete.value && tree.canIn(item.submodelKey, 'delete')) },
      })
      if (selectedItem.value?.submodelKey === item.submodelKey) {
        tree.select(null)
      }
      await afterShellChange()
    })
    removingSubmodel.value = false
    removeSubmodelTarget.value = null
    alsoDelete.value = false
  }

  const globalAssetId = computed(() => typeof shellJson.value.assetInformation?.globalAssetId === 'string' ? shellJson.value.assetInformation.globalAssetId as string : null)

  // Copy and paste (package editing plan, K1, K2, K10): the shell, and a
  // copied submodel into it.
  const copies = useCopyActions()
  const copyShell = () => copies.copyShell(targetId.value, shellKey.value, shellLabel.value)
  const pastedSubmodel = computed(() => canEditShell.value ? copies.pasteable('submodel') : null)
  const pasteSubmodel = () => copies.paste(targetId.value, shellKey.value)
  const textOpen = ref(false)
  // ⌘C copies the shell; ⌘V pastes a copied submodel into it, or a copied shell into the target.
  tree.bindClipboardKeys({
    copy: () => ({ title: t('palette.structure.copy', { name: shellLabel.value }), run: copyShell }),
    paste: () => {
      if (pastedSubmodel.value) {
        return { title: t('copies.pasteInto', { name: pastedSubmodel.value.label }), run: pasteSubmodel }
      }
      const shell = canEditShell.value ? copies.pasteable('shell') : null
      return shell ? { title: t('copies.pasteInto', { name: shell.label }), run: () => copies.paste(targetId.value) } : null
    },
  })

  const authRequired = computed(() => [shell.error.value, refs.error.value]
    .some(error => error instanceof StudioApiError && error.code === 'target_auth_required'))
  /** The header band shows once the shell is there, as the page below does. */
  const headerShown = computed(() => !target.error.value && !(target.data.value && (target.needsAuthorization.value || authRequired.value))
    && !shell.error.value && Boolean(shell.data.value) && Boolean(target.data.value))

  async function onAuthorized () {
    await invalidate(['targets', targetId.value])
  }
</script>
