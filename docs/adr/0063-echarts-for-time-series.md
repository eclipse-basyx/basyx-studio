<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0063: ECharts for the Time Series Data view

- Status: Proposed
- Date: 2026-12-14
- Deciders: BaSyx Studio maintainers
- Supersedes: [ADR 0041](0041-apexcharts-for-time-series.md)
- Requirements: PROD-001, ARCH-002, ARCH-005

## Context

ADR 0041 chose ApexCharts for the charts of the bundled *Time Series Data*
app. ApexCharts 8, which the app used, is dual licensed: a community
license with conditions, or a commercial license. It is not open source,
so Eclipse BaSyx cannot ship it. The BaSyx AAS Web UI, whose plugin the
app ports, replaces ApexCharts with Apache ECharts as well.

## Decision

- The app uses **ECharts 6.1** (Apache-2.0; its dependencies zrender are
  BSD-3-Clause and tslib 0BSD) through `echarts/core`, and registers only
  what it draws: line, scatter, bar and gauge series, the grid, legend,
  tooltip, data zoom and toolbox components, the canvas renderer, and the
  SVG renderer for saved charts.
- It stays a dependency of `apps/time-series` only, not of Studio.
- The charts follow Studio's theme, as the Web UI's follow Vuetify's: the
  app builds and registers an ECharts theme from Studio's theme tokens
  with the page's font, text in on-surface at high emphasis, muted axes,
  split lines in the border colour, Studio's theme colours for the series
  (primary first, so gauges are primary), legend dots and point markers
  with a border in the surface colour. ECharts takes theme and locale
  only when a chart is created (its `setTheme` keeps only the first
  `setOption`), so the app creates a chart again when Studio's theme or
  locale changes and keeps a zoomed viewport.
- The charts use ECharts' own locales: DE, ES, FR, JA and NL are
  registered, EN and ZH are built in, and `zh-Hans` maps to ZH. All seven
  of Studio's locales are covered; any other language falls back to EN.
- The chart's tools sit in the header row of the chart card, next to the
  chart type and wrapping on narrow widths, with Studio's texts: the
  interpolation (smooth, straight, steps) of line and area charts and
  box zoom or pan as toggles, zoom in, zoom out and reset as a group, and
  a download menu. Box zoom is ECharts' toolbox feature; the toolbox is
  drawn at zero size, because a hidden toolbox does not create it.
  Zooming out to the whole axis resets the zoom, so the axis follows the
  range that auto refresh moved meanwhile.
- Tooltips look like Studio's dialogs: a header strip with the time (or
  the bin), then a row per series with its name and value. The HTML is
  built from Vuetify's classes, as the app's CSS applies in the chart, and
  the title, names and values, which come from the AAS, are escaped
  (`format.encodeHTML`). Scatter charts show the point under the cursor,
  line and area charts every series at that time.
- ECharts' aria component is not used: each chart's element has its own
  role and translated label (for example "Line chart of Temperature,
  Humidity"), which screen readers would otherwise read twice.
- Only numbers reach the series: ECharts reads an object in series data as
  the options of its point, tooltip formatters with HTML included, so
  other values become gaps.
- The download menu saves the time charts and the histogram as CSV
  (RFC 4180 with a byte order mark, a row per time and a column per
  series, empty cells for gaps, text that a spreadsheet would run as a
  formula prefixed with `'`) or as SVG, rendered from the chart's options
  by a second chart with the SVG renderer, on the surface colour. The
  sandboxed frame cannot download, so the app saves through
  `studio.ui.saveFile` (permission `studio.ui.saveFiles`, app API 0.1.14),
  which takes text only, up to 1 MiB, after a click. PNG, which the Web UI
  also offers, is binary and so left out; a larger file shows an error.
- ECharts draws on a canvas. Its tooltip is HTML with `style` attributes,
  which the app frames' CSP allows (`style-src 'unsafe-inline'`,
  ADR 0017). It injects no stylesheet, needs no `eval`, workers or `blob:`
  URLs, so neither the CSP nor the manifest's sandbox changes. ApexCharts
  drew SVG and injected a stylesheet.

## Consequences

- The app package carries about 220 KB (gzip) of ECharts with the
  registered parts, more than the about 150 KB of ApexCharts (ADR 0041).
- The charts look slightly different from the ApexCharts ones.
- The app needs Studio app API 0.1.14 or later (`studioApi`). As a bundled app,
  it holds every permission its manifest declares; Studio updates it when
  its package changes, and frames opened before the update keep the old
  permissions until they are reloaded.
- A zoomed time chart filters the data to the window (`filterMode:
  'filter'`), so the y-axis follows what is visible. Lines therefore end
  at the last point inside the window instead of running to its edges as
  in ApexCharts, and a window between two samples shows little or
  nothing. Keeping the nearest point on each side would fix that, if
  users need it.
- ECharts, zrender and tslib need Eclipse IP review, as the libraries of
  ADR 0034, ADR 0039 and ADR 0050 did.
- Apps still bring their own chart library (ADR 0051, E3).

## Alternatives considered

- **An older ApexCharts release under MIT:** would stay on a line that
  gets no further fixes, and the Web UI no longer uses ApexCharts.
- **Chart.js:** smaller, but time axes need a date adapter and zoom and
  pan a plugin, and the Web UI's charts would no longer match.
- **uPlot:** small and fast for time series, but no histogram or gauge.
