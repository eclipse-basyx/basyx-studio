<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- A shell's actions and their dialogs: the shell page's header and the
       shell list's row menu use them alike, the list without opening the shell. -->
  <slot :actions="actions" :open="open" />

  <AssetQrDialog v-if="globalAssetId" v-model="qrOpen" :content="globalAssetId" :file-name="idShort ?? 'asset'" />

  <ShareDialog
    v-if="canShare"
    v-model="shareOpen"
    :label="label"
    :path="`shells/${shellKey}`"
    :target-id="targetId"
  />

  <InstanceDialog
    v-if="canEdit && assetKind === 'Type'"
    v-model="instanceOpen"
    :name="label"
    :shell-key="shellKey"
    :target-id="targetId"
    @created="onInstanceCreated"
  />

  <v-dialog v-model="confirmDelete" max-width="420">
    <DialogCard :title="t('shell.deleteTitle')">
      <p class="text-body-medium mb-2">{{ t('shell.deleteText', { name: label }) }}</p>

      <ProblemAlert v-if="deleteError" class="mb-2" :error="deleteError" />

      <v-progress-linear v-if="refs.isLoading.value" class="my-2" />

      <template v-else-if="deletableRefs.length > 0">
        <v-checkbox v-model="alsoDeleteSubmodels" :label="t('shell.alsoDeleteSubmodels', deletableRefs.length)" />

        <v-expand-transition>
          <v-sheet
            v-if="alsoDeleteSubmodels"
            border
            class="overflow-y-auto"
            color="transparent"
            max-height="200"
            rounded="lg"
          >
            <v-list>
              <v-list-subheader>{{ t('shell.affectedSubmodels') }}</v-list-subheader>

              <v-list-item
                v-for="submodelRef in deletableRefs"
                :key="submodelRef.key"
                prepend-icon="$sm"
                :subtitle="submodelRef.submodelId"
                :title="submodelRef.idShort ?? submodelRef.submodelId"
              />
            </v-list>
          </v-sheet>
        </v-expand-transition>

        <v-alert
          v-if="alsoDeleteSubmodels"
          class="mt-3"
          density="compact"
          :text="t('shell.sharedWarning')"
          type="warning"
        />
      </template>

      <template #actions>
        <v-btn :text="t('common.cancel')" @click="confirmDelete = false" />
        <v-btn-primary color="error" :loading="deleting" :text="t('shell.delete')" @click="remove" />
      </template>
    </DialogCard>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { DeleteResult, EffectiveRights, ShellCreateResult, SubmodelRef, TargetCapabilities } from '#shared/contract'
  import type { HeaderAction } from '~/utils/resource-header'
  import { useQuery, useQueryCache } from '@pinia/colada'
  import { noCapabilities } from '#shared/contract'
  import { submodelCan } from '~/utils/rights'

  const props = defineProps<{
    targetId: string
    shellKey: string
    /** The shell's title: its display name, idShort or ID. */
    label: string
    idShort: string | null
    assetKind: string | null
    globalAssetId: string | null
    /** Edit opens the shell's form: on its page, or after opening the page. */
    edit: () => void
    /** A point in time is shown: nothing can be changed. */
    past?: boolean
  }>()
  const emit = defineEmits<{ deleted: [] }>()
  defineSlots<{ default: (props: { actions: HeaderAction[], open: (id: string) => void }) => unknown }>()

  const { t } = useI18n()
  const api = useStudioApi()
  const router = useRouter()
  const studioUrl = useStudioUrl()
  const invalidate = useInvalidate()
  const queryCache = useQueryCache()
  const notifications = useNotificationsStore()
  const copies = useCopyActions()

  const target = useTarget(() => props.targetId)
  const capabilities = computed<TargetCapabilities>(() => target.data.value?.capabilities ?? noCapabilities)
  // The same queries as the shell page's, so an open page answers them from the cache.
  const rights = useQuery({
    key: () => ['targets', props.targetId, 'shells', props.shellKey, 'rights'],
    query: ({ signal }) => api<EffectiveRights>(`/targets/${props.targetId}/shells/${props.shellKey}/rights`, { signal }),
    enabled: () => capabilities.value.sharing,
  })
  const can = (action: keyof EffectiveRights) => !capabilities.value.sharing || (rights.data.value?.[action] ?? false)
  const canEdit = computed(() => capabilities.value.createResources && can('update') && !props.past)
  const canDelete = computed(() => capabilities.value.deleteShells && can('delete') && !props.past)
  const canShare = computed(() => capabilities.value.sharing && can('read'))

  const qrOpen = ref(false)
  const shareOpen = ref(false)
  const instanceOpen = ref(false)
  const confirmDelete = ref(false)

  const exportFormats = computed(() => [
    { value: 'aasx', title: t('shell.formats.aasx'), subtitle: '.aasx', icon: 'mdi-package-variant-closed' },
    { value: 'json', title: t('shell.formats.json'), subtitle: '.json', icon: 'mdi-code-json' },
    { value: 'xml', title: t('shell.formats.xml'), subtitle: '.xml', icon: 'mdi-xml' },
  ])
  const copyShell = () => copies.copyShell(props.targetId, props.shellKey, props.label)

  // By how long they stay inline in the header (H3): Edit first, then Export.
  const actions = computed<HeaderAction[]>(() => [
    ...(canEdit.value ? [{ id: 'edit', title: t('shell.edit'), icon: 'mdi-pencil-outline', rank: 1, onClick: props.edit }] : []),
    ...(canEdit.value && props.assetKind === 'Type' ? [{ id: 'instance', title: t('instance.create'), icon: 'mdi-content-copy', rank: 3, onClick: () => (instanceOpen.value = true) }] : []),
    ...(canShare.value ? [{ id: 'share', title: t('share.share'), icon: 'mdi-account-multiple-plus-outline', rank: 4, onClick: () => (shareOpen.value = true) }] : []),
    ...(capabilities.value.export
      ? [{
        id: 'export',
        title: t('shell.export'),
        icon: 'mdi-download',
        rank: 2,
        items: exportFormats.value.map(format => ({ ...format, href: studioUrl.api(`/targets/${props.targetId}/shells/${props.shellKey}/export?format=${format.value}`) })),
      }]
      : []),
    { id: 'copy', title: t('copies.copyShell'), icon: 'mdi-content-copy', rank: 5, menuOnly: true, onClick: copyShell },
    ...(props.globalAssetId ? [{ id: 'qr', title: t('qr.showShort'), icon: 'mdi-qrcode', rank: 5, narrowOnly: true, onClick: () => (qrOpen.value = true) }] : []),
    ...(canDelete.value ? [{ id: 'delete', title: t('shell.delete'), icon: 'mdi-delete-outline', rank: 6, danger: true, onClick: openDelete }] : []),
  ])
  /** Runs an action by its ID, e.g. the QR code from the header's button. */
  function open (id: string) {
    actions.value.find(action => action.id === id)?.onClick?.()
  }

  async function onInstanceCreated (result: ShellCreateResult) {
    await queryCache.invalidateQueries({ key: ['targets', props.targetId] })
    notifications.notify({ text: t('instance.created', { name: result.shell.idShort ?? result.shell.id }), color: 'success' })
    await router.push(`/targets/${props.targetId}/shells/${result.shell.key}`)
  }

  // Deleting: the submodels the user may delete can go with the shell; the
  // server keeps the others. Read when the dialog opens.
  const refs = useQuery({
    key: () => ['targets', props.targetId, 'shells', props.shellKey, 'submodel-refs'],
    query: ({ signal }) => api<{ items: SubmodelRef[] }>(`/targets/${props.targetId}/shells/${props.shellKey}/submodel-refs`, { signal }),
    enabled: () => confirmDelete.value,
  })
  const rightsKeys = computed(() => (refs.data.value?.items ?? []).filter(ref => ref.status === 'available').map(ref => ref.key))
  // The tree's query (useElementTree): an open page has the answer already.
  const submodelRights = useQuery({
    key: () => ['targets', props.targetId, 'submodel-rights', ...rightsKeys.value],
    query: async ({ signal }) => Object.fromEntries(await Promise.all(rightsKeys.value.map(async key =>
      [key, await api<EffectiveRights>(`/targets/${props.targetId}/submodels/${key}/rights`, { signal }).catch(() => null)] as const))),
    enabled: () => confirmDelete.value && capabilities.value.sharing && rightsKeys.value.length > 0,
  })
  const deletableRefs = computed(() => (refs.data.value?.items ?? [])
    .filter(ref => submodelCan(capabilities.value.sharing, submodelRights.data.value, ref.key, 'delete')))
  const alsoDeleteSubmodels = ref(false)
  const deleting = ref(false)
  const deleteError = ref<unknown>(null)

  function openDelete () {
    alsoDeleteSubmodels.value = false
    deleteError.value = null
    confirmDelete.value = true
  }

  async function remove () {
    deleting.value = true
    deleteError.value = null
    try {
      const result = await api<DeleteResult>(`/targets/${props.targetId}/shells/${props.shellKey}`, { method: 'DELETE', query: { deleteSubmodels: String(alsoDeleteSubmodels.value) } })
      confirmDelete.value = false
      const failed = result.sync.filter(step => step.outcome === 'failed').length
      notifications.notify(failed > 0
        ? { text: t('shell.deletedSyncFailed', { name: props.label, count: failed }), color: 'warning' }
        : { text: t('shell.deleted', { name: props.label }), color: 'success' })
      emit('deleted')
      await invalidate(['targets', props.targetId, 'shells'], ['targets', props.targetId])
    } catch (error) {
      deleteError.value = error
    } finally {
      deleting.value = false
    }
  }
</script>
