// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ThemeTokens } from '@basyx/studio-sdk'
import type { ECharts } from 'echarts/core'
import { BarChart, GaugeChart, LineChart, ScatterChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  ToolboxComponent,
  TooltipComponent,
} from 'echarts/components'
import { init, registerLocale, use } from 'echarts/core'
import de from 'echarts/i18n/langDE-obj.js'
import es from 'echarts/i18n/langES-obj.js'
import fr from 'echarts/i18n/langFR-obj.js'
import ja from 'echarts/i18n/langJA-obj.js'
import nl from 'echarts/i18n/langNL-obj.js'
import { CanvasRenderer } from 'echarts/renderers'
import { chartLocale } from './chartOptions'

// Only what the charts use, so the app's bundle stays small (ADR 0063).
use([
  BarChart,
  GaugeChart,
  LineChart,
  ScatterChart,
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  ToolboxComponent,
  TooltipComponent,
  CanvasRenderer,
])

// ECharts brings EN and ZH; the other locales of Studio (CHART_LOCALES).
for (const [name, locale] of Object.entries({ DE: de, ES: es, FR: fr, JA: ja, NL: nl })) {
  registerLocale(name, locale)
}

export interface ChartHandle {
  chart: ECharts
  dispose: () => void
}

/**
 * A chart in `element`, as wide as the element. ECharts sets theme and
 * locale only here, and `setTheme` keeps only the first `setOption`, so
 * the components create a new chart when Studio's theme or locale changes.
 */
export function createChart (element: HTMLElement, theme: ThemeTokens, locale: string, height: number): ChartHandle {
  const chart = init(element, theme.dark ? 'dark' : undefined, { locale: chartLocale(locale), height })
  // ECharts does not follow the size of its element by itself.
  const observer = new ResizeObserver(() => chart.resize())
  observer.observe(element)
  return {
    chart,
    dispose: () => {
      observer.disconnect()
      chart.dispose()
    },
  }
}
