<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The Web UI's LineChart, AreaChart and ScatterChart in one component.
       Its tools go into the header row of the view's chart card. -->
  <Teleport defer to="#chart-tools">
    <v-btn-toggle
      v-if="type !== 'scatter'"
      v-model="curve"
      :aria-label="t('chart.interpolation')"
      data-test="interpolation"
      mandatory
    >
      <v-btn-toggle-icon
        v-for="option in INTERPOLATIONS"
        :key="option"
        v-tooltip="t(`interpolation.${option}`)"
        :aria-label="t(`interpolation.${option}`)"
        :data-test="`interpolation-${option}`"
        :icon="CURVE_ICONS[option]"
        :value="option"
      />
    </v-btn-toggle>

    <v-btn-toggle v-model="cursorMode" :aria-label="t('chart.cursor')" mandatory>
      <v-btn-toggle-icon
        v-tooltip="t('chart.zoomSelection')"
        :aria-label="t('chart.zoomSelection')"
        data-test="zoom-selection"
        icon="mdi-selection-drag"
        value="zoom"
      />

      <v-btn-toggle-icon
        v-tooltip="t('chart.pan')"
        :aria-label="t('chart.pan')"
        data-test="pan"
        icon="mdi-hand-back-left-outline"
        value="pan"
      />
    </v-btn-toggle>

    <v-btn-group>
      <v-btn-group-icon
        v-tooltip="t('chart.zoomIn')"
        :aria-label="t('chart.zoomIn')"
        data-test="zoom-in"
        icon="mdi-magnify-plus-outline"
        @click="zoomBy(0.5)"
      />

      <v-btn-group-icon
        v-tooltip="t('chart.zoomOut')"
        :aria-label="t('chart.zoomOut')"
        data-test="zoom-out"
        icon="mdi-magnify-minus-outline"
        @click="zoomBy(2)"
      />

      <v-btn-group-icon
        v-tooltip="t('chart.resetZoom')"
        :aria-label="t('chart.resetZoom')"
        data-test="reset-zoom"
        icon="mdi-restore"
        @click="resetZoom"
      />
    </v-btn-group>

    <ChartDownloadMenu
      :csv="csv"
      :name="`${type}-chart`"
      :svg="svg"
      @save="emit('save', $event)"
    />
  </Teleport>

  <div
    ref="container"
    :aria-label="t('chart.label', { type: t(`chartType.${type}`), names: series.map(entry => entry.name).join(', ') })"
    data-test="time-chart"
    role="application"
  />
</template>

<script lang="ts" setup>
  import type { Interpolation, TimeChartType, ZoomWindow } from '../chartOptions'
  import type { ChartHandle } from '../echarts'
  import type { ResolvedTimeRange } from '../timeRange'
  import type { ChartSeries } from '../timeseries'
  import type { Methods, ThemeTokens } from '@basyx/studio-sdk'
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { CHART_HEIGHT, INTERPOLATIONS, isZoomed, scaledZoomWindow, timeChartOptions, zoomEventWindow } from '../chartOptions'
  import { createChart } from '../echarts'
  import { useI18n } from '../i18n'
  import { toTimeAxisRange } from '../timeRange'
  import { seriesCsv } from '../timeseries'
  import ChartDownloadMenu from './ChartDownloadMenu.vue'

  type CursorMode = 'zoom' | 'pan'

  const props = defineProps<{
    type: TimeChartType
    series: ChartSeries[]
    range: ResolvedTimeRange | null
    theme: ThemeTokens
    locale: string
    /** Changes when a different time range is committed: the viewport is reset (Web UI). */
    viewportResetKey: string
  }>()

  /** Line and area charts. */
  const curve = defineModel<Interpolation>('curve', { required: true })

  const emit = defineEmits<{
    save: [file: Methods['studio.ui.saveFile']['params']]
  }>()

  const CURVE_ICONS: Record<Interpolation, string> = {
    smooth: 'mdi-chart-bell-curve',
    straight: 'mdi-vector-polyline',
    stepline: 'mdi-stairs',
  }

  const { t } = useI18n()

  const container = ref<HTMLElement | null>(null)
  const cursorMode = ref<CursorMode>('zoom')

  let handle: ChartHandle | null = null
  let isViewportZoomed = false
  let lastViewportResetKey = props.viewportResetKey

  function zoomWindow (): ZoomWindow | undefined {
    return (handle?.chart.getOption().dataZoom as ZoomWindow[] | undefined)?.[0]
  }

  /** Puts a zoomed or panned viewport back after the chart or its data was replaced. */
  function keepViewport (replace: () => void): void {
    const viewport = isViewportZoomed ? zoomWindow() : undefined
    replace()
    if (viewport) {
      handle?.chart.dispatchAction({ type: 'dataZoom', startValue: viewport.startValue, endValue: viewport.endValue })
    }
  }

  function render (): void {
    handle?.dispose()
    handle = null
    isViewportZoomed = false
    if (!container.value) {
      return
    }
    handle = createChart(container.value, props.theme, props.locale, CHART_HEIGHT)
    handle.chart.setOption(timeChartOptions({ ...props, curve: curve.value }))
    // Zoom, pan and box zoom of the user, so a refresh keeps the viewport (Web UI).
    handle.chart.on('datazoom', event => {
      isViewportZoomed = isZoomed(zoomEventWindow(event))
    })
    applyCursorMode()
  }

  function csv (): string {
    return seriesCsv(props.series, t('csv.time'))
  }

  function svg (): string {
    return handle?.svg() ?? ''
  }

  function applyCursorMode (): void {
    const chart = handle?.chart
    chart?.dispatchAction({ type: 'takeGlobalCursor', key: 'dataZoomSelect', dataZoomSelectActive: cursorMode.value === 'zoom' })
    chart?.setOption({ dataZoom: [{ moveOnMouseMove: cursorMode.value === 'pan' }] })
  }

  function zoomBy (factor: number): void {
    const current = zoomWindow()
    if (!current || current.start === undefined || current.end === undefined) {
      return
    }
    const next = scaledZoomWindow(current.start, current.end, factor)
    // Back at the whole axis, it catches up with the range that auto refresh moved meanwhile.
    if (!isZoomed(next)) {
      resetZoom()
      return
    }
    handle?.chart.dispatchAction({ type: 'dataZoom', ...next })
  }

  function resetZoom (): void {
    handle?.chart.setOption({ xAxis: toTimeAxisRange(props.range) })
    handle?.chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
    isViewportZoomed = false
  }

  onMounted(render)

  onBeforeUnmount(() => {
    handle?.dispose()
    handle = null
  })

  watch(cursorMode, applyCursorMode)

  // New data replaces the series and their legend; a zoomed or panned viewport stays.
  watch([() => props.series, curve], () => {
    if (!handle) {
      render()
      return
    }
    const { grid, legend, tooltip, series } = timeChartOptions({ ...props, curve: curve.value })
    keepViewport(() => handle?.chart.setOption({ grid, legend, tooltip, series }, { replaceMerge: ['series'] }))
  })

  // A refresh keeps the user's zoom; a newly committed range resets it (Web UI).
  watch([() => props.range, () => props.viewportResetKey], () => {
    const shouldResetViewport = props.viewportResetKey !== lastViewportResetKey
    lastViewportResetKey = props.viewportResetKey
    if (shouldResetViewport || !isViewportZoomed) {
      resetZoom()
    }
  })

  // ECharts sets theme and locale only when it creates a chart.
  watch([() => JSON.stringify(props.theme), () => props.locale], () => keepViewport(render))
</script>
