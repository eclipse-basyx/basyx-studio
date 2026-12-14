// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { closeMenusOnBlur } from '@basyx/studio-sdk'

// A click in an app's frame never reaches Studio's page, so a menu open over
// the frame (Vuetify's click-outside) stayed open. When the window loses the
// focus to a frame and a menu is on top, the page's body gets a click
// instead; menus close on it, dialogs do not (`closeMenusOnBlur` in
// @basyx/studio-sdk). Apps do the same for a click in Studio's page (the app
// kit's mountApp).
export default defineNuxtPlugin({
  name: 'studio:frame-clicks',
  setup () {
    closeMenusOnBlur(() => document.activeElement instanceof HTMLIFrameElement)
  },
})
