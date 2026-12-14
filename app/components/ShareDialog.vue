<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-dialog v-model="open" max-width="720" scrollable>
    <DialogCard :title="t('share.title', { name: label })">
      <p class="text-body-medium text-medium-emphasis mt-0 mb-2">{{ t('share.subtitle') }}</p>

      <div v-if="document" class="d-flex align-center flex-wrap ga-2 mb-4">
        <span class="text-body-small text-medium-emphasis">{{ t('share.yourAccess') }}</span>
        <v-chip v-if="document.rights.length === 0" :text="t('share.noRights')" />

        <v-chip
          v-for="right in document.rights"
          :key="right.action"
          v-tooltip="t(`share.sources.${knownSource(right.source)}`)"
          :color="right.source === 'rebac' ? 'primary' : undefined"
          :prepend-icon="rightIcons[right.action]"
          :text="t(`share.rights.${right.action}`)"
        />
      </div>

      <ProblemAlert v-if="error" class="mb-4" :error="error" />
      <v-alert v-if="conflict" class="mb-4" :text="t('share.conflict')" type="warning" />
      <v-alert v-if="document?.manageable && !document.revision" class="mb-4" :text="t('share.noRevision')" type="warning" />

      <v-alert
        v-if="message"
        class="mb-4"
        closable
        :text="message"
        type="warning"
        @click:close="message = ''"
      />

      <v-alert
        v-if="document?.derivedFrom"
        class="mb-4"
        icon="mdi-source-branch"
        :text="t('share.derivedFrom', { resource: t(`share.derivedTypes.${knownDerivedType(document.derivedFrom.type)}`), id: document.derivedFrom.id })"
        type="info"
      />

      <v-skeleton-loader v-if="loading && !document" type="list-item-avatar-two-line@3" />

      <v-alert v-else-if="document && !document.manageable" :text="t('share.notManageable')" type="info" />

      <template v-else-if="document">
        <v-tabs v-model="tab" show-arrows>
          <v-tab prepend-icon="mdi-account-multiple-outline" :text="t('share.tabs.people')" value="people" />
          <v-tab prepend-icon="mdi-link-variant" :text="t('share.tabs.links')" value="links" />
          <v-tab v-if="document.inheritance" prepend-icon="mdi-source-merge" :text="t('share.tabs.shells')" value="shells" />
        </v-tabs>

        <v-divider class="mb-4" />

        <v-tabs-window v-model="tab">
          <v-tabs-window-item value="people">
            <v-list-subheader class="px-0" :title="t('share.addHeading')" />

            <v-card class="pa-3">
              <v-btn-toggle v-model="subjectType" class="mb-3" mandatory>
                <v-btn prepend-icon="mdi-account-outline" :text="t('share.person')" value="user" />
                <v-btn prepend-icon="mdi-account-group-outline" :text="t('share.group')" value="group" />
              </v-btn-toggle>

              <v-row dense>
                <v-col cols="12" sm>
                  <v-text-field
                    v-model="subject"
                    :disabled="locked"
                    :hint="t(subjectType === 'group' ? 'share.groupHint' : 'share.userIdHint')"
                    :label="t(subjectType === 'group' ? 'share.groupName' : 'share.userId')"
                    persistent-hint
                    @keydown.enter.prevent="add"
                  />
                </v-col>

                <v-col cols="8" sm="4">
                  <v-select v-model="relation" :disabled="locked" :items="roleItems" :label="t('share.role')">
                    <template #item="{ props: itemProps, item }">
                      <v-list-item v-bind="itemProps" :prepend-icon="item.icon" :subtitle="item.subtitle" />
                    </template>
                  </v-select>
                </v-col>

                <v-col cols="4" sm="auto">
                  <v-btn-primary
                    block
                    :disabled="!canAdd"
                    :loading="saving"
                    :text="t('share.add')"
                    @click="add"
                  />
                </v-col>
              </v-row>

              <div class="d-flex flex-wrap align-center ga-2 mt-1">
                <v-btn
                  v-if="document.principal && subjectType === 'user'"
                  :disabled="locked"
                  prepend-icon="mdi-account-arrow-left-outline"
                  :text="t('share.useMyAccount')"
                  @click="useMyAccount"
                />

                <v-btn
                  :append-icon="showIssuer ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                  :aria-expanded="showIssuer"
                  :text="t('share.identityProvider', { issuer: issuer.trim() || t('share.issuerNotSet') })"
                  @click="showIssuer = !showIssuer"
                />
              </div>

              <v-expand-transition>
                <v-text-field
                  v-if="showIssuer"
                  v-model="issuer"
                  class="mt-2"
                  :disabled="locked"
                  :hint="t('share.issuerHint')"
                  :label="t('share.issuer')"
                  persistent-hint
                />
              </v-expand-transition>
            </v-card>

            <v-list-subheader class="px-0 mt-4" :title="t('share.withAccess')" />

            <p v-if="document.grants.length === 0" class="text-body-medium text-medium-emphasis my-0">{{ t('share.nobody') }}</p>

            <v-card v-else>
              <v-data-table
                v-model:items-per-page="grantsPerPage"
                :filter-keys="['subject', 'issuer']"
                :headers="grantHeaders"
                :hide-default-footer="document.grants.length <= 5"
                :item-value="grantKey"
                :items="sortedGrants(document.grants)"
                :items-per-page-options="[5, 10, 25]"
                :mobile="xs"
                :search="grantSearch"
              >
                <template #[`header.subject`]>
                  <v-text-field
                    v-model="grantSearch"
                    clearable
                    :label="t('share.columns.subject')"
                    prepend-inner-icon="mdi-magnify"
                  />
                </template>

                <template #[`item.subject`]="{ item }">
                  <div class="d-flex align-center ga-2 py-1">
                    <v-avatar color="primary" size="small" variant="tonal">
                      <v-icon :icon="item.subjectType === 'group' ? 'mdi-account-group-outline' : 'mdi-account-outline'" size="small" />
                    </v-avatar>

                    <div>
                      <div class="d-flex align-center flex-wrap ga-2">
                        <span class="text-break">{{ item.subject }}</span>
                        <v-chip v-if="isPrincipal(item, document.principal)" color="primary" :text="t('share.you')" />
                      </div>

                      <div v-if="item.issuer !== document.principal?.issuer" class="text-body-small text-medium-emphasis text-break">{{ item.issuer }}</div>
                    </div>
                  </div>
                </template>

                <template #[`item.subjectType`]="{ value }">
                  {{ t(value === 'group' ? 'share.group' : 'share.person') }}
                </template>

                <template #[`item.relation`]="{ item }">
                  <v-menu>
                    <template #activator="{ props: activator }">
                      <v-btn-secondary
                        v-bind="activator"
                        append-icon="mdi-chevron-down"
                        :aria-label="t('share.roleOf', { role: t(`share.relations.${knownRole(item.relation)}`, { relation: item.relation }), subject: item.subject })"
                        class="px-3"
                        density="comfortable"
                        :disabled="locked"
                        :text="t(`share.relations.${knownRole(item.relation)}`, { relation: item.relation })"
                      />
                    </template>

                    <v-card>
                      <v-list>
                        <v-list-item
                          v-for="role in roleItems"
                          :key="role.value"
                          :active="item.relation === role.value"
                          :prepend-icon="role.icon"
                          :subtitle="role.subtitle"
                          :title="role.title"
                          @click="changeRole(item, role.value)"
                        />

                        <v-divider />
                        <v-list-item base-color="error" prepend-icon="mdi-account-remove-outline" :title="t('share.remove')" @click="confirmRemoval(item)" />
                      </v-list>
                    </v-card>
                  </v-menu>
                </template>
              </v-data-table>
            </v-card>
          </v-tabs-window-item>

          <v-tabs-window-item value="links">
            <ShareInvitations
              ref="invitationsList"
              :access-url="accessUrl"
              :principal="document.principal"
              :roles="roleItems.filter(role => role.value !== 'owner')"
              :target-id="targetId"
              @confirm="pending = $event"
              @error="error = $event"
            />
          </v-tabs-window-item>

          <v-tabs-window-item v-if="document.inheritance" value="shells">
            <ShareShellLinks :disabled="locked" :links="document.inheritance" @confirm="pending = $event" @update="updateShellLinks" />
          </v-tabs-window-item>
        </v-tabs-window>
      </template>

      <template #actions-start>
        <v-btn-secondary
          :disabled="saving"
          :loading="loading"
          prepend-icon="mdi-refresh"
          :text="t('share.refresh')"
          @click="refresh"
        />
      </template>

      <template #actions>
        <v-btn-primary :text="t('common.done')" @click="open = false" />
      </template>
    </DialogCard>

    <v-dialog max-width="420" :model-value="pending !== null" @update:model-value="value => { if (!value) pending = null }">
      <DialogCard :title="pending?.title ?? ''">
        {{ pending?.text }}

        <template #actions>
          <v-btn :text="t('common.cancel')" @click="pending = null" />
          <v-btn-primary color="error" :text="pending?.confirm" @click="confirmPending" />
        </template>
      </DialogCard>
    </v-dialog>
  </v-dialog>
