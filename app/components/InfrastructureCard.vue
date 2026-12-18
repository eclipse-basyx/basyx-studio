<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- An infrastructure on the targets page: who it is, how it is reached,
       which services answer and what they can do, then its state beside the
       one action that fits it. Administrators manage it from the menu. -->
  <v-card-infrastructure tag="article">
    <div class="d-flex align-start ga-3-5 pt-5 pe-3 ps-5">
      <v-sheet
        class="d-flex align-center justify-center flex-0-0"
        :class="avatar.text"
        :color="avatar.color"
        height="44"
        rounded="tile"
        width="44"
      >
        <v-icon :icon="avatar.icon" size="22" />
      </v-sheet>

      <div class="flex-grow-1">
        <div class="d-flex flex-wrap align-center ga-2">
          <!-- The name opens the target's overview. -->
          <h3 class="text-title-section my-0">
            <NuxtLink class="text-decoration-none text-high-emphasis" :to="`/targets/${target.id}`">{{ target.name }}</NuxtLink>
          </h3>

          <v-sheet-badge v-if="infrastructure?.managed" v-tooltip="t('admin.managedHint')">
            <v-icon icon="mdi-file-lock-outline" size="14" />
            {{ t('admin.managed') }}
          </v-sheet-badge>
        </div>

        <p v-if="target.description" class="text-medium-emphasis mt-0-5 mb-0">{{ target.description }}</p>
      </div>

      <InfrastructureMenu
        v-if="infrastructure"
        :editable="editable"
        :infrastructure="infrastructure"
        @check="emit('check')"
        @copy-yaml="emit('copy-yaml')"
        @edit="emit('edit')"
        @manage="emit('manage')"
        @remove="emit('remove')"
      />
    </div>

    <!-- How it is reached: access, deployment and, for administrators, the address. -->
    <div class="d-flex flex-wrap align-center gc-4 gr-1-5 pt-3 px-5 text-body-compact text-medium-emphasis">
      <span v-if="target.securityMode" class="d-inline-flex align-center ga-1-5">
        <v-icon :icon="accessIcons[target.securityMode]" size="14" />
        {{ t(`security.${target.securityMode}`) }}
      </span>

      <span v-if="health" class="d-inline-flex align-center ga-1-5">
        <v-icon :icon="templateIcons[health.template]" size="14" />
        {{ t(`admin.templates.${health.template}.title`) }}
      </span>

      <span v-if="host" class="text-mono text-body-small">{{ host }}</span>
    </div>

    <!-- The services, once the user may see them. -->
    <div v-if="pills.length > 0 && summary.state !== 'signIn'" class="d-flex flex-column ga-2 pt-4 px-5">
      <span class="text-body-small text-medium-emphasis">{{ t('targets.card.services') }}</span>

      <div class="d-flex flex-wrap ga-1-5">
        <v-sheet-pill
          v-for="pill in pills"
          :key="pill.key"
          :class="pill.answered === false ? 'text-problem-text font-weight-medium' : undefined"
          :color="pill.answered === false ? 'problem-tint' : undefined"
        >
          <v-sheet-dot
            :color="pill.answered === false ? 'problem' : (pill.answered ? 'online' : 'outline')"
            height="6"
            :rounded="pill.answered === false ? 'sm' : 'circle'"
            width="6"
          />
          {{ t(`targets.services.${pill.key}`) }}
        </v-sheet-pill>
      </div>
    </div>

    <v-sheet
      v-if="summary.state === 'signIn'"
      border
      class="d-flex align-start ga-3 mt-4 mx-5 px-4 py-3-5 border-waiting-border border-opacity-100"
      color="waiting-tint"
      rounded="box"
    >
      <v-icon class="text-secondary mt-0-5" icon="mdi-lock-outline" size="18" />

      <div class="d-flex flex-column ga-0-5">
        <span class="font-weight-medium text-waiting-title">{{ t('targets.card.signInTitle') }}</span>
        <span class="text-body-compact text-waiting-body">{{ t('targets.card.signInText') }}</span>
      </div>
    </v-sheet>

    <v-sheet
      v-else-if="summary.failing.length > 0"
      class="d-flex align-start ga-2-5 mt-4 mx-5 px-3-5 py-3 text-problem-text"
      color="problem-tint"
      rounded="box"
    >
      <v-icon class="mt-0-5" icon="mdi-alert-outline" size="18" />
      <span class="text-body-compact">{{ failingText }}</span>
    </v-sheet>

    <div v-if="features.length > 0" class="d-flex flex-wrap ga-1-5 pt-3 px-5">
      <v-sheet-feature v-for="feature in features" :key="feature.key" v-tooltip="t(`capabilities.${feature.key}Hint`)">
        <v-icon :icon="feature.icon" size="14" />
        {{ t(`capabilities.${feature.key}`) }}
      </v-sheet-feature>
    </div>

    <v-spacer />

    <div class="d-flex flex-wrap align-center gc-3 gr-2 mt-5 py-3 pe-3 ps-5 border-t border-line-soft border-opacity-100">
      <span class="d-inline-flex align-center ga-2 text-body-compact text-ink-muted">
        <v-sheet-dot :color="healthDots[summary.state].color" :rounded="healthDots[summary.state].rounded" />
        <span class="font-weight-medium" :class="healthDots[summary.state].text">{{ t(`targets.state.${summary.state}`) }}</span>
        <span v-if="statusDetail" class="text-medium-emphasis">{{ statusDetail }}</span>
      </span>

      <v-spacer />

      <v-btn-outline
        v-if="summary.failing.length > 0"
        :loading="checking"
        prepend-icon="mdi-refresh"
        :text="t('targets.card.checkAgain')"
        @click="emit('check')"
      />

      <v-btn-primary
        v-if="target.authenticationState === 'required'"
        prepend-icon="mdi-key-variant"
        :text="t('targets.card.signIn')"
        :to="`/targets/${target.id}/shells`"
      />

      <v-btn-primary
        v-else
        append-icon="mdi-arrow-right"
        :text="t('landing.openViewer')"
        :to="`/targets/${target.id}/shells`"
      />
    </div>
  </v-card-infrastructure>
