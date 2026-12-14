// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ResolvedTimeRange } from './timeRange'
import type { ChartSeries, HistogramData, LatestValue } from './timeseries'
import type { ThemeTokens } from '@basyx/studio-sdk'
import type { BarSeriesOption, GaugeSeriesOption, LineSeriesOption, ScatterSeriesOption } from 'echarts/charts'
import type {
  AriaComponentOption,
  DataZoomComponentOption,
  GridComponentOption,
  LegendComponentOption,
  ToolboxComponentOption,
  TooltipComponentOption,
} from 'echarts/components'
import type { ComposeOption } from 'echarts/core'
import { time } from 'echarts/core'
import { toTimeAxisRange } from './timeRange'
import { legendLabel, tooltipLabel } from './timeseries'

// ECharts options of the Time Series Data view, ported from the BaSyx
// AAS Web UI's widgets (LineChart, AreaChart, ScatterChart, Histogram,
// Gauge) and ChartHandling. The charts follow Studio's theme and locale
// instead of Vuetify's in the Web UI (ADR 0063).

export type ChartOption = ComposeOption<
  | BarSeriesOption
  | GaugeSeriesOption
  | LineSeriesOption
  | ScatterSeriesOption
  | AriaComponentOption
  | DataZoomComponentOption
  | GridComponentOption
  | LegendComponentOption
  | ToolboxComponentOption
  | TooltipComponentOption
>

export type TimeChartType = 'line' | 'area' | 'scatter'
export type Interpolation = 'smooth' | 'straight' | 'stepline'
export const INTERPOLATIONS: Interpolation[] = ['smooth', 'straight', 'stepline']

export type ChartType = TimeChartType | 'histogram' | 'gauge' | 'display'
/** The chart types in the Web UI's order. */
export const CHART_TYPES: ChartType[] = ['line', 'area', 'scatter', 'histogram', 'gauge', 'display']

export const CHART_HEIGHT = 350
export const GAUGE_HEIGHT = 280

/** Theme colours used for the series, in this order. */
const PALETTE = ['primary', 'secondary', 'success', 'info', 'warning', 'error']

/** The locales that ECharts has for Studio's locales; `echarts.ts` registers them. */
export const CHART_LOCALES = ['DE', 'EN', 'ES', 'FR', 'JA', 'NL', 'ZH'] as const

/** ECharts' locale for Studio's locale (`zh-Hans` → `ZH`, `de-saar` → `DE`). */
export function chartLocale (locale: string): string {
  const language = locale.split('-', 1)[0]!.toUpperCase()
  return CHART_LOCALES.find(name => name === language) ?? 'EN'
}

/** The series colours of Studio's theme. */
export function themeColors (theme: ThemeTokens): string[] {
  return PALETTE.flatMap(name => (theme.colors[name] ? [theme.colors[name]] : []))
}

/** A `#rgb` or `#rrggbb` colour with an opacity, as Vuetify draws borders (`on-surface` at 12 %). */
export function withOpacity (color: string | undefined, opacity: number): string | undefined {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color ?? '')?.[1]
  if (!hex) {
    return undefined
  }
  const full = hex.length === 3 ? [...hex].map(digit => digit + digit).join('') : hex
  const [red, green, blue] = [0, 2, 4].map(index => Number.parseInt(full.slice(index, index + 2), 16))
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`
}

/**
 * Colours and text of Studio's theme; the card shows through. ECharts' own
 * light or dark theme (`createChart`) supplies the rest, such as tooltips.
 */
export function themeOptions (theme: ThemeTokens): ChartOption {
  const colors = themeColors(theme)
  const textColor = theme.colors['on-surface']
  return {
    backgroundColor: 'transparent',
    aria: { enabled: true },
    ...(colors.length > 0 ? { color: colors } : {}),
    ...(textColor ? { textStyle: { color: textColor } } : {}),
  }
}

/** Axis labels in the theme's text colour, axis and grid lines in its border colour. */
export function axisTheme (theme: ThemeTokens) {
  const textColor = theme.colors['on-surface']
  const lineColor = withOpacity(textColor, 0.12)
  // An undefined colour would replace ECharts' default, so it is left out.
  const lineStyle = lineColor ? { color: lineColor } : {}
  return {
    axisLabel: textColor ? { color: textColor } : {},
    axisLine: { lineStyle },
    splitLine: { lineStyle },
  }
}

/** The surface behind the scatter markers (the Web UI's `#1E1E1E` / `#FFFFFF`). */
export function markerStroke (theme: ThemeTokens): string {
  return theme.colors.surface ?? (theme.dark ? '#1E1E1E' : '#FFFFFF')
}

export interface TimeChartInput {
  type: TimeChartType
  series: ChartSeries[]
  range: ResolvedTimeRange | null
  theme: ThemeTokens
  locale: string
  curve: Interpolation
}

/** The series of a line, area or scatter chart; tooltips show `value unit` (ChartHandling). */
function timeSeries (input: Pick<TimeChartInput, 'type' | 'series' | 'theme' | 'curve'>): Array<LineSeriesOption | ScatterSeriesOption> {
  return input.series.map(entry => {
    const common = {
      name: entry.name,
      data: entry.points,
      // The tooltip shows the value, not the time, of a point.
      encode: { x: 0, y: 1, tooltip: 1 },
      tooltip: { valueFormatter: (value: unknown) => tooltipLabel(value, entry.unit) },
    }
    return input.type === 'scatter'
      ? {
          ...common,
          type: 'scatter',
          symbolSize: 8,
          itemStyle: { borderColor: markerStroke(input.theme), borderWidth: 1 },
          // Draws series of more than 2000 points in batches.
          large: true,
        }
      : {
          ...common,
          type: 'line',
          smooth: input.curve === 'smooth',
          step: input.curve === 'stepline' ? 'end' : false,
          lineStyle: { width: 3 },
          ...(input.type === 'area' ? { areaStyle: { opacity: 0.25 } } : {}),
          showSymbol: false,
          sampling: 'lttb',
        }
  })
}