</template>

<script lang="ts" setup>
  import type { AccessDocument, AccessGrant } from '#shared/contract'
  import type { PendingConfirmation } from '~/utils/access-roles'
  import { useDisplay } from 'vuetify'
  import { StudioApiError } from '~/composables/useStudioApi'
  import { isPrincipal, knownRole, rightIcons, roleIcons, rolesFor, sameGrant, sortedGrants } from '~/utils/access-roles'

  /** `path`: the shared resource below the target, e.g. `shells/{key}` or `submodels/{key}/elements/{key}`. */
  const props = defineProps<{ targetId: string, path: string, label: string }>()
  const open = defineModel<boolean>({ required: true })

  const { t } = useI18n()
  const { xs } = useDisplay()
  const api = useStudioApi()
  const notifications = useNotificationsStore()

  const document = ref<AccessDocument | null>(null)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<unknown>(null)
  const conflict = ref(false)
  /** A change Studio refused before sending it, e.g. a role someone has already. */
  const message = ref('')
  const tab = ref('people')
  /** A change that cannot be undone, waiting for the user to confirm it. */
  const pending = ref<PendingConfirmation | null>(null)
  const invitationsList = useTemplateRef<{ load: () => Promise<void> }>('invitationsList')
  /** Only the latest load or save may update the dialog: the dialog may since show another resource, or a newer state. */
  let latestRequest = 0

  const subject = ref('')
  const subjectType = ref<'user' | 'group'>('user')
  const relation = ref('viewer')
  const issuer = ref('')
  const showIssuer = ref(false)

  const grantsPerPage = ref(5)
  const grantSearch = ref('')
  const grantHeaders = computed(() => [
    { key: 'subject', title: t('share.columns.subject'), sortable: false, headerProps: { class: 'ps-2' }, cellProps: { class: 'ps-2' } },
    { key: 'subjectType', title: t('share.columns.type'), sortable: false },
    { key: 'relation', title: t('share.role'), sortable: false },
  ])

  const accessUrl = computed(() => `/targets/${props.targetId}/${props.path}/access`)
  const roleItems = computed(() => rolesFor(props.path).map(value => ({
    value,
    title: t(`share.relations.${value}`),
    subtitle: t(`share.relations.${value}Hint`),
    icon: roleIcons[value] ?? 'mdi-account-key-outline',
  })))
  /** Changes need the revision that was read; without one the target cannot guard them. */
  const locked = computed(() => saving.value || !document.value?.revision)
  const canAdd = computed(() => !locked.value && Boolean(subject.value.trim()) && Boolean(issuer.value.trim()))

  function knownSource (source: string): string {
    return ['abac', 'abac-conditional', 'rebac', 'administrator'].includes(source) ? source : 'other'
  }

  function knownDerivedType (type: string): string {
    return ['aas', 'submodel'].includes(type) ? type : 'other'
  }

  function grantKey (grant: AccessGrant): string {
    return JSON.stringify([grant.relation, grant.subjectType, grant.issuer, grant.subject])
  }

  async function load () {
    const request = ++latestRequest
    loading.value = true
    error.value = null
    try {
      const loaded = await api<AccessDocument>(accessUrl.value)
      if (request !== latestRequest) {
        return
      }
      document.value = loaded
      // New grants name the user's own identity provider unless the user chose another.
      if (!issuer.value && loaded.principal) {
        issuer.value = loaded.principal.issuer
      }
      showIssuer.value ||= !issuer.value
    } catch (error_) {
      if (request === latestRequest) {
        error.value = error_
      }
    } finally {
      if (request === latestRequest) {
        loading.value = false
      }
    }
  }

  function refresh () {
    void load()
    void invitationsList.value?.load()
  }

  watch([open, () => props.path], ([isOpen]) => {
    if (!isOpen) {
      // Drops the answers of requests still running.
      latestRequest++
      loading.value = false
      saving.value = false
      return
    }
    // One dialog serves several resources: never show another one's access while this one loads or fails.
    document.value = null
    conflict.value = false
    message.value = ''
    tab.value = 'people'
    pending.value = null
    void load()
  }, { immediate: true })

  /** Sends one change with the revision that was read; on a conflict shows the current access instead. */
  async function save (path: string, body: unknown, success: string): Promise<boolean> {
    const revision = document.value?.revision
    if (!revision) {
      return false
    }
    const request = ++latestRequest
    saving.value = true
    error.value = null
    conflict.value = false
    message.value = ''
    try {
      const saved = await api<AccessDocument>(`${accessUrl.value}${path}`, { method: 'PUT', headers: { 'If-Match': revision }, body })
      if (request !== latestRequest) {
        return false
      }
      document.value = saved
      notifications.notify({ text: success, color: 'success' })
      return true
    } catch (error_) {
      if (request !== latestRequest) {
        return false
      }
      if (error_ instanceof StudioApiError && error_.code === 'revision_conflict') {
        conflict.value = true
        await load()
      } else {
        error.value = error_
      }
      return false
    } finally {
      // Saves never overlap (edits are locked meanwhile), and the reload after a conflict takes a newer request number.
      saving.value = false
    }
  }

  function saveGrants (grants: AccessGrant[], success: string): Promise<boolean> {
    return save('', { grants }, success)
  }

  function useMyAccount () {
    const principal = document.value?.principal
    if (principal) {
      subject.value = principal.subject
      issuer.value = principal.issuer
    }
  }

  async function add () {
    const grants = document.value?.grants ?? []
    const grant: AccessGrant = { relation: relation.value, subjectType: subjectType.value, issuer: issuer.value.trim(), subject: subject.value.trim() }
    if (!canAdd.value) {
      return
    }
    if (grants.some(other => sameGrant(other, grant))) {
      message.value = t('share.duplicate', { subject: grant.subject })
      return
    }
    if (await saveGrants([...grants, grant], t('share.added', { subject: grant.subject }))) {
      subject.value = ''
    }
  }

  function changeRole (changed: AccessGrant, value: string) {
    if (changed.relation === value) {
      return
    }
    const updated = { ...changed, relation: value }
    // The principal may hold the new role already: keep it once.
    const grants = (document.value?.grants ?? [])
      .filter(grant => !sameGrant(grant, updated))
      .map(grant => sameGrant(grant, changed) ? updated : grant)
    void saveGrants(grants, t('share.roleChanged'))
  }

  function confirmRemoval (grant: AccessGrant) {
    pending.value = {
      title: t('share.removeTitle'),
      text: isPrincipal(grant, document.value?.principal ?? null)
        ? t('share.removeSelf')
        : t('share.removeText', { subject: grant.subject, role: t(`share.relations.${knownRole(grant.relation)}`, { relation: grant.relation }) }),
      confirm: t('share.removeConfirm'),
      run: () => void saveGrants((document.value?.grants ?? []).filter(other => !sameGrant(other, grant)), t('share.removed')),
    }
  }

  function confirmPending () {
    const confirmed = pending.value
    pending.value = null
    confirmed?.run()
  }

  function updateShellLinks (aasIds: string[]) {
    void save('/inheritance', { aasIds }, t('share.shellLinks.updated'))
  }
</script>
