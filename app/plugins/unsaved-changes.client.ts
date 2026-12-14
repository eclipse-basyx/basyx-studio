// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Asks before the user leaves a page with unsaved changes (ADR 0060): an
// app's frame on the page loses them, so Studio's leave dialog offers to
// save them first. Closing or reloading the window asks the browser's own
// question, also for Studio's own drafts, which live only in this window
// (ADR 0006); the desktop app asks it in a dialog of its own
// (electron/main.ts).
export default defineNuxtPlugin({
  name: 'studio:unsaved-changes',
  setup () {
    const router = useRouter()
    const unsaved = useUnsavedStore()
    const drafts = useDraftStore()
    const fileDrafts = useFileDraftStore()

    // Only about what the navigation drops: a frame the page keeps stays.
    router.beforeEach(async (to, from) => {
      const lost = unsaved.lost(from, to)
      return lost.length === 0 || await unsaved.ask(lost)
    })

    window.addEventListener('beforeunload', event => {
      const studioDrafts = Object.keys(drafts.drafts).length + Object.keys(fileDrafts.drafts).length
      if (unsaved.pending.length > 0 || studioDrafts > 0) {
        event.preventDefault()
      }
    })
  },
})
