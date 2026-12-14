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
  tooltip, data zoom, toolbox and aria components, and the canvas renderer.
- It stays a dependency of `apps/time-series` only, not of Studio.
- The charts follow Studio's theme: ECharts' light or dark theme by
  Studio's mode, with Studio's palette, text and border colours in the
  options. ECharts takes theme and locale only when a chart is created
  (its `setTheme` keeps only the first `setOption`), so the app creates a
  chart again when Studio's theme or locale changes and keeps a zoomed
  viewport.
- The charts use ECharts' own locales: DE, ES, FR, JA and NL are
  registered, EN and ZH are built in, and `zh-Hans` maps to ZH. All seven
  of Studio's locales are covered; any other language falls back to EN.
- Zoom and pan come from a Vuetify toolbar with Studio's texts: box zoom
  or pan as a toggle, zoom in, zoom out and reset. Box zoom is ECharts'
  toolbox feature; the toolbox is drawn at zero size, because a hidden
  toolbox does not create it. There is no download button, as the
  sandboxed frame cannot download files.
- ECharts draws on a canvas. Its tooltip is HTML with `style` attributes,
  which the app frames' CSP allows (`style-src 'unsafe-inline'`,
  ADR 0017). It injects no stylesheet, needs no `eval`, workers or `blob:`
  URLs, so neither the CSP nor the manifest's sandbox changes. ApexCharts
  drew SVG and injected a stylesheet.

## Consequences

- The app package carries about 220 KB (gzip) of ECharts with the
  registered parts, more than the about 150 KB of ApexCharts (ADR 0041).
- The charts look slightly different from the ApexCharts ones; tooltips
  of all time charts, scatter included, show the values of every series
  at the hovered time.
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
