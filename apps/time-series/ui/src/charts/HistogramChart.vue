<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The Web UI's Histogram; the view sets the bins and stacking. Its
       download goes into the header row of the view's chart card. -->
  <Teleport defer to="#chart-tools">
    <ChartDownloadMenu :csv="csv" name="histogram" :svg="svg" @save="emit('save', $event)" />
  </Teleport>

  <div
    ref="container"
    :aria-label="t('chart.label', { type: t('chartType.histogram'), names: series.map(entry => entry.name).join(', ') })"
    data-test="histogram-chart"
    role="img"
  />
</template>

<script lang="ts" setup>
  import type { ChartHandle } from '../echarts'
  import type { ChartSeries } from '../timeseries'
  import type { Methods, ThemeTokens } from '@basyx/studio-sdk'
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { CHART_HEIGHT, histogramOptions } from '../chartOptions'
  import { createChart } from '../echarts'
  import { useI18n } from '../i18n'
  import { histogramCsv, histogramData } from '../timeseries'
  import ChartDownloadMenu from './ChartDownloadMenu.vue'

  const props = defineProps<{
    series: ChartSeries[]
    theme: ThemeTokens
    locale: string
    bins: number
    stacked: boolean
  }>()

  const emit = defineEmits<{
    save: [file: Methods['studio.ui.saveFile']['params']]
  }>()

  const { t } = useI18n()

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
    handle?.chart.setOption(histogramOptions({ data, series: props.series, stacked: props.stacked }), { replaceMerge: ['series'] })
  }

  function csv (): string {
    return histogramCsv(histogramData(props.series, props.bins), props.series, t('csv.bin'))
  }

  function svg (): string {
    return handle?.svg() ?? ''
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
