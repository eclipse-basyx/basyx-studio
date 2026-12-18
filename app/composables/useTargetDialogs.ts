// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Infrastructure, Target } from '#shared/contract'
import type { useTargetChecks } from './useTargetChecks'

type DialogTargets = Pick<ReturnType<typeof useTargetChecks>, 'live' | 'refresh' | 'actionErrors'>

/** Manage the Targets page's dialogs and restore focus when their triggers disappear. */
export function useTargetDialogs ({ live, refresh, actionErrors }: DialogTargets) {
  const api = useStudioApi()
  const addOpen = ref(false)
  const importOpen = ref(false)
  const editOpen = ref(false)
  const editing = ref<Infrastructure | null>(null)
  const drawerOpen = ref(false)
  const managedId = ref<string | null>(null)
  const managed = computed(() => live.value.find(({ target }) => target.id === managedId.value) ?? null)
  const confirmRemove = ref<Target | null>(null)
  const removing = ref(false)
  let drawerTrigger: HTMLElement | undefined

  const addButton = useTemplateRef<{ $el: HTMLElement }>('addButton')
  const moreMenu = useTemplateRef<{ activatorEl?: HTMLElement }>('moreMenu')
  const dialogTrigger = shallowRef<{ id?: string, button: HTMLElement }>()
  // Keep the row's focus target mounted while its dialog or drawer is open.
  function keepActions (id: string) {
    return dialogTrigger.value?.id === id || (drawerOpen.value && managedId.value === id)
  }

  function rememberTrigger (id?: string, trigger?: HTMLElement) {
    const button = trigger ?? document.activeElement
    if (button instanceof HTMLElement) {
      dialogTrigger.value = { id, button }
    }
  }

  function startSetup (action: 'add' | 'import') {
    // First-run actions have no toolbar. Fall back to the focused button.
    rememberTrigger(undefined, action === 'add' ? addButton.value?.$el : moreMenu.value?.activatorEl)
    if (action === 'add') {
      addOpen.value = true
    } else {
      importOpen.value = true
    }
  }

  // Until a dialog takes focus, Escape can still come from its trigger.
  function drawerEscape () {
    if (editOpen.value) {
      editOpen.value = false
    } else if (confirmRemove.value) {
      if (!removing.value) {
        confirmRemove.value = null
      }
    } else {
      drawerOpen.value = false
    }
  }

  const firstRun = useTemplateRef<{ focus: () => void }>('firstRun')
  const targetSearch = useTemplateRef<{ focus: () => void }>('targetSearch')

  function restoreFocus (button?: HTMLElement) {
    if (button?.isConnected) {
      button.focus({ preventScroll: true })
    } else if (targetSearch.value) {
      targetSearch.value.focus()
    } else if (firstRun.value) {
      firstRun.value.focus()
    } else {
      addButton.value?.$el.focus()
    }
  }

  function restoreDialogFocus () {
    // When setup switches to YAML import, keep the original trigger.
    if (!addOpen.value && !importOpen.value && !editOpen.value && !confirmRemove.value) {
      restoreFocus(dialogTrigger.value?.button)
      dialogTrigger.value = undefined
    }
  }

  async function refreshAfterDialog () {
    const button = dialogTrigger.value?.button
    await refresh()
    // A delayed refresh can remove the button after focus has returned.
    if (button && !button.isConnected && document.activeElement === document.body) {
      restoreFocus()
    }
  }

  // Another administrator can remove the open target during a check.
  // Wait for its trigger to leave the page before restoring focus.
  watch(managed, item => {
    if (!item) {
      drawerOpen.value = false
    }
  }, { flush: 'post' })

  watch(drawerOpen, active => {
    if (!active) {
      if (managedId.value) {
        actionErrors.delete(managedId.value)
      }
      restoreFocus(drawerTrigger)
      drawerTrigger = undefined
    }
  })

  function manage (target: Target, trigger?: HTMLElement) {
    drawerTrigger = trigger
    managedId.value = target.id
    drawerOpen.value = true
  }

  function askRemove (target: Target, trigger?: HTMLElement) {
    rememberTrigger(target.id, trigger)
    confirmRemove.value = target
  }

  function edit (infrastructure: Infrastructure | undefined, trigger?: HTMLElement) {
    if (infrastructure) {
      rememberTrigger(infrastructure.id, trigger)
      editing.value = infrastructure
      editOpen.value = true
    }
  }

  async function remove () {
    const target = confirmRemove.value
    if (!target || removing.value) {
      return
    }
    removing.value = true
    actionErrors.delete(target.id)
    try {
      await api(`/infrastructures/${target.id}`, { method: 'DELETE' })
      drawerOpen.value = false
      await refresh()
    } catch (error) {
      actionErrors.set(target.id, error)
    } finally {
      removing.value = false
      confirmRemove.value = null
    }
  }

  return {
    addOpen, importOpen, startSetup,
    drawerOpen, managed, manage, drawerEscape,
    editOpen, editing, edit, confirmRemove, removing, askRemove, remove,
    keepActions, restoreDialogFocus, refreshAfterDialog,
  }
}
