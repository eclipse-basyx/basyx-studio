<template>
  <v-list-subheader class="px-0" :title="t('share.invitations.newHeading')" />
  <p class="text-body-small text-medium-emphasis mt-0 mb-3">{{ t('share.invitations.notice') }}</p>

  <v-card class="pa-3">
    <v-row align="center" dense>
      <v-col cols="12" sm="4">
        <v-select v-model="relation" :disabled="busy" :items="roles" :label="t('share.role')">
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :prepend-icon="item.icon" :subtitle="item.subtitle" />
          </template>
        </v-select>
      </v-col>

      <v-col cols="6" sm="3">
        <v-select v-model="lifetime" :disabled="busy" :items="lifetimes" :label="t('share.invitations.validFor')" />
      </v-col>

      <v-col cols="6" sm="2">
        <v-number-input
          v-model="maxUses"
          control-variant="stacked"
          :disabled="busy"
          :label="t('share.invitations.uses')"
          :max="100"
          :min="1"
        />
      </v-col>

      <v-col cols="12" sm>
        <v-btn-primary
          block
          :disabled="restricted && !recipientComplete"
          :loading="busy"
          prepend-icon="mdi-link-plus"
          :text="t('share.invitations.create')"
          @click="create"
        />
      </v-col>
    </v-row>

    <v-checkbox v-model="restricted" :disabled="busy" :label="t('share.invitations.restricted')" />

    <v-expand-transition>
      <v-row v-if="restricted" dense>
        <v-col cols="12" sm="6">
          <v-text-field
            v-model="expectedSubject"
            :disabled="busy"
            :hint="t('share.invitations.recipientHint')"
            :label="t('share.userId')"
            persistent-hint
          />
        </v-col>

        <v-col cols="12" sm="6">
          <v-text-field
            v-model="expectedIssuer"
            :disabled="busy"
            :hint="t('share.issuerHint')"
            :label="t('share.issuer')"
            persistent-hint
          />
        </v-col>
      </v-row>
    </v-expand-transition>

    <v-row v-if="createdLink" align="center" class="mt-2" dense>
      <v-col cols="12" sm>
        <v-text-field
          :hint="t('share.invitations.created')"
          :label="t('share.invitationLink')"
          :model-value="createdLink"
          persistent-hint
          readonly
          @focus="($event.target as HTMLInputElement).select()"
        />
      </v-col>

      <v-col class="align-self-start" cols="12" sm="auto">
        <v-btn-secondary block prepend-icon="mdi-content-copy" :text="t('common.copy')" @click="copy(createdLink, t('share.invitationLink'))" />
      </v-col>
    </v-row>
  </v-card>

  <v-list-subheader class="px-0 mt-4" :title="t('share.invitations.openHeading')" />

  <v-skeleton-loader v-if="invitations === null" type="list-item-two-line" />
  <p v-else-if="invitations.length === 0" class="text-body-medium text-medium-emphasis my-0">{{ t('share.invitations.none') }}</p>

  <v-card v-else>
    <v-list-records>
      <template v-for="(invitation, index) in invitations" :key="invitation.id">
        <v-divider v-if="index > 0" />

        <v-list-item
          :prepend-icon="roleIcons[invitation.relation] ?? 'mdi-account-key-outline'"
          :subtitle="t('share.invitations.status', {
            date: new Date(invitation.expiresAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }),
            used: invitation.usedCount,
            max: invitation.maxUses,
          })"
        >
          <template #title>
            <div class="d-flex align-center flex-wrap ga-2">
              {{ t(`share.relations.${knownRole(invitation.relation)}`, { relation: invitation.relation }) }}
              <v-chip v-if="invitation.restricted" :text="t('share.invitations.onePerson')" />
            </div>
          </template>

          <template #append>
            <v-btn
              v-tooltip="t('share.invitations.revoke')"
              :aria-label="t('share.invitations.revoke')"
              :disabled="busy"
              icon="mdi-link-off"
              @click="revoke(invitation)"
            />
          </template>
        </v-list-item>
      </template>
    </v-list-records>
  </v-card>
</template>

<script lang="ts" setup>
  import type { AccessPrincipal, Invitation, InvitationInput, InvitationResult } from '#shared/contract'
  import { knownRole, roleIcons } from '~/utils/accessRoles'

  const props = defineProps<{
    targetId: string
    /** The resource's access URL below Studio's API, e.g. `/targets/{id}/shells/{key}/access`. */
    accessUrl: string
    roles: Array<{ value: string, title: string, subtitle: string, icon: string }>
    principal: AccessPrincipal | null
  }>()
  const emit = defineEmits<{ error: [error: unknown] }>()

  const { t, locale } = useI18n()
  const api = useStudioApi()
  const copy = useClipboard()
  const studioUrl = useStudioUrl()
  const notifications = useNotificationsStore()

  const lifetimes = computed(() => [
    { value: 1, title: t('share.invitations.lifetimes.hour') },
    { value: 24, title: t('share.invitations.lifetimes.day') },
    { value: 168, title: t('share.invitations.lifetimes.week') },
    { value: 720, title: t('share.invitations.lifetimes.month') },
  ])

  const invitations = ref<Invitation[] | null>(null)
  const relation = ref('viewer')
  const lifetime = ref(24)
  const maxUses = ref(1)
  const restricted = ref(false)
  const expectedSubject = ref('')
  const expectedIssuer = ref(props.principal?.issuer ?? '')
  const busy = ref(false)
  /** The link of the invitation just created: the target shows its token only once. */
  const createdLink = ref('')

  const recipientComplete = computed(() => Boolean(expectedSubject.value.trim() && expectedIssuer.value.trim()))

  watch(() => props.principal?.issuer, value => {
    if (!expectedIssuer.value && value) {
      expectedIssuer.value = value
    }
  })

  watch(() => props.accessUrl, () => {
    createdLink.value = ''
    void load()
  }, { immediate: true })

  async function load () {
    invitations.value = null
    try {
      invitations.value = await api<Invitation[]>(`${props.accessUrl}/invitations`)
    } catch (error) {
      invitations.value = []
      emit('error', error)
    }
  }

  async function create () {
    // A restricted invitation must never be created without its recipient.
    if (restricted.value && !recipientComplete.value) {
      return
    }
    busy.value = true
    const body: InvitationInput = {
      relation: relation.value,
      expiresInHours: lifetime.value,
      maxUses: maxUses.value,
      ...(restricted.value ? { expectedPrincipal: { issuer: expectedIssuer.value.trim(), subject: expectedSubject.value.trim() } } : {}),
    }
    try {
      const invitation = await api<InvitationResult>(`${props.accessUrl}/invitations`, { method: 'POST', body })
      createdLink.value = `${window.location.origin}${studioUrl.page(`/targets/${props.targetId}/invite/${encodeURIComponent(invitation.token)}`)}`
      expectedSubject.value = ''
      await load()
    } catch (error) {
      emit('error', error)
    } finally {
      busy.value = false
    }
  }

  async function revoke (invitation: Invitation) {
    busy.value = true
    try {
      await api(`${props.accessUrl}/invitations/${encodeURIComponent(invitation.id)}`, { method: 'DELETE' })
      // The shown link may be the one just revoked.
      createdLink.value = ''
      notifications.notify({ text: t('share.invitations.revoked'), color: 'success' })
      await load()
    } catch (error) {
      emit('error', error)
    } finally {
      busy.value = false
    }
  }
</script>
