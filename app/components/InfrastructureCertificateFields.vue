<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="text-title-small">{{ t('admin.clientCertificate') }}</div>
  <div class="text-body-small text-medium-emphasis">{{ t('admin.clientCertificateHelp') }}</div>

  <v-list-item
    v-if="storedCertificate"
    border
    prepend-icon="mdi-certificate-outline"
    :subtitle="t('admin.clientCertificateIssuer', { issuer: storedCertificate.issuer, date: certificateExpiry })"
    :title="storedCertificate.subject"
  >
    <template #append>
      <v-btn
        v-if="!readonly"
        :aria-label="t('admin.clientCertificateRemove')"
        icon="mdi-delete-outline"
        @click="certificate.remove = true"
      />
    </template>
  </v-list-item>

  <template v-if="session.isDesktop">
    <v-file-input
      v-model="certificate.file"
      accept=".p12,.pfx,application/x-pkcs12"
      :hint="t(storedCertificate ? 'admin.clientCertificateFileReplaceHint' : 'admin.clientCertificateFileHint')"
      :label="t('admin.clientCertificateFile')"
      persistent-hint
      prepend-icon=""
      prepend-inner-icon="mdi-certificate-outline"
      :rules="[certificateSize]"
    />

    <v-text-field
      v-if="certificate.file"
      v-model="certificate.passphrase"
      autocomplete="off"
      :label="t('admin.clientCertificatePassphrase')"
      type="password"
    />
  </template>

  <template v-else>
    <v-text-field
      v-model="certificate.ref"
      :hint="t('admin.clientCertificateRefHint')"
      :label="t('admin.clientCertificateRef')"
      persistent-hint
      placeholder="file:/run/secrets/client.p12"
    />

    <v-text-field
      v-if="certificate.ref.trim()"
      v-model="certificate.passphraseRef"
      :hint="t('admin.clientCertificatePassphraseRefHint')"
      :label="t('admin.clientCertificatePassphraseRef')"
      persistent-hint
      placeholder="env:CLIENT_CERTIFICATE_PASSPHRASE"
    />
  </template>
</template>

<script lang="ts" setup>
  import type { ClientCertificateSummary } from '#shared/contract'
  import type { CertificateForm } from '~/utils/infrastructure-form'
  import { maxClientCertificateLength } from '#shared/contract'

  const props = defineProps<{ existing?: ClientCertificateSummary | null, readonly?: boolean }>()
  const certificate = defineModel<CertificateForm>({ required: true })
  const { t, locale } = useI18n()
  const session = useSessionStore()

  /** The saved certificate, until it is removed or replaced. */
  const storedCertificate = computed(() => certificate.value.remove ? null : props.existing)

  const certificateExpiry = computed(() => storedCertificate.value
    ? new Date(storedCertificate.value.notAfter).toLocaleDateString(locale.value, { day: 'numeric', month: 'short', year: 'numeric' })
    : '')

  // The server's limit is on the base64 text, which is a third larger than the file.
  const maxCertificateBytes = Math.floor(maxClientCertificateLength * 3 / 4)
  const certificateSize = (file: File | null) => !file || file.size <= maxCertificateBytes || t('admin.clientCertificateTooLarge')
</script>
