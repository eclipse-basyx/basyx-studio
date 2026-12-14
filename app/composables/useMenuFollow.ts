// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Ref } from 'vue'

interface FollowedMenu {
  activatorEl?: HTMLElement
  updateLocation?: (event?: Event) => void
}

/**
 * Keeps an open menu at its activator while the activator still moves, as
 * in a header that is collapsing or expanding (ResourceHeader): Vuetify
 * places a menu when it opens and when it or its activator resize, not
 * when the activator only moves. Follows it until it stood still for a few
 * frames, at most a second.
 */
export function useMenuFollow (menu: () => FollowedMenu | null | undefined, open: Ref<boolean>) {
  watch(open, opened => {
    if (!opened) {
      return
    }
    let last = ''
    let still = 0
    const until = performance.now() + 1000
    const step = () => {
      const instance = menu()
      const box = instance?.activatorEl?.getBoundingClientRect()
      const position = box ? `${box.left},${box.top}` : ''
      if (position === last) {
        still++
      } else {
        still = 0
        last = position
        instance?.updateLocation?.()
      }
      if (open.value && still < 5 && performance.now() < until) {
        requestAnimationFrame(step)
      }
    }
    requestAnimationFrame(step)
  })
}