</template>

<script lang="ts" setup>
  import type { Infrastructure, Target, TargetHealth } from '#shared/contract'
  import type { HealthSummary } from '~/utils/target-health'
  import { accessIcons, avatarOf, failingSince, healthDots, serviceAnswered, servicePills, templateIcons } from '~/utils/target-health'

  const props = defineProps<{
    target: Target
    summary: HealthSummary
    health?: TargetHealth
    /** For administrators: the infrastructure behind the target. */
    infrastructure?: Infrastructure
    /** Whether infrastructures may be changed here (not fixed by the deployment). */
    editable?: boolean
    checking?: boolean
  }>()
  const emit = defineEmits<{ 'manage': [], 'check': [], 'edit': [], 'copy-yaml': [], 'remove': [] }>()

  const { t, d } = useI18n()
  const timeAgo = useTimeAgo()

  const avatar = computed(() => avatarOf(props.summary.state, props.target.securityMode))

  /** The address administrators know it by. */
  const host = computed(() => {
    const url = props.infrastructure?.endpoints[0]?.url
    return url ? new URL(url).host : null
  })

  const pills = computed(() => servicePills(props.health).map(pill => {
    const answers = new Set(pill.types.map(type => serviceAnswered(props.health, type)))
    return { key: pill.key, answered: answers.has(false) ? false : (answers.has(true) ? true : null) }
  }))

  /** What did not answer, and what that means for the user. */
  const failingText = computed(() => {
    const failing = props.summary.failing
    if (props.summary.state === 'down') {
      return t('targets.card.down')
    }
    const names = failing.map(endpoint => t(`targets.endpoints.${endpoint.type}`)).join(', ')
    const only = failing.length === 1 ? failing[0]!.type : null
    const effect = only && ['aasRepository', 'submodelRepository', 'conceptDescriptionRepository'].includes(only) ? only : 'other'
    return t('targets.card.partial', { endpoints: names, effect: t(`targets.card.effects.${effect}`) }, failing.length)
  })

  const features = computed(() => [
    { key: 'history', icon: 'mdi-history', on: props.target.capabilities.history },
    { key: 'changeFeed', icon: 'mdi-pulse', on: props.target.capabilities.changeFeed },
    { key: 'sharing', icon: 'mdi-account-multiple-outline', on: props.target.capabilities.sharing },
  ].filter(feature => feature.on))

  /** Response time and when it was checked; waiting for sign-in, that the services answer; for problems, since when. */
  const statusDetail = computed(() => {
    const check = props.summary.check
    if (!check) {
      return null
    }
    const ms = props.summary.latencyMs
    if (props.summary.state === 'partial' || props.summary.state === 'down') {
      const since = failingSince(props.health)
      return since ? t('targets.card.since', { time: d(new Date(since), 'time') }) : null
    }
    if (props.summary.state === 'signIn') {
      return ms === null ? null : t('targets.card.servicesAnswer', { ms })
    }
    const time = timeAgo(check.checkedAt)
    return ms === null ? t('targets.checked', { time }) : t('targets.latencyChecked', { ms, time })
  })
</script>
