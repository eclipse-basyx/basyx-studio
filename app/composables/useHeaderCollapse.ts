// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { computed, ref } from 'vue'

/**
 * Whether a page's header is slim, one line with its tabs (ADR 0060). Each
 * view keeps its own state, so switching tabs changes the header only where
 * the two views differ, and then animated (ResourceHeader). A view that
 * fills the height (a full-page app, the JSON) starts collapsed; the others
 * collapse once their content scrolls down and expand when it scrolls up
 * near its top, so the header unfolds while the content still moves, in
 * one motion with it rather than after it has stopped. The
 * header's toggle sets the open view's state, and it stays until the page
 * is left; in a scrolling view, until its content is back at the top, so
 * the next small scroll does not undo it. Studio's scrolling views share
 * one content area, so they share one state.
 */
export function useHeaderCollapse (view: () => string, fills: () => boolean) {
  const states = ref<Record<string, boolean>>({})
  /** Set with the toggle: scrolling leaves it alone. */
  const chosen = new Set<string>()
  const key = computed(() => fills() ? view() : 'scrolling')

  const collapsed = computed(() => states.value[key.value] ?? fills())
  /** The content's last scroll position, for the direction. */
  let last = 0

  /** For the scroll event of the content below the header. */
  function onScroll (event: Event) {
    const content = event.target as HTMLElement
    // Opening a view that fills the height resets the scroll position.
    if (fills()) {
      return
    }
    const top = content.scrollTop
    const up = top < last
    last = top
    if (top <= 0) {
      states.value[key.value] = false
      chosen.delete(key.value)
    } else if (chosen.has(key.value)) {
      return
    } else if (up) {
      // Not where the content only moved up as it ends: collapsing gave it
      // the header's height, and expanding again would start a loop.
      const atEnd = top >= content.scrollHeight - content.clientHeight - 1
      if (top < expandRoom && !atEnd) {
        states.value[key.value] = false
      }
    } else if (top > 24 && content.scrollHeight - content.clientHeight > collapseRoom) {
      // Collapsing gives the content the header's height: only where it
      // stays scrollable without it, as it would expand again at once.
      states.value[key.value] = true
    }
  }

  function toggle () {
    states.value[key.value] = !collapsed.value
    chosen.add(key.value)
  }

  return { collapsed, onScroll, toggle }
}

/** More than the height the header gives back when it collapses (its upper 96 px). */
const collapseRoom = 120
/** The height the header gives back: scrolling up within it expands the header. */
const expandRoom = 96
