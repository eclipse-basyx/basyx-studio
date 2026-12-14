<template>
  <!-- The Web UI's LineChart, AreaChart and ScatterChart in one component.
       The view sets the interpolation of line and area charts. -->
  <div>
    <div class="d-flex justify-end ga-2 mb-2">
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
        <v-btn
          v-tooltip="t('chart.zoomIn')"
          :aria-label="t('chart.zoomIn')"
          data-test="zoom-in"
          icon="mdi-magnify-plus-outline"
          @click="zoomBy(0.5)"
        />

        <v-btn
          v-tooltip="t('chart.zoomOut')"
          :aria-label="t('chart.zoomOut')"
          data-test="zoom-out"
          icon="mdi-magnify-minus-outline"
          @click="zoomBy(2)"
        />

        <v-btn
          v-tooltip="t('chart.resetZoom')"
          :aria-label="t('chart.resetZoom')"
          data-test="reset-zoom"
          icon="mdi-restore"
          @click="resetZoom"
        />
      </v-btn-group>
    </div>

    <div ref="container" data-test="time-chart" />
  </div>
</template>

<script lang="ts" setup>
  import type { Interpolation, TimeChartType } from '../chartOptions'
  import type { ChartHandle } from '../echarts'
  import type { ResolvedTimeRange } from '../timeRange'
  import type { ChartSeries } from '../timeseries'
  import type { ThemeTokens } from '@basyx/studio-sdk'
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { CHART_HEIGHT, timeChartOptions } from '../chartOptions'
  import { createChart } from '../echarts'
  import { useI18n } from '../i18n'
  import { toTimeAxisRange } from '../timeRange'

  type CursorMode = 'zoom' | 'pan'
  interface ZoomWindow { start?: number, end?: number, startValue?: number, endValue?: number }

  const props = defineProps<{
    type: TimeChartType
    series: ChartSeries[]
    range: ResolvedTimeRange | null
    theme: ThemeTokens
    locale: string
    /** Changes when a different time range is committed: the viewport is reset (Web UI). */
    viewportResetKey: string
    /** Line and area charts. */
    curve: Interpolation
  }>()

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
    handle.chart.setOption(timeChartOptions(props))
    // Zoom, pan and box zoom of the user, so a refresh keeps the viewport (Web UI).
    handle.chart.on('datazoom', event => {
      const zoom = ((event as { batch?: ZoomWindow[] }).batch?.[0] ?? event) as ZoomWindow
      isViewportZoomed = !(zoom.start === 0 && zoom.end === 100)
    })
    applyCursorMode()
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
    const center = (current.start + current.end) / 2
    const halfSpan = Math.min(50, ((current.end - current.start) * factor) / 2)
    const start = Math.min(Math.max(center - halfSpan, 0), 100 - 2 * halfSpan)
    handle?.chart.dispatchAction({ type: 'dataZoom', start, end: start + 2 * halfSpan })
  }

  function resetZoom (): void {
    handle?.chart.setOption({ xAxis: toTimeAxisRange(props.range) })
    handle?.chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
  }

  onMounted(render)

  onBeforeUnmount(() => {
    handle?.dispose()
    handle = null
  })

  watch(cursorMode, applyCursorMode)

  // New data replaces the series and their legend; a zoomed or panned viewport stays.
  watch([() => props.series, () => props.curve], () => {
    if (!handle) {
      render()
      return
    }
    const { grid, legend, series } = timeChartOptions(props)
    keepViewport(() => handle?.chart.setOption({ grid, legend, series }, { replaceMerge: ['series'] }))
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
