// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// A click in an app's frame never reaches Studio's page, so a menu open over
// the frame (Vuetify's click-outside) stayed open. When the window loses the
// focus to a frame, the page's body gets a click instead: not the frame
// element, whose containers may handle clicks. Menus close on it; dialogs do
// not, as they close only on a click on their scrim.
export default defineNuxtPlugin({
  name: 'studio:frame-clicks',
  setup () {
    window.addEventListener('blur', () => {
      // The frame is the active element once the blur is over.
      setTimeout(() => {
        if (document.activeElement instanceof HTMLIFrameElement) {
          for (const type of ['mousedown', 'click']) {
            document.body.dispatchEvent(new MouseEvent(type, { bubbles: true }))
          }
        }
      }, 0)
    })
  },
})
