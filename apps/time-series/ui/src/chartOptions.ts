// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ResolvedTimeRange } from './timeRange'
import type { ChartSeries, HistogramData, LatestValue } from './timeseries'
import type { ThemeTokens } from '@basyx/studio-sdk'
import type { BarSeriesOption, GaugeSeriesOption, LineSeriesOption, ScatterSeriesOption } from 'echarts/charts'
import type {
  DataZoomComponentOption,
  GridComponentOption,
  LegendComponentOption,
  ToolboxComponentOption,
  TooltipComponentOption,
} from 'echarts/components'
import type { ComposeOption } from 'echarts/core'
import { format, time } from 'echarts/core'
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

/** A `#rgb` or `#rrggbb` colour with an opacity, as Vuetify draws borders (`on-surface` at 12 %); other colours stay as they are. */
export function withOpacity (color: string, opacity: number): string {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color)?.[1]
  if (!hex) {
    return color
  }
  const full = hex.length === 3 ? [...hex].map(digit => digit + digit).join('') : hex
  const [red, green, blue] = [0, 2, 4].map(index => Number.parseInt(full.slice(index, index + 2), 16))
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`
}

/** The surface of Studio's cards (the Web UI's `#1E1E1E` / `#FFFFFF`). */
export function surfaceColor (theme: ThemeTokens): string {
  return theme.colors.surface ?? (theme.dark ? '#1E1E1E' : '#FFFFFF')
}

/** Vuetify's high and medium text emphasis; Studio sends its colours, not these theme variables. */
const EMPHASIS = { light: { high: 0.87, medium: 0.6 }, dark: { high: 1, medium: 0.7 } }

/**
 * The ECharts theme of Studio's theme (the Web UI's `registerVuetifyTheme`):
 * the page's font, text in on-surface at high emphasis, muted axes, split
 * lines in the border colour, Studio's colours for the series (the first,
 * primary, also fills the gauges), dots with a border in the surface colour
 * and a tooltip that looks like Studio's dialogs. The card shows through.
 */
export function chartTheme (theme: ThemeTokens, fontFamily: string): Record<string, unknown> {
  const onSurface = theme.colors['on-surface'] ?? (theme.dark ? '#FFFFFF' : '#000000')
  const emphasis = EMPHASIS[theme.dark ? 'dark' : 'light']
  const text = withOpacity(onSurface, emphasis.high)
  const muted = withOpacity(onSurface, emphasis.medium)
  const border = withOpacity(onSurface, 0.12)
  const surface = surfaceColor(theme)
  const colors = themeColors(theme)
  // zrender writes the font into SVG attributes unescaped, so double quotes would break SVG files.
  const font = fontFamily.replaceAll('"', '\'')
  // Dots keep apart where they overlap.
  const dotStyle = { borderColor: surface, borderWidth: 1.5 }
  const axis = {
    axisLine: { lineStyle: { color: muted } },
    axisTick: { lineStyle: { color: muted } },
    axisLabel: { color: muted },
    splitLine: { lineStyle: { color: border } },
  }
  return {
    darkMode: theme.dark,
    ...(colors.length > 0 ? { color: colors } : {}),
    backgroundColor: 'transparent',
    textStyle: { fontFamily: font, color: text },
    legend: { textStyle: { color: text }, itemWidth: 12, itemHeight: 12, itemGap: 16 },
    // Bordered and rounded like Studio's dialogs; `tooltipHtml` draws the header strip and rows.
    tooltip: {
      backgroundColor: surface,
      borderColor: border,
      borderWidth: 1,
      borderRadius: 8,
      padding: 0,
      shadowBlur: 8,
      shadowOffsetX: 0,
      shadowOffsetY: 4,
      shadowColor: 'rgba(0, 0, 0, 0.2)',
      // Keeps the header strip inside the rounded corners.
      className: 'overflow-hidden',
      textStyle: { color: text, fontFamily: font, fontSize: 13 },
      axisPointer: { lineStyle: { color: muted }, crossStyle: { color: muted } },
    },
    categoryAxis: axis,
    valueAxis: axis,
    timeAxis: axis,
    line: { symbol: 'circle', symbolSize: 8, itemStyle: dotStyle },
    scatter: { symbol: 'circle', itemStyle: dotStyle },
    bar: { label: { color: muted } },
    gauge: { axisLine: { lineStyle: { color: [[1, border]] } } },
  }
}

export interface TooltipRow {
  /** ECharts' coloured dot of the series, already HTML. */
  marker: string
  label: string
  value: string
}

/**
 * Tooltip content like Studio's dialogs: a header strip, then a row per
 * series with its name and value, from Vuetify's classes (the app's CSS
 * applies in the chart). Title, labels and values come from the AAS, so
 * they are escaped.
 */
export function tooltipHtml (title: string, rows: TooltipRow[]): string {
  const header = `<div class="bg-card-header border-b px-3 py-1 font-weight-medium">${format.encodeHTML(title)}</div>`
  const cells = rows.map(row => `<div class="d-flex justify-space-between ga-4"><span>${row.marker}${format.encodeHTML(row.label)}</span><b>${format.encodeHTML(row.value)}</b></div>`)
  return `${header}<div class="px-3 pt-1 pb-2">${cells.join('')}</div>`
}

