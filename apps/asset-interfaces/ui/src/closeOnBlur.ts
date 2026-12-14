// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Ref } from 'vue'
import { onBeforeUnmount, onMounted } from 'vue'

// A menu in a view closes when the user clicks elsewhere in Studio. The
// view runs in a frame of its own, and a click on Studio's page outside the
// frame never reaches the frame's document, so Vuetify cannot see it as a
// click outside the menu. The frame's window loses focus instead: close then.

export function closeOnBlur (open: Ref<boolean>): void {
  const close = () => {
    open.value = false
  }
  onMounted(() => window.addEventListener('blur', close))
  onBeforeUnmount(() => window.removeEventListener('blur', close))
}
