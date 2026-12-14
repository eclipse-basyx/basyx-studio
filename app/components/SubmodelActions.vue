<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- A submodel's actions and their dialogs: the submodel page's header and
       the submodel list's row menu use them alike, the list without opening
       the submodel. -->
  <slot :actions="actions" :open="open" />

  <ShellPickerDialog
    v-if="canCreate"
    v-model="pickShellOpen"
    :exclude="owningShells.map(shell => shell.id)"
    :target-id="targetId"
    :title="t('submodels.addToShellTitle', { name: label })"
    @pick="addToShell"
  />

  <ShareDialog
    v-if="canShare"
    v-model="shareOpen"
    :label="label"
    :path="`submodels/${submodelKey}`"
    :target-id="targetId"
  />

  <v-dialog v-model="confirmDelete" max-width="480">
    <DialogCard :title="t('submodels.deleteTitle', { name: label })">
      <p class="text-body-medium mb-2">{{ t('submodels.deleteText') }}</p>

      <ProblemAlert v-if="deleteError" class="mb-2" :error="deleteError" />

      <v-progress-linear v-if="owners.isLoading.value" class="my-2" />

      <template v-else-if="owningShells.length > 0">
        <v-alert class="mb-2" density="compact" :text="t('submodels.referencedWarning', owningShells.length)" type="warning" />

        <v-sheet
          border
          class="overflow-y-auto"
          color="transparent"
          max-height="200"
          rounded="lg"
        >
          <v-list>
            <v-list-subheader>{{ t('submodels.referencingShells') }}</v-list-subheader>

            <v-list-item
              v-for="shell in owningShells"
              :key="shell.key"
              prepend-icon="$aas"
              :subtitle="shell.id"
              :title="langText(shell.displayName) ?? shell.idShort ?? shell.id"
            />
          </v-list>
        </v-sheet>

        <v-checkbox v-model="removeReferences" class="mt-2" :label="t('submodels.removeReferences', owningShells.length)" />
      </template>

      <v-alert
        v-if="owners.data.value && !owners.data.value.complete"
        class="mt-2"
        density="compact"
        :text="t('submodels.ownersIncomplete', { count: owners.data.value.scanned ?? 0 })"
        type="info"
      />

      <template #actions>
        <v-btn :text="t('common.cancel')" @click="confirmDelete = false" />
        <v-btn-primary color="error" :loading="deleting" :text="t('submodels.delete')" @click="remove" />
      </template>
    </DialogCard>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { DeleteResult, EffectiveRights, ShellSummary, SubmodelOwners, TargetCapabilities } from '#shared/contract'
  import type { HeaderAction } from '~/utils/resource-header'
  import { useQuery } from '@pinia/colada'
  import { noCapabilities } from '#shared/contract'
  import { StudioApiError } from '~/composables/useStudioApi'
  import { langText } from '~/utils/aas'

  const props = defineProps<{
    targetId: string
    submodelKey: string
    submodelId: string
    /** The submodel's title: its display name, idShort or ID. */
    label: string
    /** `Template` or `Instance`; `null` where the list does not know it. */
    kind: string | null
    /** Edit opens the submodel's form: on its page, or after opening the page. */
    edit: () => void
    /** Convert a template into an instance: on its page, or after opening the page. */
    convert: () => void
    /** A point in time is shown: nothing can be changed. */
    past?: boolean
  }>()
  const emit = defineEmits<{ deleted: [] }>()
  defineSlots<{ default: (props: { actions: HeaderAction[], open: (id: string) => void }) => unknown }>()

  const { t, te } = useI18n()
  const api = useStudioApi()
  const studioUrl = useStudioUrl()
  const invalidate = useInvalidate()
  const notifications = useNotificationsStore()
  const copies = useCopyActions()

  const target = useTarget(() => props.targetId)
  const capabilities = computed<TargetCapabilities>(() => target.data.value?.capabilities ?? noCapabilities)
  // The same queries as the submodel page's, so an open page answers them from the cache.
  const rights = useQuery({
    key: () => ['targets', props.targetId, 'submodels', props.submodelKey, 'rights'],
    query: ({ signal }) => api<EffectiveRights>(`/targets/${props.targetId}/submodels/${props.submodelKey}/rights`, { signal }),
    enabled: () => capabilities.value.sharing,
  })
  const can = (action: keyof EffectiveRights) => !capabilities.value.sharing || (rights.data.value?.[action] ?? false)
  const canEdit = computed(() => (capabilities.value.write || capabilities.value.writeStructure) && can('update') && !props.past)
  const canCreate = computed(() => capabilities.value.createResources && can('update') && !props.past)
  const canShare = computed(() => capabilities.value.sharing && can('read'))

  const pickShellOpen = ref(false)
  const shareOpen = ref(false)
  const confirmDelete = ref(false)

  // The shells that reference the submodel, read when a dialog needs them;
  // the submodel page's header reads them under the same key.
  const owners = useQuery({
    key: () => ['targets', props.targetId, 'submodels', props.submodelKey, 'shells'],
    query: ({ signal }) => api<SubmodelOwners>(`/targets/${props.targetId}/submodels/${props.submodelKey}/shells`, { signal }),
    enabled: () => pickShellOpen.value || confirmDelete.value,
  })
  const owningShells = computed<ShellSummary[]>(() => owners.data.value?.items[0]?.shells ?? [])

  const exportFormats = computed(() => [
    { value: 'aasx', title: t('shell.formats.aasx'), subtitle: '.aasx', icon: 'mdi-package-variant-closed', href: studioUrl.api(`/targets/${props.targetId}/submodels/${props.submodelKey}?content=full&format=aasx`) },
    { value: 'json', title: t('shell.formats.json'), subtitle: '.json', icon: 'mdi-code-json', href: studioUrl.api(`/targets/${props.targetId}/submodels/${props.submodelKey}?content=full&download=true`) },
    { value: 'xml', title: t('shell.formats.xml'), subtitle: '.xml', icon: 'mdi-xml', href: studioUrl.api(`/targets/${props.targetId}/submodels/${props.submodelKey}?content=full&format=xml`) },
  ])
  const copySubmodel = () => copies.copySubmodel(props.targetId, props.submodelKey, props.label)

  // By how long they stay inline in the header (H3).
  const actions = computed<HeaderAction[]>(() => [
    ...(canEdit.value ? [{ id: 'edit', title: t('submodels.edit'), icon: 'mdi-pencil-outline', rank: 1, onClick: props.edit }] : []),
    ...(canCreate.value && props.kind === 'Template' ? [{ id: 'convert', title: t('edit.convert'), icon: 'mdi-file-replace-outline', rank: 3, onClick: props.convert }] : []),
    ...(canShare.value ? [{ id: 'share', title: t('share.share'), icon: 'mdi-account-multiple-plus-outline', rank: 4, onClick: () => (shareOpen.value = true) }] : []),
    { id: 'export', title: t('shell.export'), icon: 'mdi-download', rank: 2, items: exportFormats.value },
    { id: 'copy', title: t('copies.copySubmodel'), icon: 'mdi-content-copy', rank: 4, menuOnly: true, onClick: copySubmodel },
    ...(canCreate.value ? [{ id: 'add-to-shell', title: t('submodels.addToShell'), icon: 'mdi-link-variant-plus', rank: 4, menuOnly: true, onClick: () => (pickShellOpen.value = true) }] : []),
    ...(canCreate.value && can('delete') ? [{ id: 'delete', title: t('submodels.delete'), icon: 'mdi-delete-outline', rank: 5, danger: true, onClick: openDelete }] : []),
  ])
  /** Runs an action by its ID, e.g. *Add to shell* beside the header's shells. */
  function open (id: string) {
    actions.value.find(action => action.id === id)?.onClick?.()
  }

  function problemText (error: unknown): string {
    const code = error instanceof StudioApiError ? error.code : 'internal_error'
    return te(`problem.${code}`) ? t(`problem.${code}`) : t('problem.internal_error')
  }

  async function addToShell (shell: ShellSummary) {
    try {
      await api(`/targets/${props.targetId}/shells/${shell.key}/submodel-refs`, { method: 'POST', body: { submodel: { source: 'existing', id: props.submodelId } } })
      notifications.notify({ text: t('submodels.addedToShell', { name: langText(shell.displayName) ?? shell.idShort ?? shell.id }), color: 'success' })
      await invalidate(['targets', props.targetId])
    } catch (error) {
      notifications.notify({ text: problemText(error), color: 'error' })
    }
  }

  const removeReferences = ref(true)
  const deleting = ref(false)
  const deleteError = ref<unknown>(null)

  function openDelete () {
    removeReferences.value = true
    deleteError.value = null
    confirmDelete.value = true
    void owners.refetch()
  }

  async function remove () {
    deleting.value = true
    deleteError.value = null
    try {
      const result = await api<DeleteResult>(`/targets/${props.targetId}/submodels/${props.submodelKey}`, {
        method: 'DELETE',
        // The server finds the references itself, also when the preview is loading or failed.
        query: { removeReferences: String(removeReferences.value) },
      })
      confirmDelete.value = false
      const failed = result.sync.filter(step => step.outcome === 'failed').length
      notifications.notify(failed > 0
        ? { text: t('shell.deletedSyncFailed', { name: props.label, count: failed }), color: 'warning' }
        : { text: t('submodels.deleted', { name: props.label }), color: 'success' })
      emit('deleted')
      await invalidate(['targets', props.targetId])
    } catch (error) {
      deleteError.value = error
    } finally {
      deleting.value = false
    }
  }
</script>
