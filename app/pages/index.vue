<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-container class="d-flex flex-column ga-10 text-body-page">
    <v-empty-state
      v-if="session.needsLogin"
      :text="branding.signInMessage.value ?? t('home.signInText')"
      :title="t('home.signInTitle', { name: branding.name.value })"
    >
      <template #media>
        <v-img :alt="branding.name.value" height="96" :src="branding.logo.value" width="96" />
      </template>

      <template #actions>
        <div class="d-flex flex-column align-center ga-4">
          <v-btn-primary :loading="signingIn" prepend-icon="mdi-login" :text="t('app.signIn')" @click="signIn" />

          <!-- The legal pages and About, readable without signing in (ADR 0055). -->
          <div class="d-flex flex-wrap justify-center">
            <LegalLinks about />
          </div>

          <PoweredByBasyx />
        </div>
      </template>
    </v-empty-state>

    <template v-else>
      <ProblemAlert v-if="authError" :error="authErrorProblem" />
      <ProblemAlert v-if="openError" :error="openError" />
      <ProblemAlert v-if="health.error.value" :error="health.error.value" retry @retry="health.refetch()" />
      <ProblemAlert v-if="session.isAdmin && infrastructures.error.value" :error="infrastructures.error.value" retry @retry="infrastructures.refetch()" />
      <ProblemAlert v-if="checkError" :error="checkError" retry @retry="checkAll()" />

      <template v-if="!drawerOpen">
        <ProblemAlert
          v-for="[id, error] in actionErrors"
          :key="id"
          closable
          :error="error"
          @click:close="actionErrors.delete(id)"
        >
          {{ targetById.get(id)?.name }}
        </ProblemAlert>
      </template>

      <ProblemAlert
        v-if="targets.error.value"
        :error="targets.error.value"
        retry
        @retry="targets.refetch()"
      />

      <v-skeleton-loader v-if="targets.isPending.value" type="heading, card@2" />

      <!-- Nothing connected yet: the ways to get to shells. -->
      <TargetsFirstRun
        v-else-if="targets.data.value && items.length === 0"
        ref="firstRun"
        :can-add="session.canEditInfrastructures"
        :can-open="bridge !== null"
        :opening="opening"
        @add="startSetup('add')"
        @create="newPackage"
        @import="startSetup('import')"
        @open="openPackage"
      />

      <template v-else-if="targets.data.value">
        <!-- What is connected, at a glance, and how to add more. -->
        <v-sheet-hero aria-labelledby="hero-title" tag="section">
          <div class="d-flex flex-column ga-1-5 flex-1-1">
            <h1 id="hero-title" class="text-headline-small font-weight-medium my-0">{{ t('targets.title') }}</h1>

            <div class="d-flex flex-wrap align-center gc-4 gr-1 text-body-compact text-ink-muted">
              <span v-for="entry in statusLine" :key="entry.state" class="d-inline-flex align-center ga-1-5">
                <v-sheet-dot :color="healthDots[entry.state].color" :rounded="healthDots[entry.state].rounded" />
                {{ t(`targets.status.${entry.state}`, { n: entry.count }, entry.count) }}
              </span>

              <span v-if="lastChecked" class="text-medium-emphasis">{{ t('targets.checked', { time: timeAgo(lastChecked) }) }}</span>

              <v-btn
                v-if="live.length > 0"
                class="ms-n2 px-2 text-body-compact font-weight-medium"
                color="primary-strong"
                :loading="checkingAll"
                prepend-icon="mdi-refresh"
                size="small"
                :text="t('targets.status.checkAll')"
                @click="checkAll"
              />
            </div>
          </div>

          <div class="d-flex flex-wrap ga-2">
            <v-btn-primary
              v-if="bridge"
              :loading="opening"
              prepend-icon="mdi-folder-open-outline"
              :text="t('targets.openPackage')"
              @click="openPackage"
            />

            <v-btn-outline
              v-if="bridge"
              :loading="opening"
              prepend-icon="mdi-file-plus-outline"
              :text="t('workspace.new')"
              @click="newPackage"
            />

            <v-btn-group v-if="session.isAdmin">
              <v-btn
                v-if="session.canEditInfrastructures"
                ref="addButton"
                prepend-icon="mdi-plus"
                :text="t('home.addInfrastructure')"
                @click="startSetup('add', addButton?.$el)"
              />

              <v-menu ref="moreMenu">
                <template #activator="{ props: menu }">
                  <v-btn-group-icon
                    v-if="session.canEditInfrastructures"
                    v-tooltip="t('targets.addMore')"
                    v-bind="menu"
                    :aria-label="t('targets.addMore')"
                    icon="mdi-chevron-down"
                  />

                  <v-btn v-else v-bind="menu" prepend-icon="mdi-file-export-outline" :text="t('admin.exportAll')" />
                </template>

                <v-list>
                  <v-list-item
                    v-if="session.canEditInfrastructures"
                    prepend-icon="mdi-file-import-outline"
                    :subtitle="t('targets.importHint')"
                    :title="t('admin.import')"
                    @click="startSetup('import', moreMenu?.activatorEl)"
                  />

                  <v-list-item
                    :disabled="live.length === 0"
                    download
                    :href="studioUrl.api('/infrastructures/export?download')"
                    prepend-icon="mdi-file-export-outline"
                    :subtitle="t('targets.exportHint')"
                    :title="t('admin.exportAll')"
                  />
                </v-list>
              </v-menu>
            </v-btn-group>
          </div>
        </v-sheet-hero>

        <!-- Continue with the shells and submodels opened last. -->
        <section v-if="recentItems.length > 0" aria-labelledby="recent-title" class="d-flex flex-column ga-3-5">
          <div class="d-flex flex-wrap align-baseline justify-space-between ga-4">
            <h2 id="recent-title" class="text-title-section my-0">{{ t('targets.recent.title') }}</h2>

            <v-btn
              v-if="recentItems.length > 3"
              class="px-2 text-body-compact font-weight-medium"
              color="primary"
              size="small"
              :text="showAllRecent ? t('targets.recent.showFewer') : t('targets.recent.showAll')"
              @click="showAllRecent = !showAllRecent"
            />
          </div>

          <v-row :gap="12">
            <v-col
              v-for="item in recentItems.slice(0, showAllRecent ? undefined : 3)"
              :key="`${item.target.id}:${item.kind}:${item.key}`"
              cols="12"
              lg="4"
              sm="6"
            >
              <v-card-tile class="d-flex align-center ga-3 px-4 py-3-5" :to="item.to">
                <v-sheet
                  class="d-flex align-center justify-center flex-0-0"
                  :class="item.target.workspace ? 'text-secondary' : 'text-primary'"
                  :color="item.target.workspace ? 'secondary-tint' : 'accent-tint'"
                  height="40"
                  rounded="box"
                  width="40"
                >
                  <v-icon :icon="item.kind === 'shell' ? 'mdi-package-variant' : 'mdi-file-document-outline'" size="20" />
                </v-sheet>

                <div class="d-flex flex-column flex-grow-1 overflow-hidden">
                  <span class="font-weight-medium text-truncate">{{ item.title ?? item.key }}</span>
                  <span class="text-body-compact text-medium-emphasis text-truncate">{{ item.subtitle }}</span>
                </div>

                <v-icon class="text-medium-emphasis" icon="mdi-chevron-right" size="16" />
              </v-card-tile>
            </v-col>
          </v-row>
        </section>

        <!-- Infrastructures: browse and, for administrators, manage. -->
        <section v-if="live.length > 0" aria-labelledby="infrastructures-title" class="d-flex flex-column ga-4">
          <div class="d-flex flex-wrap align-center justify-space-between gc-4 gr-3">
            <div class="d-flex align-baseline ga-2-5">
              <h2 id="infrastructures-title" class="text-title-section my-0">{{ t('targets.infrastructures.title') }}</h2>
              <span class="text-body-compact text-medium-emphasis">{{ live.length }}</span>
            </div>

            <div class="d-flex flex-wrap align-center ga-2">
              <v-text-field
                ref="targetSearch"
                v-model="search"
                :aria-label="searchLabel"
                clearable
                density="compact"
                :placeholder="searchLabel"
                prepend-inner-icon="mdi-magnify"
                width="300"
              />

              <v-btn-toggle v-model="view" :aria-label="t('home.view.label')" mandatory>
                <v-btn-toggle-icon v-tooltip="t('home.view.grid')" :aria-label="t('home.view.grid')" icon="mdi-view-grid-outline" value="grid" />
                <v-btn-toggle-icon v-tooltip="t('home.view.list')" :aria-label="t('home.view.list')" icon="mdi-view-list-outline" value="list" />
              </v-btn-toggle>
            </div>
          </div>

          <div class="d-flex flex-wrap align-center ga-2">
            <v-chip-group
              v-model="stateFilter"
              :aria-label="t('targets.infrastructures.filters')"
              class="ga-2 py-0"
              column
              mandatory
            >
              <v-chip-filter
                v-for="filter in stateFilters"
                :key="filter.value"
                :class="filter.value === stateFilter ? 'bg-accent-selected border-primary text-primary-strong font-weight-medium' : 'border-outline text-ink-muted'"
                :value="filter.value"
              >
                <v-sheet-dot v-if="filter.dot" class="me-1-5" :color="healthDots[filter.dot].color" :rounded="healthDots[filter.dot].rounded" />
                {{ t(`targets.infrastructures.${filter.value}`, { n: filter.count }) }}
              </v-chip-filter>
            </v-chip-group>

            <v-divider
              class="d-none d-md-flex align-self-center mx-1"
              color="line"
              length="20"
              opacity="1"
              vertical
            />

            <v-menu :close-on-content-click="false">
              <template #activator="{ props: menu }">
                <v-chip-filter
                  v-bind="menu"
                  append-icon="mdi-chevron-down"
                  class="pe-2"
                  :class="accessFilter.length > 0 ? 'bg-accent-selected border-primary text-primary-strong font-weight-medium' : 'border-outline text-ink-muted'"
                >
                  {{ accessFilter.length > 0 ? `${t('targets.infrastructures.access')} · ${accessFilter.length}` : t('targets.infrastructures.access') }}
                </v-chip-filter>
              </template>

              <v-list>
                <v-list-item
                  v-for="mode in accessModes"
                  :key="mode"
                  :active="accessFilter.includes(mode)"
                  :prepend-icon="accessIcons[mode]"
                  :title="t(`security.${mode}`)"
                  @click="accessFilter = toggled(accessFilter, mode)"
                />
              </v-list>
            </v-menu>

            <v-menu :close-on-content-click="false">
              <template #activator="{ props: menu }">
                <v-chip-filter
                  v-bind="menu"
                  append-icon="mdi-chevron-down"
                  class="pe-2"
                  :class="templateFilter.length > 0 ? 'bg-accent-selected border-primary text-primary-strong font-weight-medium' : 'border-outline text-ink-muted'"
                >
                  {{ templateFilter.length > 0 ? `${t('targets.infrastructures.deployment')} · ${templateFilter.length}` : t('targets.infrastructures.deployment') }}
                </v-chip-filter>
              </template>

              <v-list>
                <v-list-item
                  v-for="template in templates"
                  :key="template"
                  :active="templateFilter.includes(template)"
                  :prepend-icon="templateIcons[template]"
                  :subtitle="t(`admin.templates.${template}.short`)"
                  :title="t(`admin.templates.${template}.title`)"
                  @click="templateFilter = toggled(templateFilter, template)"
                />
              </v-list>
            </v-menu>
          </div>

          <template v-if="filtered.length > 0">
            <v-row v-if="view === 'grid'" :gap="16">
              <v-col v-for="{ target, health: targetHealth, summary } in filtered" :key="target.id" cols="12" lg="6">
                <InfrastructureCard
                  :checking="checking.has(target.id)"
                  :editable="session.canEditInfrastructures"
                  :health="targetHealth"
                  :infrastructure="infrastructureById.get(target.id)"
                  :summary="summary"
                  :target="target"
                  @check="check(target)"
                  @copy-yaml="copyYaml(target)"
                  @edit="edit(target, $event)"
                  @manage="manage(target, $event)"
                  @remove="askRemove(target, $event)"
                />
              </v-col>
            </v-row>

            <!-- Many infrastructures at a glance: one row each, the action on hover. -->
            <v-card-infrastructure v-else>
              <v-list-records>
                <template v-for="({ target, summary }, index) in filtered" :key="target.id">
                  <v-divider v-if="index > 0" />

                  <RecordListItem
                    :icon="avatarOf(summary.state, target.securityMode).icon"
                    :keep-actions="activeMenu === target.id || dialogTrigger?.id === target.id || (drawerOpen && managedId === target.id)"
                    :subtitle="rowSubtitle(target)"
                    :title="target.name"
                    :to="`/targets/${target.id}`"
                  >
                    <template #meta>
                      <span class="d-inline-flex align-center ga-2 text-body-compact">
                        <v-sheet-dot :color="healthDots[summary.state].color" :rounded="healthDots[summary.state].rounded" />
                        <span class="font-weight-medium" :class="healthDots[summary.state].text">{{ t(`targets.state.${summary.state}`) }}</span>
                      </span>
                    </template>

                    <template #actions>
                      <InfrastructureMenu
                        v-if="infrastructureById.has(target.id)"
                        :editable="session.canEditInfrastructures"
                        :infrastructure="infrastructureById.get(target.id)!"
                        @check="check(target)"
                        @copy-yaml="copyYaml(target)"
                        @edit="edit(target, $event)"
                        @manage="manage(target, $event)"
                        @remove="askRemove(target, $event)"
                        @update:model-value="activeMenu = $event ? target.id : null"
                      />

                      <v-btn-primary
                        v-if="target.authenticationState === 'required'"
                        v-tooltip="{ text: t('targets.card.signIn'), disabled: !xs }"
                        :aria-label="t('targets.card.signIn')"
                        :icon="xs && 'mdi-key-variant'"
                        prepend-icon="mdi-key-variant"
                        size="small"
                        :text="t('targets.card.signIn')"
                        @click.stop.prevent="navigateTo(`/targets/${target.id}/shells`)"
                      />

                      <v-btn-primary
                        v-else
                        v-tooltip="{ text: t('landing.openViewer'), disabled: !xs }"
                        append-icon="mdi-arrow-right"
                        :aria-label="t('landing.openViewer')"
                        :icon="xs && 'mdi-arrow-right'"
                        size="small"
                        :text="t('landing.openViewer')"
                        @click.stop.prevent="navigateTo(`/targets/${target.id}/shells`)"
                      />
                    </template>
                  </RecordListItem>
                </template>
              </v-list-records>
            </v-card-infrastructure>
          </template>

          <v-empty-state v-else icon="mdi-magnify" :text="t('lists.noMatches')">
            <template #actions>
              <v-btn-secondary :text="t('home.resetFilters')" @click="resetFilters" />
            </template>
          </v-empty-state>
        </section>

        <!-- Local packages, on the desktop. -->
        <section v-if="bridge || workspaces.length > 0" aria-labelledby="local-title" class="d-flex flex-column ga-3-5">
          <div class="d-flex flex-wrap align-baseline ga-2-5">
            <h2 id="local-title" class="text-title-section my-0">{{ t('targets.local.title') }}</h2>
            <span class="text-body-compact text-medium-emphasis">{{ t('targets.local.subtitle') }}</span>
          </div>

          <v-row :gap="12">
            <v-col
              v-for="target in workspaces"
              :key="target.id"
              cols="12"
              lg="4"
              sm="6"
            >
              <v-card-tile class="d-flex flex-column ga-3 h-100 pa-4" :to="`/targets/${target.id}/shells`">
                <div class="d-flex align-center ga-3">
                  <v-sheet
                    class="d-flex align-center justify-center flex-0-0 text-secondary"
                    color="secondary-tint"
                    height="40"
                    rounded="box"
                    width="40"
                  >
                    <v-icon icon="mdi-package-variant" size="20" />
                  </v-sheet>

                  <div class="d-flex flex-column overflow-hidden">
                    <span class="font-weight-medium text-truncate">{{ target.workspace?.fileName ?? target.name }}</span>
                    <span class="text-body-small text-medium-emphasis text-truncate">{{ t('workspace.localFile') }}</span>
                  </div>
                </div>

                <span class="d-inline-flex align-center ga-1-5 text-body-compact" :class="target.workspace?.unsavedChanges ? 'text-waiting-text' : 'text-online-text'">
                  <v-sheet-dot :color="target.workspace?.unsavedChanges ? 'waiting' : 'online'" />
                  {{ t(target.workspace?.unsavedChanges ? 'workspace.unsaved' : 'workspace.saved') }}
                </span>
              </v-card-tile>
            </v-col>

            <v-col v-if="bridge" cols="12" lg="4" sm="6">
              <v-card-tile
                class="d-flex flex-column align-center justify-center ga-1-5 h-100 pa-4 text-center text-ink-muted border-dashed border-outline-strong"
                color="surface-muted"
                :disabled="opening"
                min-height="104"
                @click="openPackage"
              >
                <v-icon color="primary" icon="mdi-tray-arrow-up" size="20" />
                <span class="font-weight-medium">{{ t('targets.local.open') }}</span>
                <span class="text-body-small text-medium-emphasis">{{ t('targets.local.openHint') }}</span>
              </v-card-tile>
            </v-col>
          </v-row>
        </section>

        <p v-if="live.length > 0" class="text-body-compact text-medium-emphasis border-t border-line-soft border-opacity-100 pt-2 mb-0">
          {{ session.isAdmin && !session.canEditInfrastructures
            ? t('admin.fixedByDeployment')
            : t(session.isAdmin ? 'targets.footnote.admin' : 'targets.footnote.user') }}
        </p>
      </template>

      <template v-if="session.isAdmin">
        <InfrastructureAddDialog
          v-if="session.canEditInfrastructures"
          v-model="addOpen"
          @after-leave="restoreDialogFocus"
          @import="importOpen = true"
          @saved="refreshAfterDialog"
        />

        <InfrastructureImportDialog v-if="session.canEditInfrastructures" v-model="importOpen" @after-leave="restoreDialogFocus" @imported="refreshAfterDialog" />

        <InfrastructureDialog
          v-if="editing"
          v-model="editOpen"
          :existing="editing"
          :readonly="!session.canEditInfrastructures || editing.managed"
          @after-leave="restoreDialogFocus"
          @saved="refreshAfterDialog"
        />

        <InfrastructureDrawer
          v-if="managed"
          v-model="drawerOpen"
          :action-error="actionErrors.get(managed.target.id)"
          :checking="checking.has(managed.target.id)"
          :editable="session.canEditInfrastructures"
          :health="managed.health"
          :infrastructure="infrastructureById.get(managed.target.id)"
          :summary="managed.summary"
          :target="managed.target"
          @check="check(managed.target)"
          @copy-yaml="copyYaml(managed.target)"
          @edit="edit(managed.target)"
          @keydown.esc.stop="drawerEscape"
          @remove="askRemove(managed.target)"
        />

        <v-dialog
          max-width="480"
          :model-value="confirmRemove !== null"
          :persistent="removing"
          @after-leave="restoreDialogFocus"
          @update:model-value="confirmRemove = null"
        >
          <DialogCard :title="t('admin.delete')">
            {{ t('admin.deleteConfirm', { name: confirmRemove?.name ?? '' }) }}

            <template #actions>
              <v-btn :disabled="removing" :text="t('admin.cancel')" @click="confirmRemove = null" />

              <v-btn-primary
                color="error"
                :disabled="removing"
                :loading="removing"
                :text="t('admin.delete')"
                @click="remove"
              />
            </template>
          </DialogCard>
        </v-dialog>
      </template>
    </template>
  </v-container>
