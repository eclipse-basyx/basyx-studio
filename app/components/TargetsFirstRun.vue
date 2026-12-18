<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- Nothing connected yet: the ways Studio reaches shells, each a tile with one action. -->
  <v-sheet class="d-flex flex-column align-center ga-10 pt-10 mx-auto text-center" color="transparent" max-width="960" width="100%">
    <!-- A small, empty landscape: Studio waiting for its first link. -->
    <svg
      aria-hidden="true"
      height="120"
      viewBox="0 0 320 120"
      width="320"
    >
      <g
        class="text-outline-strong"
        fill="none"
        stroke="currentColor"
        stroke-dasharray="4 6"
        stroke-linecap="round"
        stroke-width="1.5"
      >
        <path d="M160 60 C 120 60, 100 24, 52 24" />
        <path d="M160 60 C 200 60, 220 24, 268 24" />
        <path d="M160 60 C 120 60, 100 96, 52 96" />
        <path d="M160 60 C 200 60, 220 96, 268 96" />
      </g>

      <g v-for="box in boxes" :key="box.x + '-' + box.y">
        <rect
          :class="box.fill"
          fill="currentColor"
          height="28"
          rx="8"
          width="64"
          :x="box.x"
          :y="box.y"
        />

        <rect
          :class="box.stroke"
          fill="none"
          height="28"
          rx="8"
          stroke="currentColor"
          stroke-dasharray="3 3"
          width="64"
          :x="box.x"
          :y="box.y"
        />
      </g>

      <rect
        class="text-primary"
        fill="currentColor"
        height="44"
        rx="12"
        width="88"
        x="116"
        y="38"
      />

      <text
        class="text-on-primary"
        fill="currentColor"
        font-size="13"
        font-weight="500"
        text-anchor="middle"
        x="160"
        y="65"
      >Studio</text>
    </svg>

    <v-sheet class="d-flex flex-column align-center ga-3" color="transparent" max-width="640">
      <h1 class="text-headline-intro my-0">{{ t('targets.firstRun.title') }}</h1>
      <p class="text-body-lead text-ink-muted mb-0">{{ t('targets.firstRun.text') }}</p>
    </v-sheet>

    <v-row class="w-100 text-start" :gap="16">
      <v-col v-for="tile in tiles" :key="tile.key" cols="12" :md="12 / tiles.length">
        <v-card
          ref="actions"
          class="d-flex flex-column ga-3 h-100 w-100 pa-6 text-start border-opacity-100"
          :class="tile.key === 'connect' ? 'border-accent-border' : 'border-line'"
          :color="tile.key === 'connect' ? 'surface-accent-subtle' : undefined"
          :disabled="tile.key === 'open' && opening"
          rounded="dialog"
          :tag="tile.to ? undefined : 'button'"
          :to="tile.to"
          :type="tile.to ? undefined : 'button'"
          @click="tile.click?.()"
        >
          <v-sheet
            class="d-flex align-center justify-center"
            :class="tile.text"
            :color="tile.color"
            height="48"
            rounded="tile"
            width="48"
          >
            <v-icon :icon="tile.icon" size="24" />
          </v-sheet>

          <span class="text-title-tile">{{ t(`targets.firstRun.${tile.key}`) }}</span>
          <span class="text-ink-muted">{{ t(`targets.firstRun.${tile.key}Text`) }}</span>

          <span class="d-inline-flex align-center ga-1-5 mt-auto text-primary-strong font-weight-medium">
            {{ t(`targets.firstRun.${tile.key}Action`) }}
            <v-icon icon="mdi-arrow-right" size="16" />
          </span>
        </v-card>
      </v-col>
    </v-row>

    <v-btn-outline
      v-if="canOpen"
      :loading="opening"
      prepend-icon="mdi-file-plus-outline"
      :text="t('workspace.new')"
      @click="emit('create')"
    />

    <p v-if="canAdd" class="text-body-compact text-medium-emphasis mb-0">
      {{ t('targets.firstRun.moving') }}
      <v-btn-link :text="t('targets.firstRun.importAction')" @click="emit('import')" />.
    </p>

    <p v-else-if="!canOpen" class="text-body-compact text-medium-emphasis mb-0">{{ t('home.noTargetsUser') }}</p>
  </v-sheet>
</template>

<script lang="ts" setup>
  const props = defineProps<{
    /** Infrastructures may be added (administrators, unless the deployment fixes them). */
    canAdd: boolean
    /** Local AASX packages can be opened (desktop). */
    canOpen: boolean
    opening?: boolean
  }>()
  const emit = defineEmits<{ add: [], open: [], create: [], import: [] }>()

  const actions = useTemplateRef<{ $el: HTMLElement }[]>('actions')
  defineExpose({ focus: () => actions.value?.[0]?.$el.focus() })

  const { t } = useI18n()
  const session = useSessionStore()

  const tiles = computed(() => [
    ...(props.canAdd ? [{ key: 'connect', icon: 'mdi-server-outline', color: 'primary', text: undefined, to: undefined, click: () => emit('add') }] : []),
    ...(props.canOpen ? [{ key: 'open', icon: 'mdi-package-variant-closed', color: 'secondary-tint', text: 'text-secondary', to: undefined, click: () => emit('open') }] : []),
    // The Docker page runs on the desktop only.
    ...(session.isDesktop ? [{ key: 'docker', icon: 'mdi-layers-outline', color: 'neutral-tint', text: 'text-ink-muted', to: '/docker', click: undefined }] : []),
  ])

  /** The illustration's empty places: three in grey, one (a package) in orange. */
  const boxes = [
    { x: 20, y: 10, fill: 'text-surface', stroke: 'text-outline-faint' },
    { x: 236, y: 10, fill: 'text-surface', stroke: 'text-outline-faint' },
    { x: 20, y: 82, fill: 'text-surface', stroke: 'text-outline-faint' },
    { x: 236, y: 82, fill: 'text-secondary-tint', stroke: 'text-secondary-border' },
  ]
</script>
