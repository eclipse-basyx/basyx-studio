<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="d-flex flex-column h-100">
    <!-- The submodel list is the layout's (default.vue); the details drawer
         registers from here. The header stays at the top and the content
         below it scrolls, as on the shell page. -->

    <!-- The submodel's header and its tabs, as on the shell page (ADR 0060). -->
    <v-sheet-page-header v-if="headerShown">
      <!-- Submodel header: title, meta line and actions, with the shells
           that reference it and the identifiers in menus (package editing
           plan, H1). -->
      <SubmodelActions
        v-slot="{ actions, open }"
        :convert="convertSubmodel"
        :edit="editSubmodel"
        :kind="isTemplate ? 'Template' : 'Instance'"
        :label="submodelLabel"
        :past="Boolean(asOfIso)"
        :submodel-id="submodelId"
        :submodel-key="submodelKey ?? ''"
        :target-id="targetId"
        @deleted="onDeleted"
      >
        <ResourceHeader
          :actions="tab === 'elements' ? actions : actions.filter(action => action.id !== 'edit')"
          :collapsed="collapsed"
          :identifiers="identifiers"
          :meta="headerMeta"
          :title="submodelLabel"
          @toggle="toggleHeader"
        >
          <template #avatar="{ size, iconSize }">
            <v-avatar :color="isTemplate ? 'warning' : 'primary'" :size="size" variant="tonal">
              <v-icon :icon="modelTypeIcon('Submodel')" :size="iconSize" />
            </v-avatar>
          </template>

          <!-- The shells that reference the submodel, each a link to it on
               the shell page, and adding it to another one. -->
          <template #actions-prepend="{ compact }">
            <v-menu>
              <template #activator="{ props: menuProps }">
                <v-btn-secondary
                  v-tooltip="{ text: ownersLabel, disabled: !compact }"
                  :append-icon="compact ? undefined : 'mdi-chevron-down'"
                  :aria-label="ownersLabel"
                  data-test="submodel-owners"
                  :icon="compact ? ownersIcon : undefined"
                  :loading="owners.isLoading.value"
                  :prepend-icon="compact ? undefined : ownersIcon"
                  :size="compact ? 'small' : undefined"
                  :text="ownersLabel"
                  v-bind="menuProps"
                />
              </template>

              <v-list>
                <v-list-subheader :title="t('submodels.referencedBy')" />

                <v-list-item v-if="owners.error.value" disabled prepend-icon="mdi-alert-outline" :title="t('submodels.ownersFailed')" />

                <v-list-item
                  v-for="shell in owningShells"
                  :key="shell.key"
                  prepend-icon="$aasSmall"
                  :subtitle="shell.id"
                  :title="langText(shell.displayName) ?? shell.idShort ?? shell.id"
                  :to="{ path: `/targets/${targetId}/shells/${shell.key}`, query: { submodel: submodelKey, element: route.query.element } }"
                />

                <!-- How the shells were found, where Studio read them one by one. -->
                <v-list-item
                  v-if="owners.data.value?.method === 'scan' && !target.data.value?.workspace"
                  disabled
                  prepend-icon="mdi-information-outline"
                  :title="owners.data.value.complete ? t('submodels.scannedAll', { count: owners.data.value.scanned ?? 0 }) : t('submodels.scannedFirst', { count: owners.data.value.scanned ?? 0 })"
                />

                <template v-if="canCreate">
                  <v-divider />

                  <v-list-item prepend-icon="mdi-plus" :title="t('submodels.addToShell')" @click="open('add-to-shell')" />
                </template>
              </v-list>
            </v-menu>
          </template>

          <!-- The tabs sit on the header's lower edge, as on the shell page; the
               active tab's own actions sit at the end of the row (#shell-tab-actions). -->
          <template #tabs>
            <div class="d-flex align-center">
              <PageViewTabs v-model="tab" class="flex-1-1-0 overflow-hidden" :more="moreViews" :views="mainViews" />

              <div id="shell-tab-actions" class="d-flex align-center flex-shrink-0 ga-1" />
            </div>
          </template>
        </ResourceHeader>
      </SubmodelActions>
    </v-sheet-page-header>

    <div class="flex-grow-1" :class="jsonShown ? 'd-flex flex-column overflow-hidden' : 'overflow-y-auto'" @scroll="onScroll">
      <ProblemAlert v-if="actionError" class="ma-4 mb-0" :error="actionError" />

      <!-- The tree and the changes centred, at most 1440 px wide, so names
           and values stay close; the Overview, a dashboard, and the JSON
           use the whole width, as the header does. -->
      <v-container v-show="!jsonShown" :max-width="tab === 'overview' ? 'none' : 1440">
        <ProblemAlert v-if="target.error.value" :error="target.error.value" retry @retry="target.refetch()" />

        <TargetAuthorization
          v-else-if="target.data.value && (target.needsAuthorization.value || authRequired)"
          :target="target.data.value"
          @authorized="invalidate(['targets', targetId])"
        />

        <v-skeleton-loader v-else-if="!target.data.value" type="card, article" />

        <!-- Reached by a link: this target serves submodels only through their shells. -->
        <v-empty-state
          v-else-if="!capabilities.submodelListSource"
          icon="$sm"
          :text="t('submodels.unsupportedText')"
          :title="t('submodels.unsupported')"
        >
          <template #actions>
            <v-btn-primary :text="t('nav.shells')" :to="`/targets/${targetId}/shells`" />
          </template>
        </v-empty-state>

        <!-- Nothing selected yet: the list beside it, or on phones behind a button. -->
        <v-container v-else-if="!submodelKey" class="fill-height" max-width="720">
          <v-empty-state :headline="t('submodels.headline')" :text="t('submodels.text')" :title="t('submodels.title')">
            <template #media>
              <v-avatar class="mb-4" color="primary" size="96" variant="tonal">
                <v-icon icon="$sm" size="48" />
              </v-avatar>
            </template>

            <template #actions>
              <v-btn-primary
                v-if="!mdAndUp"
                prepend-icon="mdi-format-list-bulleted"
                :text="t('submodels.browse')"
                @click="ui.listDrawer = true"
              />

              <v-btn prepend-icon="mdi-magnify" :text="t('viewer.search')" variant="tonal" @click="ui.commandOpen = true" />
            </template>
          </v-empty-state>
        </v-container>

        <ProblemAlert v-else-if="metadata.error.value" :error="metadata.error.value" retry @retry="metadata.refetch()" />

        <v-skeleton-loader v-else-if="!metadata.data.value" type="card, article" />

        <template v-else>

          <v-tabs-window v-model="tab">
            <!-- Eager: the card's dialogs serve the palette's structure actions on every tab. -->
            <v-tabs-window-item eager value="elements">
              <ElementTreeCard />
            </v-tabs-window-item>

            <v-tabs-window-item value="overview">
              <ShellOverview
                v-if="tab === 'overview'"
                :at="asOfIso"
                :can-update="key => tree.canIn(key, 'update')"
                :overview-key="submodelOverviewKey(submodelKey)"
                :refresh-seconds="refreshSeconds"
                :refs="refs"
                :shell-id="null"
                :signals="liveSignals"
                :target="target.data.value"
                :unit-of="unitOf"
                @open="tree.openFromOverview"
                @select="tree.select"
              />
            </v-tabs-window-item>

            <v-tabs-window-item value="changes">
              <ShellChanges v-if="tab === 'changes'" :refs="refs" :shell-id="null" :target-id="targetId" />
            </v-tabs-window-item>

          </v-tabs-window>

        </template>
      </v-container>

      <!-- The JSON fills the height below the header; only its code scrolls. -->
      <v-container v-if="jsonShown" class="d-flex flex-column flex-grow-1 overflow-hidden" max-width="none">
        <v-card class="d-flex flex-column flex-grow-1">
          <ProblemAlert
            v-if="full.error.value"
            class="ma-2"
            :error="full.error.value"
            retry
            @retry="full.refetch()"
          />

          <v-skeleton-loader v-else-if="!full.data.value" type="article" />
          <JsonPanel v-else :file-name="`${fileName}.json`" :label="t('submodels.jsonLabel')" :value="full.data.value.submodel" />
        </v-card>
      </v-container>
    </div>

    <ElementDetailsDrawer
      v-if="target.data.value && submodelKey && metadata.data.value"
      v-model:mode="detailsMode"
      v-model:view="detailsView"
      :at="asOfIso"
      :can-invoke="canInvoke"
      :can-write="canWrite"
      :capabilities="capabilities"
      :creating="creating"
      :history="selectedHistory"
      :item="selectedItem"
      :overview-key="submodelOverviewKey(submodelKey)"
      :refreshing="Boolean(refreshSeconds)"
      :shell-id="null"
      :submodel-label="selectedSubmodelLabel"
      :submodel-ref="selectedRef"
      :target="target.data.value"
      @cancel-create="creating = null"
      @changed="onElementChanged"
      @created="tree.onCreated"
      @select="tree.select"
    />
  </div>
