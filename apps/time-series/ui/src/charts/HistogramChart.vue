<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The Web UI's Histogram; the view sets the bins and stacking. -->
  <div ref="container" data-test="histogram-chart" />
</template>

<script lang="ts" setup>
  import type { ChartHandle } from '../echarts'
  import type { ChartSeries } from '../timeseries'
  import type { ThemeTokens } from '@basyx/studio-sdk'
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { CHART_HEIGHT, histogramOptions } from '../chartOptions'
  import { createChart } from '../echarts'
  import { histogramData } from '../timeseries'

  const props = defineProps<{
    series: ChartSeries[]
    theme: ThemeTokens
    locale: string
    bins: number
    stacked: boolean
  }>()

  const container = ref<HTMLElement | null>(null)

  let handle: ChartHandle | null = null

  function render (): void {
    handle?.dispose()
    handle = null
    if (container.value) {
      handle = createChart(container.value, props.theme, props.locale, CHART_HEIGHT)
      update()
    }
  }

  function update (): void {
    const data = histogramData(props.series, props.bins)
    if (data.histograms.length === 0) {
      return
    }
    handle?.chart.setOption(histogramOptions({ data, series: props.series, stacked: props.stacked, theme: props.theme }), { replaceMerge: ['series'] })
  }

  onMounted(render)

  onBeforeUnmount(() => {
    handle?.dispose()
    handle = null
  })

  watch([() => props.series, () => props.bins, () => props.stacked], update)

  // ECharts sets theme and locale only when it creates a chart.
  watch([() => JSON.stringify(props.theme), () => props.locale], render)
</script>
