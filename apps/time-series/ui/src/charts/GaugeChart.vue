<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- The Web UI's Gauge: one radial bar per value with its latest point. -->
  <v-row justify="center">
    <v-col
      v-for="(item, index) in items"
      :key="item.key"
      cols="12"
      md="6"
      xl="4"
    >
      <div
        :aria-label="accessibleLabel(item)"
        class="text-center"
        data-test="gauge"
        role="group"
      >
        <div :ref="element => setChartElement(element, index)" />
        <div class="text-title-medium">{{ item.name }}</div>

        <div class="text-headline-small text-primary">{{ tooltipLabel(item.value, item.unit) }}</div>
      </div>
    </v-col>
  </v-row>
</template>

<script lang="ts" setup>
  import type { ChartHandle } from '../echarts'
  import type { ChartSeries, LatestValue } from '../timeseries'
  import type { ThemeTokens } from '@basyx/studio-sdk'
  import type { ComponentPublicInstance } from 'vue'
  import { computed, nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
  import { GAUGE_HEIGHT, gaugeOptions } from '../chartOptions'
  import { createChart } from '../echarts'
  import { latestValues, tooltipLabel } from '../timeseries'

  const props = defineProps<{
    series: ChartSeries[]
    theme: ThemeTokens
    locale: string
  }>()

  const items = computed(() => latestValues(props.series))

  const chartElements: Array<HTMLElement | null> = []
  const charts: ChartHandle[] = []

  function setChartElement (element: Element | ComponentPublicInstance | null, index: number): void {
    chartElements[index] = element instanceof HTMLElement ? element : null
  }

  function destroyCharts (): void {
    for (const chart of charts.splice(0)) {
      chart.dispose()
    }
  }

  function renderCharts (): void {
    destroyCharts()
    for (const [index, item] of items.value.entries()) {
      const element = chartElements[index]
      if (element) {
        const chart = createChart(element, props.theme, props.locale, GAUGE_HEIGHT)
        chart.chart.setOption(gaugeOptions(item, props.theme))
        charts.push(chart)
      }
    }
  }

  function accessibleLabel (item: LatestValue): string {
    return `${item.name}: ${tooltipLabel(item.value, item.unit)}`
  }

  onMounted(renderCharts)

  onBeforeUnmount(destroyCharts)

  watch(items, async () => {
    await nextTick()
    renderCharts()
  })

  // ECharts sets theme and locale only when it creates a chart.
  watch([() => JSON.stringify(props.theme), () => props.locale], renderCharts)
</script>
