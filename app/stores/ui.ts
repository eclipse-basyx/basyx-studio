// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { defineStore } from 'pinia'

/**
 * Layout and interaction state of the shell browser: the command palette and
 * the drawers. Never holds target data.
 */
export const useUiStore = defineStore('ui', () => {
  const commandOpen = ref(false)
  /** `null` lets the drawer decide by screen size. */
  const listDrawer = ref<boolean | null>(null)
  /**
   * The open app module shows a list (manifest `list`, app API 0.1.17): the
   * bar shows the list's toggle, and `listDrawer` says whether it is open.
   */
  const moduleList = ref(false)
  const detailsDrawer = ref(false)
  /** A tree row whose form the details drawer opens once it shows the row (ADR 0059). */
  const editRequest = ref<string | null>(null)
  /**
   * An action of a list's row menu that the shell's or submodel's page carries out once it is open (ADR 0059).
   * Two open packages can hold the same shell, so the request names the target too.
   */
  const pageRequest = ref<{ targetId: string, key: string, action: 'edit' | 'convert' } | null>(null)
  /** The import dialog of the current target, with a file dropped on the page if any. */
  const uploadOpen = ref(false)
  const uploadFile = shallowRef<File | null>(null)
  /** The shell whose page imports: the file's submodels are referenced from it. */
  const uploadShellKey = ref<string | null>(null)
  /** Easter egg: the arcade theme, toggled with the Konami code until the next reload. */
  const arcade = ref(false)
  /** The last undo or redo of a package (`onWorkspaceRestored`); a new object each time. */
  const restored = shallowRef<{ targetId: string } | null>(null)

  function workspaceRestored (targetId: string) {
    restored.value = { targetId }
  }

  function openUpload (file: File | null = null, shellKey: string | null = null) {
    uploadFile.value = file
    uploadShellKey.value = shellKey
    uploadOpen.value = true
  }

  return { commandOpen, listDrawer, moduleList, detailsDrawer, editRequest, pageRequest, uploadOpen, uploadFile, uploadShellKey, arcade, restored, openUpload, workspaceRestored }
})
