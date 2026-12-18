<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- An infrastructure, managed where it is listed (administrators): how it
       is deployed, how it answers, how people get in, what it can do, and
       its connections, beside the actions on it. -->
  <v-navigation-drawer-infrastructure v-model="open" :aria-label="target.name" retain-focus @keydown.esc.stop="open = false">
    <div class="d-flex flex-column h-100">
      <div class="bg-card-header border-b border-line border-opacity-100 d-flex flex-column ga-4 pt-5 ps-6 pe-4">
        <div class="d-flex align-start ga-3-5">
          <v-sheet
            class="d-flex align-center justify-center flex-0-0"
            :class="avatar.text"
            :color="avatar.color"
            height="48"
            rounded="tile"
            width="48"
          >
            <v-icon :icon="avatar.icon" size="24" />
          </v-sheet>

          <div class="flex-grow-1 overflow-hidden">
            <h2 class="text-title-panel my-0 text-truncate">{{ target.name }}</h2>

            <p class="d-flex flex-wrap align-center ga-2 mt-0-5 mb-0 text-medium-emphasis">
              <span class="d-inline-flex align-center ga-1-5">
                <v-sheet-dot :color="healthDots[summary.state].color" :rounded="healthDots[summary.state].rounded" />
                {{ t(`targets.state.${summary.state}`) }}
              </span>

              <template v-if="infrastructure">
                <span>·</span>
                <span>{{ t(`admin.templates.${infrastructure.template}.title`) }}</span>
                <span>·</span>
                <span>{{ t(`security.${infrastructure.security.mode}`) }}</span>
              </template>
            </p>
          </div>

          <v-btn
            ref="closeButton"
            :aria-label="t('common.close')"
            class="text-ink-muted"
            height="40"
            icon="mdi-close"
            width="40"
            @click="open = false"
          />
        </div>

        <div class="d-flex flex-wrap ga-2">
          <v-btn-primary append-icon="mdi-arrow-right" :text="t('landing.openViewer')" :to="`/targets/${target.id}/shells`" />
          <v-btn-outline :loading="checking" prepend-icon="mdi-refresh" :text="t('targets.menu.check')" @click="emit('check')" />
          <v-btn-outline prepend-icon="mdi-content-copy" :text="t('admin.copyYaml')" @click="emit('copy-yaml')" />
        </div>

        <v-tabs v-model="tab" :aria-label="t('targets.drawer.sections')">
          <v-tab :text="t('targets.drawer.tabs.overview')" value="overview" />
          <v-tab :text="t('targets.drawer.tabs.endpoints')" value="endpoints" />
          <v-tab :text="t('targets.drawer.tabs.access')" value="access" />
          <v-tab :text="infrastructure?.connections.length ? `${t('targets.drawer.tabs.connections')} · ${infrastructure.connections.length}` : t('targets.drawer.tabs.connections')" value="connections" />
          <v-tab :text="t('targets.drawer.tabs.apps')" value="apps" />
        </v-tabs>
      </div>

      <ProblemAlert v-if="actionError" class="flex-0-0" :error="actionError" />
      <v-progress-linear v-if="!infrastructure" />

      <div v-else class="flex-grow-1 overflow-y-auto d-flex flex-column ga-7 pa-6">
        <!-- How it is built, drawn: Studio and the endpoints with the services each serves. -->
        <section v-if="shows('endpoints')" class="d-flex flex-column ga-3">
          <div class="d-flex align-baseline justify-space-between ga-3">
            <h3 class="text-title-group my-0">{{ t('targets.drawer.deployed') }}</h3>
            <v-btn-link v-if="changeable" :text="t('targets.drawer.change')" @click="emit('edit')" />
          </div>

          <v-sheet border class="d-flex flex-column flex-sm-row align-center pa-4 border-line border-opacity-100" color="surface-muted" rounded="tile">
            <v-sheet class="d-flex justify-center flex-0-0" color="transparent" width="84">
              <v-sheet
                class="d-flex align-center justify-center text-body-small font-weight-medium"
                color="primary"
                height="40"
                rounded="box"
                width="56"
              >Studio</v-sheet>
            </v-sheet>

            <v-sheet class="d-none d-sm-block flex-grow-1" color="accent-line" height="2" min-width="24" />

            <v-sheet class="d-sm-none" color="accent-line" height="20" width="2" />

            <div class="d-flex flex-column w-100 ga-2">
              <v-sheet
                v-for="endpoint in infrastructure.endpoints"
                :key="endpoint.type"
                class="d-flex flex-column ga-2-5 pa-3 border-1-5 border-accent-line border-opacity-100"
                rounded="tile"
              >
                <span class="d-flex flex-wrap justify-space-between ga-2 text-body-small text-ink-muted">
                  <span class="font-weight-medium text-break">{{ t(`targets.endpoints.${endpoint.type}`) }}</span>
                  <span class="text-mono text-medium-emphasis text-break">{{ hostPath(endpoint.url) }}</span>
                </span>

                <v-row v-if="servicesOf(endpoint.type).length > 0" :gap="6">
                  <v-col v-for="service in servicesOf(endpoint.type)" :key="service" cols="auto">
                    <v-sheet class="d-flex align-center ga-1-5 px-2 py-1-5 text-body-small" color="pill" rounded="tag">
                      <span class="text-break">{{ t(`targets.services.${service === 'submodelRegistry' ? 'submodelRegistryShort' : service}`) }}</span>
                    </v-sheet>
                  </v-col>
                </v-row>
              </v-sheet>
            </div>
          </v-sheet>

          <DefinitionRows class="text-body-compact" :label-width="160" :rows="deploymentRows" />
        </section>

        <!-- The last check, per endpoint, and the response times of the kept checks. -->
        <section v-if="shows('endpoints')" class="d-flex flex-column ga-3">
          <div class="d-flex align-baseline justify-space-between ga-3">
            <h3 class="text-title-group my-0">{{ t('targets.drawer.connection') }}</h3>
            <span v-if="summary.check" class="text-body-compact text-medium-emphasis">{{ checkedLabel(summary.check.checkedAt) }}</span>
          </div>

          <v-sheet v-if="summary.check" border class="overflow-hidden border-line border-opacity-100" rounded="tile">
            <div
              v-for="(endpoint, index) in summary.check.endpoints"
              :key="endpoint.type"
              class="d-flex align-center ga-3 px-4 py-3"
              :class="index > 0 ? 'border-t border-line-soft border-opacity-100' : undefined"
            >
              <v-icon :class="endpoint.reachable ? 'text-online' : 'text-problem'" :icon="endpoint.reachable ? 'mdi-check-circle-outline' : 'mdi-alert-outline'" size="18" />
              <span class="flex-grow-1">{{ t(`targets.endpoints.${endpoint.type}`) }}</span>

              <span class="text-mono text-body-small text-medium-emphasis">
                {{ endpoint.error ? t(`problem.${endpoint.error}`) : `${endpoint.status} · ${endpoint.latencyMs} ms` }}
              </span>
            </div>

            <div v-if="bars.length > 1" class="bg-surface-muted px-4 py-2-5 border-t border-line-soft border-opacity-100">
              <v-sheet
                :aria-label="t('targets.drawer.responseTimes', { n: latencies.length, min: Math.min(...latencies), max: Math.max(...latencies) })"
                class="d-flex align-end ga-0-75"
                color="transparent"
                height="28"
                role="img"
              >
                <v-sheet
                  v-for="(bar, index) in bars"
                  :key="index"
                  class="flex-1-1"
                  :color="bar.last ? 'primary' : 'accent-bar'"
                  :height="bar.height"
                  rounded="sm"
                />
              </v-sheet>

              <div class="d-flex justify-space-between mt-1 text-label-small font-weight-regular text-medium-emphasis">
                <span>{{ timeAgo(oldestCheck!) }}</span>
                <span>{{ summary.latencyMs === null ? t('targets.drawer.now') : t('targets.drawer.nowLatency', { ms: summary.latencyMs }) }}</span>
              </div>
            </div>
          </v-sheet>

          <p v-else class="text-body-compact text-medium-emphasis mb-0">{{ t('targets.state.unchecked') }}</p>
        </section>

        <!-- How people get in. -->
        <section v-if="shows('access')" class="d-flex flex-column ga-3">
          <div class="d-flex align-baseline justify-space-between ga-3">
            <h3 class="text-title-group my-0">{{ t('targets.drawer.access') }}</h3>
            <v-btn-link v-if="changeable" :text="t('targets.drawer.edit')" @click="emit('edit')" />
          </div>

          <v-sheet border class="d-flex ga-3 px-4 py-3-5 border-line border-opacity-100" rounded="tile">
            <v-icon class="text-primary" :icon="accessIcons[infrastructure.security.mode]" size="20" />

            <div class="d-flex flex-column ga-2 overflow-hidden">
              <div>
                <strong class="font-weight-medium">{{ t(`targets.drawer.accessTitles.${infrastructure.security.mode}`) }}</strong>
                <br>
                <span class="text-body-compact text-medium-emphasis">{{ t(`targets.drawer.accessTexts.${infrastructure.security.mode}`) }}</span>
              </div>

              <DefinitionRows
                class="text-body-compact"
                column-gap="gc-3"
                gap="gr-1"
                :label-width="96"
                :rows="accessRows"
              />
            </div>
          </v-sheet>
        </section>

        <!-- The optional features its services announce. -->
        <section v-if="tab === 'overview'" class="d-flex flex-column ga-3">
          <h3 class="text-title-group my-0">{{ t('targets.drawer.features') }}</h3>

          <v-row v-if="announced.length > 0" :gap="8">
            <v-col v-for="feature in announced" :key="feature.key" cols="12" sm="4">
              <v-sheet border class="d-flex flex-column ga-1-5 h-100 pa-3 border-accent-border border-opacity-100" color="surface-accent-subtle" rounded="box">
                <v-icon class="text-primary" :icon="feature.icon" size="18" />
                <strong class="font-weight-medium">{{ t(`targets.drawer.featureTitles.${feature.key}`) }}</strong>
                <span class="text-body-small text-ink-muted">{{ t(`targets.drawer.featureTexts.${feature.key}`) }}</span>
              </v-sheet>
            </v-col>
          </v-row>

          <p v-else class="text-body-compact text-medium-emphasis mb-0">{{ t('targets.drawer.noFeatures') }}</p>
        </section>

        <!-- Third-party services that its content refers to or apps call. -->
        <section v-if="shows('connections')" class="d-flex flex-column ga-3">
          <div class="d-flex align-baseline justify-space-between ga-3">
            <h3 class="text-title-group my-0">{{ t('targets.drawer.tabs.connections') }}</h3>
            <v-btn-link v-if="changeable" :text="t('admin.connections.add')" @click="emit('edit')" />
          </div>

          <v-sheet v-if="infrastructure.connections.length > 0" border class="overflow-hidden border-line border-opacity-100" rounded="tile">
            <div
              v-for="(connection, index) in infrastructure.connections"
              :key="connection.key"
              class="d-flex align-center ga-3 px-4 py-3"
              :class="index > 0 ? 'border-t border-line-soft border-opacity-100' : undefined"
            >
              <v-sheet
                class="d-flex align-center justify-center flex-0-0 text-ink-muted"
                color="neutral-tint"
                height="32"
                rounded="lg"
                width="32"
              >
                <v-icon :icon="connection.type === 'influxdb2' ? 'mdi-chart-line' : 'mdi-api'" size="18" />
              </v-sheet>

              <span class="d-flex flex-column flex-grow-1 overflow-hidden">
                <span class="font-weight-medium">{{ connection.key }}</span>
                <span class="text-body-small text-medium-emphasis text-truncate">{{ connectionLine(connection) }}</span>
              </span>
            </div>
          </v-sheet>

          <p v-else class="text-body-compact text-medium-emphasis mb-0">{{ t('targets.drawer.noConnections') }}</p>
        </section>

        <!-- Values of apps' settings on this infrastructure. -->
        <section v-if="tab === 'apps'" class="d-flex flex-column ga-3">
          <div class="d-flex align-baseline justify-space-between ga-3">
            <h3 class="text-title-group my-0">{{ t('admin.appSettings.title') }}</h3>
            <v-btn-link v-if="changeable" :text="t('targets.drawer.edit')" @click="emit('edit')" />
          </div>

          <p class="text-body-compact text-medium-emphasis mb-0">{{ t('admin.appSettings.help') }}</p>

          <v-sheet v-if="infrastructure.apps.length > 0" border class="overflow-hidden border-line border-opacity-100" rounded="tile">
            <div
              v-for="(entry, index) in infrastructure.apps"
              :key="entry.app"
              class="d-flex align-center ga-3 px-4 py-3"
              :class="index > 0 ? 'border-t border-line-soft border-opacity-100' : undefined"
            >
              <v-sheet
                class="d-flex align-center justify-center flex-0-0 text-ink-muted"
                color="neutral-tint"
                height="32"
                rounded="lg"
                width="32"
              >
                <v-icon icon="mdi-puzzle-outline" size="18" />
              </v-sheet>

              <span class="d-flex flex-column flex-grow-1 overflow-hidden">
                <span class="font-weight-medium text-truncate">{{ entry.app }}</span>
                <span class="text-body-small text-medium-emphasis">{{ t('admin.appSettings.count', { count: Object.keys(entry.settings).length }, Object.keys(entry.settings).length) }}</span>
              </span>
            </div>
          </v-sheet>

          <p v-else class="text-body-compact text-medium-emphasis mb-0">{{ t('targets.drawer.noAppSettings') }}</p>
        </section>

        <!-- Removing it from Studio. -->
        <v-sheet
          v-if="tab === 'overview'"
          border
          class="d-flex flex-wrap align-center ga-4 pa-4 border-opacity-100"
          :class="changeable ? 'border-problem-border' : 'border-line'"
          rounded="tile"
          tag="section"
        >
          <div class="flex-1-1">
            <h3 class="text-title-group my-0">{{ t('targets.drawer.remove') }}</h3>

            <p class="text-body-compact text-medium-emphasis mt-0-5 mb-0">
              {{ changeable ? t('targets.drawer.removeText') : (infrastructure.managed ? t('admin.managedHint') : t('admin.fixedByDeployment')) }}
            </p>
          </div>

          <v-btn-remove
            v-if="changeable"
            prepend-icon="mdi-delete-outline"
            :text="t('admin.delete')"
            @click="emit('remove')"
          />
        </v-sheet>
      </div>
    </div>
  </v-navigation-drawer-infrastructure>
