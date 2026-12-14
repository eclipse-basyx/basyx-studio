// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// ECharts' locale files have no declarations; `echarts.ts` registers them.
declare module 'echarts/i18n/*-obj.js' {
  import type { registerLocale } from 'echarts/core'

  const locale: Parameters<typeof registerLocale>[1]
  export default locale
}