</template>

<script lang="ts" setup>
  import type { Infrastructure, InfrastructureTemplate, ProbeResult, SecurityMode, Target, TargetHealth } from '#shared/contract'
  import type { DesktopBridge } from '~/composables/useDesktopBridge'
  import type { HealthFilter } from '~/utils/target-health'
  import { useQuery, useQueryCache } from '@pinia/colada'
  import { useDisplay } from 'vuetify'
  import { StudioApiError } from '~/composables/useStudioApi'
  import { filterRecords } from '~/utils/records'
  import { accessIcons, avatarOf, filterOf, healthDots, healthOf, templateIcons } from '~/utils/target-health'

  const { t } = useI18n()
  const { xs } = useDisplay()
  const route = useRoute()
  const session = useSessionStore()
  const branding = useBranding()
  const api = useStudioApi()
  const studioUrl = useStudioUrl()
  const queryCache = useQueryCache()
  const invalidate = useInvalidate()
  const notifications = useNotificationsStore()
  const copy = useClipboard()
  const timeAgo = useTimeAgo()
  const preferences = usePreferences()

  const targets = useQuery({
    key: ['targets'],
    query: ({ signal }) => api<{ items: Target[] }>('/targets', { signal }),
    enabled: () => !session.needsLogin,
  })
  const items = computed(() => targets.data.value?.items ?? [])
  const targetById = computed(() => new Map(items.value.map(target => [target.id, target])))
  const workspaces = computed(() => items.value.filter(target => target.workspace))

  // The stored connection checks; the page checks again what was not checked lately.
  const healthKey = ['target-health']
  const health = useQuery({
    key: healthKey,
    query: ({ signal }) => api<{ items: TargetHealth[] }>('/targets/health', { signal }),
    enabled: () => !session.needsLogin,
  })
  const healthById = computed(() => new Map((health.data.value?.items ?? []).map(entry => [entry.targetId, entry])))

  // Administrators see the configuration behind each card.
  const infrastructures = useQuery({
    key: ['admin', 'infrastructures'],
    query: ({ signal }) => api<{ items: Infrastructure[] }>('/infrastructures', { signal }),
    enabled: () => !session.needsLogin && session.isAdmin,
  })
  const infrastructureById = computed(() => new Map((infrastructures.data.value?.items ?? []).map(item => [item.id, item])))

  const activeMenu = ref<string | null>(null)
  const searchLabel = computed(() => session.isAdmin ? t('targets.infrastructures.search') : t('targets.infrastructures.searchName'))
  const checkError = ref<unknown>(null)
  const checkingAll = ref(false)
  // Every response covers all targets. Keep checks in order. Only Check all
  // covers every target that an automatic check may still be probing.
  const automatic = new AbortController()
  const manual = new AbortController()
  let checks = Promise.resolve()
  let configurationRevision = 0
  onScopeDispose(() => {
    automatic.abort()
    manual.abort()
  })

  async function runChecks (scope: 'stale' | 'all', signal: AbortSignal, targetIds?: string[]) {
    const revision = configurationRevision
    const result = await api<{ items: TargetHealth[] }>('/targets/health', { method: 'POST', body: { scope, targetIds }, signal })
    if (signal.aborted) {
      return
    }
    if (revision !== configurationRevision) {
      // A concurrent edit or probe invalidated this snapshot. Other targets
      // may also have announced features since that change, so reload both.
      await refresh()
      return
    }
    // The health GET can already see this discovery. Compare with the
    // profiles actually shown on the card and in the administrator drawer.
    // Removed targets have no row to compare. Workspaces have no health record.
    const listsChanged = live.value.length !== result.items.length
      || (session.isAdmin && infrastructureById.value.size !== result.items.length)
      || result.items.some(({ targetId, probedAt }) =>
        probedAt !== targetById.value.get(targetId)?.probedAt
        || (session.isAdmin && probedAt !== infrastructureById.value.get(targetId)?.probedAt))
    queryCache.cancelQueries({ key: healthKey, exact: true })
    queryCache.setQueryData(healthKey, result)
    // Reopening a target can reuse its detail query even after the list
    // has refreshed. Keep its verified sign-in state separate from the list.
    const details = queryCache.invalidateQueries({
      key: ['targets'],
      predicate: entry => {
        if (entry.key.length !== 2) {
          return false
        }
        const health = healthById.value.get(String(entry.key[1]))
        const target = entry.state.value.data as Target | undefined
        return health ? health.probedAt !== target?.probedAt : target?.kind === 'live'
      },
    })
    await Promise.all([details, listsChanged && targets.refetch(), listsChanged && session.isAdmin && infrastructures.refetch()])
  }

  onMounted(() => {
    if (!session.needsLogin) {
      checks = runChecks('stale', automatic.signal).catch(error => {
        if (!automatic.signal.aborted) {
          checkError.value = error
        }
      })
    }
  })

  function manualCheck (targetIds?: string[]) {
    if (!targetIds) {
      automatic.abort()
    }
    const next = checks.then(() => manual.signal.aborted ? undefined : runChecks('all', manual.signal, targetIds))
    checks = next.catch(() => {}) // The caller reports the failure. Keep the queue usable.
    return next
  }

  async function checkAll () {
    if (checkingAll.value) {
      return
    }
    checkingAll.value = true
    checkError.value = null
    try {
      await manualCheck()
    } catch (error) {
      checkError.value = error
    } finally {
      checkingAll.value = false
    }
  }

  const live = computed(() => items.value.filter(target => !target.workspace).map(target => {
    const health = healthById.value.get(target.id)
    return { target, health, summary: healthOf(target, health) }
  }))
  const lastChecked = computed(() => (health.data.value?.items ?? [])
    .flatMap(entry => entry.checks[0] ? [entry.checks[0].checkedAt] : [])
    .toSorted()
    .at(-1) ?? null)

  /** The shells and submodels opened last, across the targets that are still there. */
  const showAllRecent = ref(false)
  const recentItems = computed(() => {
    return Object.entries(preferences.preferences.value.recent)
      .flatMap(([targetId, entries]) => {
        const target = targetById.value.get(targetId)
        return target ? entries.map(entry => ({ ...entry, target })) : []
      })
      .toSorted((a, b) => (b.openedAt ?? '').localeCompare(a.openedAt ?? ''))
      .slice(0, 9)
      .map(entry => ({
        ...entry,
        to: entry.kind === 'shell'
          ? `/targets/${entry.target.id}/shells/${entry.key}`
          : (entry.shellKey
            ? { path: `/targets/${entry.target.id}/shells/${entry.shellKey}`, query: { submodel: entry.key } }
            : { path: `/targets/${entry.target.id}/submodels`, query: { submodel: entry.key } }),
        subtitle: [
          t(`targets.recent.${entry.kind}`),
          entry.target.name,
          ...(entry.openedAt ? [t('targets.recent.opened', { time: timeAgo(entry.openedAt) })] : []),
        ].join(' · '),
      }))
  })

  // Search and filters, kept while the user visits other pages (usePageState).
  const search = usePageState<string | null>('targets:search', () => null)
  const stateFilter = usePageState<'all' | HealthFilter>('targets:state', () => 'all')
  const accessFilter = usePageState<SecurityMode[]>('targets:access', () => [])
  const templateFilter = usePageState<InfrastructureTemplate[]>('targets:templates', () => [])

  function toggled<T> (list: T[], value: T): T[] {
    return list.includes(value) ? list.filter(entry => entry !== value) : [...list, value]
  }

  const stateFilters = computed(() => {
    const counts = { online: 0, signIn: 0, problem: 0 }
    for (const { summary } of live.value) {
      const group = filterOf(summary.state)
      if (group) {
        counts[group]++
      }
    }
    return [
      { value: 'all', dot: null, count: live.value.length },
      { value: 'online', dot: 'online', count: counts.online },
      { value: 'signIn', dot: 'signIn', count: counts.signIn },
      { value: 'problem', dot: 'down', count: counts.problem },
    ] as const
  })
  const statusLine = computed(() => stateFilters.value.flatMap(({ dot, count }) => dot && count ? [{ state: dot, count }] : []))
  // A selected option stays removable even after its last match disappears.
  const accessModes = computed(() => [...new Set([
    ...live.value.flatMap(({ target }) => target.securityMode ? [target.securityMode] : []),
    ...accessFilter.value,
  ])])
  const templates = computed(() => [...new Set([
    ...live.value.flatMap(({ health }) => health ? [health.template] : []),
    ...templateFilter.value,
  ])])

  const filtered = computed(() => filterRecords(live.value, search.value, [], ({ target }) => ({
    text: [target.name, target.description, ...(infrastructureById.value.get(target.id)?.endpoints.map(endpoint => endpoint.url) ?? [])],
    facets: [],
  })).filter(({ target, health, summary }) =>
    (stateFilter.value === 'all' || filterOf(summary.state) === stateFilter.value)
    && (accessFilter.value.length === 0 || (target.securityMode !== null && accessFilter.value.includes(target.securityMode)))
    && (templateFilter.value.length === 0 || (health && templateFilter.value.includes(health.template)))))

  function resetFilters () {
    search.value = null
    stateFilter.value = 'all'
    accessFilter.value = []
    templateFilter.value = []
  }

  function rowSubtitle (target: Target): string {
    const template = healthById.value.get(target.id)?.template
    return [target.description, target.securityMode && t(`security.${target.securityMode}`), template && t(`admin.templates.${template}.title`)].filter(Boolean).join(' · ')
  }

  // Cards for a few infrastructures, rows for many, until the user picks a
  // view; the choice is a user preference, saved in the background.
  const view = computed({
    get: () => preferences.preferences.value.targetsView ?? (live.value.length > 6 ? 'list' : 'grid'),
    set: value => void preferences.update(current => ({ ...current, targetsView: value })),
  })

  // Managing an infrastructure (administrators): the drawer, edit, copy, check, delete.
  const addOpen = ref(false)
  const importOpen = ref(false)
  const editOpen = ref(false)
  const editing = ref<Infrastructure | null>(null)
  const drawerOpen = ref(false)
  const managedId = ref<string | null>(null)
  const managed = computed(() => live.value.find(({ target }) => target.id === managedId.value) ?? null)
  const confirmRemove = ref<Target | null>(null)
  const removing = ref(false)
  const checking = reactive(new Set<string>())
  const actionErrors = shallowReactive(new Map<string, unknown>())
  let drawerTrigger: HTMLElement | undefined

  const moreMenu = useTemplateRef<{ activatorEl?: HTMLElement }>('moreMenu')
  const dialogTrigger = shallowRef<{ id?: string, button: HTMLElement }>()
  function rememberTrigger (target?: Target, trigger?: HTMLElement) {
    const button = trigger ?? document.activeElement
    if (button instanceof HTMLElement) {
      dialogTrigger.value = { id: target?.id, button }
    }
  }

  function startSetup (action: 'add' | 'import', trigger?: HTMLElement) {
    rememberTrigger(undefined, trigger)
    if (action === 'add') {
      addOpen.value = true
    } else {
      importOpen.value = true
    }
  }

  // Until a dialog takes focus, Escape can still come from its trigger.
  function drawerEscape () {
    if (editOpen.value) {
      editOpen.value = false
    } else if (confirmRemove.value) {
      if (!removing.value) {
        confirmRemove.value = null
      }
    } else {
      drawerOpen.value = false
    }
  }

  const firstRun = useTemplateRef<{ focus: () => void }>('firstRun')
  const targetSearch = useTemplateRef<{ focus: () => void }>('targetSearch')
  const addButton = useTemplateRef<{ $el: HTMLElement }>('addButton')

  function restoreFocus (button?: HTMLElement) {
    if (button?.isConnected) {
      button.focus({ preventScroll: true })
    } else if (targetSearch.value) {
      targetSearch.value.focus()
    } else if (firstRun.value) {
      firstRun.value.focus()
    } else {
      addButton.value?.$el.focus()
    }
  }

  function restoreDialogFocus () {
    // When setup switches to YAML import, keep the original trigger.
    if (!addOpen.value && !importOpen.value && !editOpen.value && !confirmRemove.value) {
      restoreFocus(dialogTrigger.value?.button)
      dialogTrigger.value = undefined
    }
  }

  async function refreshAfterDialog () {
    const button = dialogTrigger.value?.button
    await refresh()
    // A delayed refresh can remove the button after focus has returned.
    if (button && !button.isConnected && document.activeElement === document.body) {
      restoreFocus()
    }
  }

  // Another administrator can remove the open target during a check.
  // Wait for its trigger to leave the page before restoring focus.
  watch(managed, item => {
    if (!item) {
      drawerOpen.value = false
    }
  }, { flush: 'post' })

  watch(drawerOpen, active => {
    if (!active) {
      if (managedId.value) {
        actionErrors.delete(managedId.value)
      }
      restoreFocus(drawerTrigger)
      drawerTrigger = undefined
    }
  })

  function manage (target: Target, trigger?: HTMLElement) {
    drawerTrigger = trigger
    managedId.value = target.id
    drawerOpen.value = true
  }

  function askRemove (target: Target, trigger?: HTMLElement) {
    rememberTrigger(target, trigger)
    confirmRemove.value = target
  }

  function edit (target: Target, trigger?: HTMLElement) {
    rememberTrigger(target, trigger)
    editing.value = infrastructureById.value.get(target.id) ?? null
    editOpen.value = editing.value !== null
  }

  async function refresh () {
    configurationRevision++
    // The closed command palette also observes ['targets'] and can disable automatic refetches.
    await Promise.all([
      targets.refetch(),
      invalidate(['admin', 'infrastructures'], healthKey),
      queryCache.invalidateQueries({ key: ['targets'], predicate: entry => entry.key.length > 1 }),
    ])
  }

  /** One infrastructure in the file format, for another Studio or the deployment's file. */
  async function copyYaml (target: Target) {
    actionErrors.delete(target.id)
    try {
      await copy(await api<string>(`/infrastructures/export?ids=${encodeURIComponent(target.id)}`, { responseType: 'text' }), t('admin.yaml'))
    } catch (error) {
      actionErrors.set(target.id, error)
    }
  }

  /**
   * Checks one infrastructure. Administrators probe it, which also reads the
   * features its services announce now; everyone else checks its endpoints.
   */
  async function check (target: Target) {
    if (checking.has(target.id)) {
      return
    }
    checking.add(target.id)
    actionErrors.delete(target.id)
    try {
      if (session.isAdmin) {
        const result = await api<ProbeResult>(`/infrastructures/${target.id}/probe`, { method: 'POST' })
        const failed = result.endpoints.filter(endpoint => !endpoint.reachable)
        notifications.notify(failed.length === 0
          ? { text: t('admin.probeOkText', { name: target.name, count: result.endpoints.length }, result.endpoints.length), color: 'success' }
          : { text: t('admin.probeFailedText', { name: target.name, endpoints: failed.map(endpoint => `${t(`admin.endpointTypes.${endpoint.type}`)} (${endpoint.error ?? `HTTP ${endpoint.status}`})`).join(', ') }), color: 'error' })
        await refresh()
      } else {
        await manualCheck([target.id])
      }
    } catch (error) {
      actionErrors.set(target.id, error)
    } finally {
      checking.delete(target.id)
    }
  }

  async function remove () {
    const target = confirmRemove.value
    if (!target || removing.value) {
      return
    }
    removing.value = true
    actionErrors.delete(target.id)
    try {
      await api(`/infrastructures/${target.id}`, { method: 'DELETE' })
      drawerOpen.value = false
      await refresh()
    } catch (error) {
      actionErrors.set(target.id, error)
    } finally {
      removing.value = false
      confirmRemove.value = null
    }
  }

  const authError = computed(() => typeof route.query.authError === 'string' ? route.query.authError : null)
  const authErrorProblem = computed(() => new StudioApiError({
    type: 'about:blank',
    title: 'Authorization failed',
    status: 400,
    code: authError.value === 'access_denied' ? 'forbidden' : 'target_auth_required',
    requestId: '-',
    retryable: false,
  }))

  // Desktop only: open a local AASX package as a workspace target.
  const bridge = ref<DesktopBridge | null>(null)
  onMounted(() => (bridge.value = useDesktopBridge()))
  const opening = ref(false)
  const openError = ref<unknown>(null)

  /** A new, empty package (MVP-5 plan, P4); *Save as* gives it a file. */
  async function newPackage () {
    opening.value = true
    openError.value = null
    try {
      const target = await api<Target>('/workspaces', { method: 'POST', body: { empty: true } })
      await navigateTo(`/targets/${target.id}/shells`)
    } catch (error) {
      openError.value = error
    } finally {
      opening.value = false
    }
  }

  async function openPackage () {
    opening.value = true
    openError.value = null
    try {
      // Each file opens as its own package. Those that opened stay open and
      // listed when a later one fails, which the page then reports.
      const grants = await bridge.value?.chooseAasxFiles() ?? []
      const opened: Target[] = []
      let failure: unknown = null
      for (const grant of grants) {
        try {
          opened.push(await api<Target>('/workspaces', { method: 'POST', body: { fileHandle: grant.handle } }))
        } catch (error) {
          failure ??= error
        }
      }
      if (opened.length > 0) {
        await queryCache.invalidateQueries({ key: ['targets'], exact: true })
      }
      if (failure) {
        throw failure
      }
      if (opened[0]) {
        await navigateTo(`/targets/${opened[0].id}/shells`)
      }
    } catch (error) {
      openError.value = error
    } finally {
      opening.value = false
    }
  }

  const signingIn = ref(false)
  async function signIn () {
    signingIn.value = true
    const returnTo = typeof route.query.returnTo === 'string' && route.query.returnTo.startsWith('/') ? route.query.returnTo : '/'
    try {
      await session.login(returnTo)
    } finally {
      signingIn.value = false
    }
  }
</script>