/** What ECharts passes a tooltip formatter for a point. */
interface TooltipParam {
  marker: string
  name: string
  seriesName: string
  seriesIndex: number
  value: unknown
}

function tooltipParams (params: unknown): TooltipParam[] {
  return (Array.isArray(params) ? params : [params]) as TooltipParam[]
}

export interface TimeChartInput {
  type: TimeChartType
  series: ChartSeries[]
  range: ResolvedTimeRange | null
  locale: string
  curve: Interpolation
}

/** The series of a line, area or scatter chart. */
function timeSeries (input: Pick<TimeChartInput, 'type' | 'series' | 'curve'>): Array<LineSeriesOption | ScatterSeriesOption> {
  return input.series.map(entry => input.type === 'scatter'
    ? {
        name: entry.name,
        data: entry.points,
        type: 'scatter',
        symbolSize: 8,
        // Draws series of more than 2000 points in batches.
        large: true,
      }
    : {
        name: entry.name,
        data: entry.points,
        type: 'line',
        smooth: input.curve === 'smooth',
        step: input.curve === 'stepline' ? 'end' : false,
        lineStyle: { width: 3 },
        ...(input.type === 'area' ? { areaStyle: { opacity: 0.25 } } : {}),
        showSymbol: false,
        sampling: 'lttb',
      })
}

/** The tooltip of a time chart: the time, then `value unit` of each series (ChartHandling); gaps are left out. */
function timeTooltip (params: unknown, series: ChartSeries[], locale: string): string {
  const items = tooltipParams(params)
  const rows = items.flatMap(item => {
    const [, value] = item.value as [number, number | null]
    return value === null ? [] : [{ marker: item.marker, label: item.seriesName, value: tooltipLabel(value, series[item.seriesIndex]?.unit ?? '') }]
  })
  if (rows.length === 0) {
    return ''
  }
  const [timestamp] = items[0]!.value as [number]
  return tooltipHtml(time.format(timestamp, '{dd} {MMM} {yyyy} {HH}:{mm}:{ss}', false, locale), rows)
}

/** Line, area and scatter chart: the options of the Web UI's LineChart, AreaChart and ScatterChart. */
export function timeChartOptions (input: TimeChartInput): ChartOption {
  const locale = chartLocale(input.locale)
  const hasLegend = input.series.length > 1
  return {
    // Axis labels stay inside these margins; the bottom leaves room for the legend.
    grid: { left: 8, right: 24, top: 16, bottom: hasLegend ? 40 : 8, outerBoundsMode: 'same' },
    legend: {
      show: hasLegend,
      bottom: 0,
      icon: 'circle',
      formatter: (name: string) => legendLabel(name, input.series.find(entry => entry.name === name)?.unit ?? ''),
    },
    // One point of a scatter chart, as in ApexCharts; every series at the time of a line.
    tooltip: { trigger: input.type === 'scatter' ? 'item' : 'axis', formatter: params => timeTooltip(params, input.series, locale) },
    // Drawn at zero size: it only provides the box zoom that the view's
    // toolbar switches on. A toolbox with `show: false` never creates it.
    toolbox: { show: true, itemSize: 0, showTitle: false, feature: { dataZoom: { xAxisIndex: 0, yAxisIndex: false } } },
    // Filtering the data outside the viewport rescales the y-axis to the visible values.
    dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'filter', zoomOnMouseWheel: false, moveOnMouseWheel: false, moveOnMouseMove: false }],
    xAxis: {
      type: 'time',
      ...toTimeAxisRange(input.range),
      splitNumber: 10,
      splitLine: { show: false },
      axisLabel: {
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
    },
    yAxis: {
      type: 'value',
      scale: true,
      axisLabel: { formatter: (value: number) => String(Number(value.toFixed(2))) },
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
}

/** The Web UI's Histogram: a bar per bin, optionally stacked. */
export function histogramOptions (input: HistogramInput): ChartOption {
  return {
    grid: { left: 8, right: 24, top: 24, bottom: 8, outerBoundsMode: 'same' },
    tooltip: {
      trigger: 'axis',
      formatter: params => {
        const items = tooltipParams(params)
        return tooltipHtml(items[0]?.name ?? '', items.map(item => ({ marker: item.marker, label: item.seriesName, value: String(item.value) })))
      },
    },
    xAxis: { type: 'category', data: input.data.categories },
    yAxis: { type: 'value' },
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

/** The Web UI's Gauge: a 280° arc per series with its latest value; the theme colours the arc and its track. */
export function gaugeOptions (item: LatestValue): ChartOption {
  return {
    series: [{
      type: 'gauge',
      // ECharts counts angles counterclockwise from three o'clock: -140° to 140° from twelve o'clock.
      startAngle: 230,
      endAngle: -50,
      min: 0,
      max: 100,
      radius: '90%',
      progress: { show: true, width: 32 },
      axisLine: { lineStyle: { width: 32 } },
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
