// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ThemeTokens } from '@basyx/studio-sdk'
import type { ECharts, EChartsCoreOption } from 'echarts/core'
import { BarChart, GaugeChart, LineChart, ScatterChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  ToolboxComponent,
  TooltipComponent,
} from 'echarts/components'
import { init, registerLocale, registerTheme, use } from 'echarts/core'
import de from 'echarts/i18n/langDE-obj.js'
import es from 'echarts/i18n/langES-obj.js'
import fr from 'echarts/i18n/langFR-obj.js'
import ja from 'echarts/i18n/langJA-obj.js'
import nl from 'echarts/i18n/langNL-obj.js'
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers'
import { chartLocale, chartTheme, surfaceColor } from './chartOptions'

// Only what the charts use, so the app's bundle stays small (ADR 0063).
// No aria: each chart's element has its own role and label, which screen
// readers would otherwise read twice. The SVG renderer only saves charts.
use([
  BarChart,
  GaugeChart,
  LineChart,
  ScatterChart,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  ToolboxComponent,
  TooltipComponent,
  CanvasRenderer,
  SVGRenderer,
])

// ECharts brings EN and ZH; the other locales of Studio (CHART_LOCALES).
for (const [name, locale] of Object.entries({ DE: de, ES: es, FR: fr, JA: ja, NL: nl })) {
  registerLocale(name, locale)
}

/** The name of Studio's theme in ECharts; `registerChartTheme` replaces it before a chart is created. */
const THEME = 'studio'

/** Registers Studio's theme with the page's font for the charts created next. */
export function registerChartTheme (theme: ThemeTokens, fontFamily: string): void {
  registerTheme(THEME, chartTheme(theme, fontFamily))
}

/**
 * The options of a chart as SVG, on `background`, without the toolbox:
 * the visible charts draw on a canvas, so a second chart renders them.
 */
export function chartSvg (option: EChartsCoreOption, size: { width: number, height: number, locale: string }, background: string): string {
  const chart = init(null, THEME, { renderer: 'svg', ssr: true, width: size.width, height: size.height, locale: chartLocale(size.locale) })
  try {
    chart.setOption({ ...option, backgroundColor: background, animation: false, toolbox: { show: false } })
    return chart.renderToSVGString()
  } finally {
    chart.dispose()
  }
}

export interface ChartHandle {
  chart: ECharts
  /** The chart as it is shown, zoom included, as SVG on Studio's surface. */
  svg: () => string
  dispose: () => void
}

/**
 * A chart in `element`, as wide as the element. ECharts sets theme and
 * locale only here, and `setTheme` keeps only the first `setOption`, so
 * the components create a new chart when Studio's theme or locale changes.
 */
export function createChart (element: HTMLElement, theme: ThemeTokens, locale: string, height: number): ChartHandle {
  registerChartTheme(theme, getComputedStyle(element).fontFamily)
  const chart = init(element, THEME, { locale: chartLocale(locale), height })
  // ECharts does not follow the size of its element by itself.
  const observer = new ResizeObserver(() => chart.resize())
  observer.observe(element)
  return {
    chart,
    svg: () => chartSvg(chart.getOption(), { width: chart.getWidth(), height: chart.getHeight(), locale }, surfaceColor(theme)),
    dispose: () => {
      observer.disconnect()
      chart.dispose()
    },
  }
}
