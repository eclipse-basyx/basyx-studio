// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { nextTick, ref } from 'vue'

// Showing what a finding is about in a view of panels: the panel it is in
// opens, and the row it is about is marked and scrolled to.

/** The longest of `paths` that is `path` or contains it (idShortPaths). */
export function containingPath (path: string, paths: Array<string | undefined>): string | undefined {
  return paths
    .filter((entry): entry is string => Boolean(entry) && (path === entry || path.startsWith(`${entry}.`) || path.startsWith(`${entry}[`)))
    .toSorted((a, b) => b.length - a.length)[0]
}

/** The open panels (their paths), the path shown last, and `reveal` to show one. */
export function useReveal () {
  const open = ref<string[]>([])
  const shown = ref<string>()

  /** Opens `panel` and scrolls to the element marked `data-path` with `target`, or to the panel. */
  async function reveal (panel: string | undefined, target?: string) {
    if (!panel) {
      return
    }
    if (!open.value.includes(panel)) {
      open.value = [...open.value, panel]
    }
    shown.value = target ?? panel
    await nextTick()
    const element = document.querySelector(`[data-path="${CSS.escape(shown.value)}"]`)
      ?? document.querySelector(`[data-path="${CSS.escape(panel)}"]`)
    element?.scrollIntoView({ block: 'nearest' })
  }

  return { open, shown, reveal }
}
