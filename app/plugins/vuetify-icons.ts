// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { aasIconPaths, aasSmallIconPath, annotatedRelationshipIconPath, cdIconPath, cdSmallIconPath, sidebarIconPath, sidebarOpenIconPath, smIconPath, smSmallIconPath } from '~/utils/icons'

// Studio's own icons as Vuetify aliases: `$aas` for shells, as in the BaSyx
// AAS Web UI, `$sm` for submodels and `$cd` for concept descriptions, each
// with a version without letters for sizes below 20 px (`$aasSmall`, …), and
// `$annotatedRelationship` for that element type, and `$sidebar` and
// `$sidebarOpen` for the side list's toggle.
// Registered before Vuetify is created.
export default defineNuxtPlugin({
  name: 'studio:vuetify-icons',
  order: 24.6,
  setup (nuxtApp) {
    nuxtApp.hook('vuetify:before-create', ({ vuetifyOptions }) => {
      vuetifyOptions.icons = {
        ...vuetifyOptions.icons,
        aliases: {
          ...vuetifyOptions.icons?.aliases,
          aas: aasIconPaths,
          sm: smIconPath,
          cd: cdIconPath,
          aasSmall: aasSmallIconPath,
          smSmall: smSmallIconPath,
          cdSmall: cdSmallIconPath,
          annotatedRelationship: annotatedRelationshipIconPath,
          sidebar: sidebarIconPath,
          sidebarOpen: sidebarOpenIconPath,
        },
      }
    })
  },
})