</template>

<script lang="ts" setup>
  import type { EffectiveRights, ElementDetail, ShellSummary, SubmodelDetail, SubmodelOwners, SubmodelRef, TargetCapabilities } from '#shared/contract'
  import { useQuery } from '@pinia/colada'
  import { useDisplay } from 'vuetify'
  import { semanticLabel } from '#shared/aas/semantic-label'
  import { noCapabilities } from '#shared/contract'
  import { provideElementTree, useElementTree } from '~/composables/useElementTree'
  import { submodelOverviewKey } from '~/composables/useShellOverview'
  import { StudioApiError } from '~/composables/useStudioApi'
  import { langText, modelTypeIcon } from '~/utils/aas'

  // The submodel view (submodel-centric browsing): a submodel on its own,
  // chosen in the layout's list, with the shell page's tree, tabs, details
  // drawer and edit-mode actions. Selection and tabs use the shell page's
  // query parameters (`submodel`, `element`, `mode`, `tab`).
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const api = useStudioApi()
  const invalidate = useInvalidate()
  const ui = useUiStore()
  const preferences = usePreferences()
  const { mdAndUp } = useDisplay()

  const targetId = computed(() => String(route.params.targetId))
  const submodelKey = computed(() => typeof route.query.submodel === 'string' ? route.query.submodel : null)
  const target = useTarget(targetId)
  const capabilities = computed<TargetCapabilities>(() => target.data.value?.capabilities ?? noCapabilities)
  const ready = () => target.data.value !== undefined && !target.needsAuthorization.value && Boolean(capabilities.value.submodelListSource) && submodelKey.value !== null

  const metadata = useQuery({
    key: () => ['targets', targetId.value, 'submodels', submodelKey.value ?? ''],
    query: ({ signal }) => api<SubmodelDetail>(`/targets/${targetId.value}/submodels/${submodelKey.value}`, { signal }),
    enabled: ready,
  })
  const owners = useQuery({
    key: () => ['targets', targetId.value, 'submodels', submodelKey.value ?? '', 'shells'],
    query: ({ signal }) => api<SubmodelOwners>(`/targets/${targetId.value}/submodels/${submodelKey.value}/shells`, { signal }),
    enabled: ready,
  })
  // The user's rights on the submodel (D15): its actions and sharing, as a shell's.
  const rights = useQuery({
    key: () => ['targets', targetId.value, 'submodels', submodelKey.value ?? '', 'rights'],
    query: ({ signal }) => api<EffectiveRights>(`/targets/${targetId.value}/submodels/${submodelKey.value}/rights`, { signal }),
    enabled: () => ready() && capabilities.value.sharing,
  })
  const can = (action: keyof EffectiveRights) => !capabilities.value.sharing || (rights.data.value?.[action] ?? false)
  const owningShells = computed<ShellSummary[]>(() => owners.data.value?.items[0]?.shells ?? [])
  const orphaned = computed(() => Boolean(owners.data.value) && owningShells.value.length === 0)
  const ownersIcon = computed(() => orphaned.value ? 'mdi-link-variant-off' : '$aasSmall')
  const ownersLabel = computed(() => {
    if (!owners.data.value) {
      return t('submodels.referencedBy')
    }
    if (orphaned.value) {
      return owners.data.value.complete ? t('submodels.orphan') : t('submodels.noOwnerFound')
    }
    return t('submodels.inShells', owningShells.value.length)
  })

  const submodelJson = computed(() => (metadata.data.value?.submodel ?? {}) as Record<string, any>)
  const submodelId = computed(() => String(submodelJson.value.id ?? ''))
  const submodelLabel = computed(() => langText(submodelJson.value.displayName ?? [], preferences.preferences.value.valueLanguage) ?? submodelJson.value.idShort ?? submodelId.value)
  // The window's and the browser tab's name, also while the header is collapsed.
  const branding = useBranding()
  useHead(() => ({ title: submodelKey.value ? `${submodelLabel.value} · ${branding.name.value}` : undefined }))
  const fileName = computed(() => String(submodelJson.value.idShort ?? 'submodel').replaceAll(/[^\w-]/g, '_'))
  // Remembered once the submodel is loaded, with the title the user saw.
  watch(() => metadata.data.value?.key, key => {
    if (key && submodelKey.value) {
      void preferences.rememberSubmodel(targetId.value, submodelKey.value, submodelLabel.value, null)
    }
  }, { immediate: true })
  const isTemplate = computed(() => submodelJson.value.kind === 'Template')
  const semanticId = computed(() => (submodelJson.value.semanticId?.keys?.[0]?.value as string | undefined) ?? null)
  const administration = computed(() => {
    const value = (submodelJson.value.administration ?? {}) as Record<string, unknown>
    const text = (field: string) => typeof value[field] === 'string' && value[field] !== '' ? value[field] as string : null
    return { version: text('version'), revision: text('revision'), templateId: text('templateId') }
  })

  // The tree shows the one submodel, as a shell's tree shows its references.
  const refs = computed<SubmodelRef[]>(() => metadata.data.value && submodelKey.value
    ? [{
      key: submodelKey.value,
      submodelId: submodelId.value,
      idShort: typeof submodelJson.value.idShort === 'string' ? submodelJson.value.idShort : null,
      semanticId: semanticId.value,
      kind: typeof submodelJson.value.kind === 'string' ? submodelJson.value.kind : null,
      administration: administration.value,
      status: 'available',
    }]
    : [])

  /** The muted line under the title: idShort, kind, template. The target is in the app bar. */
  const headerMeta = computed(() => {
    const template = semanticId.value ? semanticLabel(semanticId.value, submodelJson.value.idShort, administration.value) : null
    return [
      ...(submodelJson.value.idShort && submodelJson.value.idShort !== submodelLabel.value ? [{ text: String(submodelJson.value.idShort), icon: '$smSmall', class: undefined }] : []),
      { text: t(`editor.kinds.${isTemplate.value ? 'Template' : 'Instance'}`), icon: 'mdi-shape-outline', class: isTemplate.value ? 'text-warning' : undefined },
      ...(template ? [{ text: template, icon: 'mdi-file-certificate-outline', class: undefined }] : []),
    ]
  })

  const identifiers = computed(() => [
    { label: t('submodels.identifier'), value: submodelId.value, icon: 'mdi-identifier' },
    ...(semanticId.value ? [{ label: t('submodels.semanticId'), value: semanticId.value, icon: 'mdi-tag-outline' }] : []),
    ...(administration.value.templateId ? [{ label: t('submodels.templateId'), value: administration.value.templateId, icon: 'mdi-file-certificate-outline' }] : []),
  ])

  // The tree, the selection and structure editing, shared with the shell
  // page, with the user's rights on the submodel (D15).
  const tree = useElementTree({
    targetId: () => targetId.value,
    target: () => target.data.value,
    refs: () => refs.value,
    can,
    onResourcesChanged: () => afterChange(),
    subject: () => submodelKey.value,
  })
  provideElementTree(tree)
  const {
    canWrite,
    canCreate,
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
    convertTarget,
  } = tree

  const tab = computed({
    get: () => {
      const value = typeof route.query.tab === 'string' ? route.query.tab : 'elements'
      return value === 'changes' && !capabilities.value.changeFeed ? 'elements' : value
    },
    set: (value: string) => {
      router.replace({ query: { ...route.query, tab: value === 'elements' ? undefined : value } })
    },
  })

  // The drawer shows the readable view; Edit opens the form (ADR 0059),
  // which is in the drawer of the Elements tab.
  function editSubmodel () {
    tab.value = 'elements'
    ui.editRequest = submodelKey.value
    tree.select(submodelKey.value)
  }
  /** The submodel's row of the tree, for the conversion dialog. */
  const submodelItem = computed(() => submodelKey.value ? tree.trees.lookup(submodelKey.value) : null)
  const convertSubmodel = () => (convertTarget.value = submodelItem.value)
  // Edit and Convert in the submodel list's row menu open the page first (ADR 0059).
  watch([() => ui.pageRequest, () => metadata.data.value?.key, submodelItem], ([request, key, item]) => {
    if (!request || request.targetId !== targetId.value || request.key !== key) {
      return
    }
    if (request.action === 'edit') {
      ui.pageRequest = null
      editSubmodel()
    } else if (item) {
      ui.pageRequest = null
      convertTarget.value = item
    }
  }, { immediate: true })

  // Copy (package editing plan, K1, K10); the list pastes submodels.
  const copies = useCopyActions()
  const copySubmodel = () => submodelKey.value && copies.copySubmodel(targetId.value, submodelKey.value, submodelLabel.value)
  // ⌘C copies the submodel; ⌘V pastes a copied submodel into the target.
  tree.bindClipboardKeys({
    copy: () => submodelKey.value ? { title: t('palette.structure.copy', { name: submodelLabel.value }), run: copySubmodel } : null,
    paste: () => {
      const submodel = canCreate.value ? copies.pasteable('submodel') : null
      return submodel ? { title: t('copies.pasteInto', { name: submodel.label }), run: () => copies.paste(targetId.value) } : null
    },
  })

  const jsonShown = computed(() => headerShown.value && tab.value === 'json')
  // Slim once the content scrolls, and while the JSON fills the height.
  const { collapsed, onScroll, toggle: toggleHeader } = useHeaderCollapse(() => tab.value, () => jsonShown.value)
  const mainViews = computed(() => [
    { value: 'elements', title: t('submodels.tabs.elements'), icon: 'mdi-file-tree-outline' },
    { value: 'overview', title: t('shell.tabs.overview'), icon: 'mdi-view-dashboard-variant-outline' },
  ])
  const moreViews = computed(() => [
    ...(capabilities.value.changeFeed ? [{ value: 'changes', title: t('shell.tabs.changes'), icon: 'mdi-timeline-clock-outline' }] : []),
    { value: 'json', title: t('shell.tabs.json'), icon: 'mdi-code-json' },
  ])
  tree.followTabs(() => tab.value, 'elements')

  const full = useQuery({
    key: () => ['targets', targetId.value, 'submodels', submodelKey.value ?? '', 'full', asOfIso.value ?? ''],
    query: ({ signal }) => api<SubmodelDetail>(`/targets/${targetId.value}/submodels/${submodelKey.value}`, { query: { content: 'full', at: asOfIso.value ?? undefined }, signal }),
    enabled: () => ready() && tab.value === 'json',
  })

  // Another submodel starts with its tree closed and no details open, unless the link names an element.
  watch([targetId, submodelKey], () => {
    tree.resetView()
    if (typeof route.query.element !== 'string') {
      ui.detailsDrawer = false
    }
  })

  /** The submodel or its references changed: the header, the list and the tree are read again. */
  async function afterChange () {
    await invalidate(['targets', targetId.value])
    await tree.trees.reload()
  }
  // Undo and redo are the package bar's (package editing plan, H5).
  onWorkspaceRestored(() => targetId.value, afterChange)

  async function onElementChanged (detail: ElementDetail) {
    await tree.onElementChanged(detail)
    // Names in the header and the list follow the submodel's metadata.
    if (selectedItem.value?.elementKey === null) {
      await invalidate(['targets', targetId.value, 'submodels'])
    }
  }

  /** The submodel was deleted: the view shows the list again. */
  async function onDeleted () {
    ui.detailsDrawer = false
    await router.replace({ query: { ...route.query, submodel: undefined, element: undefined, mode: undefined, view: undefined, tab: undefined } })
  }

  const authRequired = computed(() => [metadata.error.value, owners.error.value]
    .some(error => error instanceof StudioApiError && error.code === 'target_auth_required'))

  /** The header shows once the submodel is there, as the page below does. */
  const headerShown = computed(() => !target.error.value && Boolean(target.data.value)
    && !target.needsAuthorization.value && !authRequired.value && Boolean(capabilities.value.submodelListSource)
    && Boolean(submodelKey.value) && !metadata.error.value && Boolean(metadata.data.value))
</script>