</template>

<script lang="ts" setup>
  import type { Connection, EndpointType, Infrastructure, ServiceType, Target, TargetHealth } from '#shared/contract'
  import type { HealthSummary } from '~/utils/target-health'
  import { serviceUrl } from '#shared/contract'
  import { accessIcons, avatarOf, averageLatency, healthDots } from '~/utils/target-health'

  const props = defineProps<{
    target: Target
    infrastructure?: Infrastructure
    summary: HealthSummary
    health?: TargetHealth
    editable?: boolean
    checking?: boolean
    actionError?: unknown
  }>()
  const emit = defineEmits<{ 'check': [], 'copy-yaml': [], 'edit': [], 'remove': [] }>()
  const open = defineModel<boolean>({ required: true })

  const closeButton = useTemplateRef('closeButton')
  watch(open, async active => {
    if (active) {
      await nextTick()
      closeButton.value?.$el.focus({ preventScroll: true })
    }
  }, { immediate: true })

  const { t, d } = useI18n()
  const timeAgo = useTimeAgo()

  type Tab = 'overview' | 'endpoints' | 'access' | 'connections' | 'apps'
  const tab = ref<Tab>('overview')
  // Each infrastructure opens on its overview.
  watch(() => props.target.id, () => (tab.value = 'overview'))

  /** The overview shows every section but the app settings; the other tabs one each. */
  const shows = (section: Exclude<Tab, 'overview' | 'apps'>) => tab.value === 'overview' || tab.value === section

  const changeable = computed(() => Boolean(props.editable && props.infrastructure && !props.infrastructure.managed))
  const avatar = computed(() => avatarOf(props.summary.state, props.target.securityMode))

  /** An endpoint's address without the scheme, as the diagram shows it. */
  function hostPath (url: string): string {
    return url.replace(/^https?:\/\//, '').replace(/\/$/, '')
  }

  /** When the last check ran: today and yesterday by the time, earlier days by the date. */
  function checkedLabel (checkedAt: string): string {
    const at = new Date(checkedAt)
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
    if (days === 0) {
      return t('targets.drawer.checkedToday', { time: d(at, 'time') })
    }
    return days === 1 ? t('targets.drawer.checkedYesterday', { time: d(at, 'time') }) : t('targets.checked', { time: d(at, 'dateTime') })
  }

  /** A connection's kind, sign-in and use: the apps bound to it, or its address. */
  function connectionLine (connection: Connection): string {
    const use = connection.type === 'http' && connection.apps.length > 0
      ? t('targets.drawer.boundApps', { count: connection.apps.length }, connection.apps.length)
      : hostPath(connection.url)
    return [t(`admin.connections.types.${connection.type}`), t(`admin.connections.schemes.${connection.auth.scheme}`), use].join(' · ')
  }

  // Services in the order users meet them: content first, then where it is listed.
  const serviceOrder: ServiceType[] = ['aasRepository', 'submodelRepository', 'conceptDescriptionRepository', 'aasRegistry', 'submodelRegistry', 'aasDiscovery']

  function servicesOf (endpoint: EndpointType) {
    return serviceOrder.filter(type => props.health?.services.some(service => service.type === type && service.endpoint === endpoint))
  }

  /** How the shell list, registry entries and new identifiers work. */
  const deploymentRows = computed(() => {
    const infrastructure = props.infrastructure
    if (!infrastructure) {
      return []
    }
    const has = (type: Parameters<typeof serviceUrl>[1]) => serviceUrl(infrastructure, type) !== undefined
    const rows: Array<{ label: string, value: string, mono?: boolean }> = []
    if (has('aasRegistry') && has('aasRepository')) {
      rows.push({ label: t('targets.drawer.shellList'), value: t(`admin.listSources.${infrastructure.listSource}`) })
    }
    const syncMode = (serverSyncs: boolean) => serverSyncs ? t('targets.drawer.serverSyncs') : t(`admin.syncModes.${infrastructure.sync.studioDefault}`)
    if (has('aasRegistry') || has('submodelRegistry')) {
      rows.push({ label: t('targets.drawer.registryEntries'), value: syncMode(infrastructure.sync.serverSyncsRegistry) })
    }
    if (has('aasDiscovery')) {
      rows.push({ label: t('targets.services.aasDiscovery'), value: syncMode(infrastructure.sync.serverSyncsDiscovery) })
    }
    rows.push(infrastructure.sync.idScheme === 'iri'
      ? { label: t('targets.drawer.newIds'), value: `${infrastructure.sync.idPrefix}…`, mono: true }
      : { label: t('targets.drawer.newIds'), value: t('admin.idSchemes.uuid') })
    return rows
  })

  const accessRows = computed(() => {
    const infrastructure = props.infrastructure
    if (!infrastructure) {
      return []
    }
    const security = infrastructure.security
    const rows: Array<{ label: string, value: string, mono?: boolean }> = security.mode === 'unsecured'
      ? []
      : [
        { label: t('targets.drawer.issuer'), value: security.issuer, mono: true },
        { label: t('admin.clientId'), value: security.clientId, mono: true },
      ]
    rows.push({ label: t('targets.drawer.certificate'), value: infrastructure.clientCertificate?.subject ?? t('targets.drawer.none') })
    return rows
  })

  const announced = computed(() => [
    { key: 'history' as const, icon: 'mdi-history' },
    { key: 'changeFeed' as const, icon: 'mdi-pulse' },
    { key: 'rebac' as const, icon: 'mdi-account-multiple-outline' },
  ].filter(feature => props.infrastructure?.announced[feature.key]))

  // Oldest first, as the bars read from left to right; a check without answers counts 0.
  const checksOldestFirst = computed(() => (props.health?.checks ?? []).toReversed())
  const latencies = computed(() => checksOldestFirst.value.map(check => averageLatency(check) ?? 0))
  const oldestCheck = computed(() => checksOldestFirst.value[0]?.checkedAt ?? null)
  /** One bar per check, as tall as its response time against the slowest; the latest in the accent. */
  const bars = computed(() => {
    const max = Math.max(1, ...latencies.value)
    return latencies.value.map((latency, index) => ({
      height: `${Math.max(4, Math.round(latency / max * 100))}%`,
      last: index === latencies.value.length - 1,
    }))
  })
</script>