/** Line, area and scatter chart: the options of the Web UI's LineChart, AreaChart and ScatterChart. */
export function timeChartOptions (input: TimeChartInput): ChartOption {
  const theme = themeOptions(input.theme)
  const axis = axisTheme(input.theme)
  const locale = chartLocale(input.locale)
  const hasLegend = input.series.length > 1
  return {
    ...theme,
    // Axis labels stay inside these margins; the bottom leaves room for the legend.
    grid: { left: 8, right: 24, top: 16, bottom: hasLegend ? 40 : 8, outerBoundsMode: 'same' },
    legend: {
      // The legend has a text colour of its own in ECharts' themes: the theme's text colour.
      textStyle: axis.axisLabel,
      show: hasLegend,
      bottom: 0,
      icon: 'circle',
      itemGap: 16,
      formatter: (name: string) => legendLabel(name, input.series.find(entry => entry.name === name)?.unit ?? ''),
    },
    tooltip: { trigger: 'axis' },
    // Drawn at zero size: it only provides the box zoom that the view's
    // toolbar switches on. A toolbox with `show: false` never creates it.
    // The sandboxed frame cannot download files, so there is no save button.
    toolbox: { show: true, itemSize: 0, showTitle: false, feature: { dataZoom: { xAxisIndex: 0, yAxisIndex: false } } },
    // Filtering the data outside the viewport rescales the y-axis to the visible values.
    dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'filter', zoomOnMouseWheel: false, moveOnMouseWheel: false, moveOnMouseMove: false }],
    xAxis: {
      ...axis,
      type: 'time',
      ...toTimeAxisRange(input.range),
      splitNumber: 10,
      splitLine: { show: false },
      axisLabel: {
        ...axis.axisLabel,
        hideOverlap: true,
        formatter: {
          year: '{yyyy}',
          month: '{MMM} \'{yy}',
          day: '{dd} {MMM}',
          hour: '{HH}:{mm}',
          minute: '{HH}:{mm}',
          second: '{HH}:{mm}:{ss}',
          millisecond: '{HH}:{mm}:{ss}.{SSS}',
        },
      },
      // The tooltip's heading.
      axisPointer: { label: { formatter: ({ value }) => time.format(value as number, '{dd} {MMM} {yyyy} {HH}:{mm}:{ss}', false, locale) } },
    },
    yAxis: {
      ...axis,
      type: 'value',
      scale: true,
      axisLabel: { ...axis.axisLabel, formatter: (value: number) => String(Number(value.toFixed(2))) },
    },
    series: timeSeries(input),
  }
}

/** The zoom window of a time chart, in percent and in axis values. */
export interface ZoomWindow { start?: number, end?: number, startValue?: number, endValue?: number }

/** The window of a `datazoom` event: box zoom sends it in `batch`, the other ways on the event. */
export function zoomEventWindow (event: unknown): ZoomWindow {
  return ((event as { batch?: ZoomWindow[] }).batch?.[0] ?? event) as ZoomWindow
}

/** Whether a window shows less than the whole axis. */
export function isZoomed (window: ZoomWindow): boolean {
  return !(window.start === 0 && window.end === 100)
}

/** The window `factor` times as wide around the same center, kept within 0–100 %. */
export function scaledZoomWindow (start: number, end: number, factor: number): { start: number, end: number } {
  const center = (start + end) / 2
  const halfSpan = Math.min(50, ((end - start) * factor) / 2)
  const scaledStart = Math.min(Math.max(center - halfSpan, 0), 100 - 2 * halfSpan)
  return { start: scaledStart, end: scaledStart + 2 * halfSpan }
}

export interface HistogramInput {
  data: HistogramData
  series: ChartSeries[]
  stacked: boolean
  theme: ThemeTokens
}

/** The Web UI's Histogram: a bar per bin, optionally stacked. */
export function histogramOptions (input: HistogramInput): ChartOption {
  const axis = axisTheme(input.theme)
  return {
    ...themeOptions(input.theme),
    grid: { left: 8, right: 24, top: 24, bottom: 8, outerBoundsMode: 'same' },
    tooltip: { trigger: 'axis' },
    xAxis: { ...axis, type: 'category', data: input.data.categories },
    yAxis: { ...axis, type: 'value' },
    series: input.data.histograms.map((histogram, index) => ({
      name: input.series[index]?.name ?? '',
      type: 'bar',
      stack: input.stacked ? 'total' : undefined,
      itemStyle: { borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: 'top', formatter: ({ value }) => (value ? String(value) : '') },
      data: histogram,
    })),
  }
}

/** The Web UI's Gauge: a 280° arc per series with its latest value; the track has the colour of Studio's borders. */
export function gaugeOptions (item: LatestValue, theme: ThemeTokens): ChartOption {
  const track = withOpacity(theme.colors['on-surface'], 0.12)
  return {
    ...themeOptions(theme),
    series: [{
      type: 'gauge',
      // ECharts counts angles counterclockwise from three o'clock: -140° to 140° from twelve o'clock.
      startAngle: 230,
      endAngle: -50,
      min: 0,
      max: 100,
      radius: '90%',
      progress: { show: true, width: 32 },
      axisLine: { lineStyle: { width: 32, ...(track ? { color: [[1, track]] } : {}) } },
      pointer: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { show: false },
      title: { show: false },
      detail: { show: false },
      data: [{ value: item.value, name: item.name }],
    }],
  }
}
