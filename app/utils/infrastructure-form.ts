// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { EndpointInput, EndpointType, Infrastructure, InfrastructureInput, SecuritySummary } from '#shared/contract'
import { defaultSyncSettings, endpointTypes, serviceUrl, syncSettingsSchema } from '#shared/contract'
import { copySettingValues, settingValuesOf } from './app-settings'
import { connectionFormOf, connectionInputOf } from './connections'

export function endpointUrlsOf (endpoints: EndpointInput[] = []): Record<EndpointType, string> {
  const urls = Object.fromEntries(endpointTypes.map(type => [type, ''])) as Record<EndpointType, string>
  for (const endpoint of endpoints) {
    urls[endpoint.type] = endpoint.url
  }
  return urls
}

export function accessFormOf (security?: SecuritySummary) {
  const oidc = security?.mode === 'unsecured' ? undefined : security
  return {
    mode: security?.mode ?? 'unsecured',
    issuer: oidc?.issuer ?? '',
    clientId: oidc?.clientId ?? '',
    scopes: oidc?.scopes.join(' ') ?? 'openid',
    loopbackHost: security?.mode === 'delegated_user' ? security.desktopLoopbackHost : '127.0.0.1' as const,
    secretRef: '',
    secretValue: '',
  }
}

export function securityInputOf (access: ReturnType<typeof accessFormOf>, desktop: boolean): InfrastructureInput['security'] {
  if (access.mode === 'unsecured') {
    return { mode: 'unsecured' }
  }
  const clientSecret = desktop
    ? (access.secretValue ? { value: access.secretValue } : undefined)
    : (access.secretRef.trim() ? { ref: access.secretRef.trim() } : undefined)
  const oidc = { issuer: access.issuer.trim(), clientId: access.clientId.trim(), scopes: access.scopes.split(/\s+/).filter(Boolean), clientSecret }
  return access.mode === 'delegated_user'
    ? { mode: access.mode, ...oidc, desktopLoopbackHost: access.loopbackHost }
    : { mode: access.mode, ...oidc }
}

export interface CertificateForm {
  file: File | null
  passphrase: string
  ref: string
  passphraseRef: string
  remove: boolean
}

export function infrastructureFormOf (desktop: boolean, existing?: Infrastructure) {
  const certificate: CertificateForm = { file: null, passphrase: '', ref: '', passphraseRef: '', remove: false }
  return {
    name: existing?.name ?? '',
    description: existing?.description ?? '',
    template: existing?.template ?? 'mono-all',
    urls: endpointUrlsOf(existing?.endpoints),
    listSource: existing?.listSource ?? 'registry',
    sync: { ...(existing?.sync ?? defaultSyncSettings) },
    allowPrivateNetwork: existing?.allowPrivateNetwork ?? false,
    access: accessFormOf(existing?.security),
    certificate,
    connections: existing?.connections.map(connection => connectionFormOf(connection, desktop)) ?? [],
    apps: existing?.apps.map(entry => ({ app: entry.app, values: copySettingValues(entry.settings) })) ?? [],
  }
}

/** The file's content as base64, read in the renderer: the Studio Service never sees the user's file system. */
function readBase64 (file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result).replace(/^data:[^,]*,/, '')))
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsDataURL(file)
  })
}

/** A new certificate, `null` to remove the saved one, or `undefined` to keep it. */
async function certificateInput (certificate: CertificateForm, desktop: boolean): Promise<InfrastructureInput['clientCertificate']> {
  if (desktop && certificate.file) {
    return { value: await readBase64(certificate.file), passphrase: certificate.passphrase }
  }
  if (!desktop && certificate.ref.trim()) {
    return { ref: certificate.ref.trim(), passphraseRef: certificate.passphraseRef.trim() || undefined }
  }
  return certificate.remove ? null : undefined
}

export async function infrastructureInputOf (form: ReturnType<typeof infrastructureFormOf>, endpoints: EndpointInput[], desktop: boolean): Promise<InfrastructureInput> {
  // The preference also controls the standalone submodel list.
  const deployment = { template: form.template, endpoints }
  const hasRepository = serviceUrl(deployment, 'aasRepository') !== undefined || serviceUrl(deployment, 'submodelRepository') !== undefined
  return {
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    template: form.template,
    endpoints,
    listSource: hasRepository ? form.listSource : 'registry',
    sync: form.sync.idScheme === 'uuid' && !syncSettingsSchema.shape.idPrefix.safeParse(form.sync.idPrefix).success
      ? { ...form.sync, idPrefix: defaultSyncSettings.idPrefix }
      : form.sync,
    security: securityInputOf(form.access, desktop),
    clientCertificate: await certificateInput(form.certificate, desktop),
    allowPrivateNetwork: form.allowPrivateNetwork,
    connections: form.connections.map(connection => connectionInputOf(connection, desktop)),
    // Entries without values are left out; those of apps that are not installed stay.
    apps: form.apps.map(entry => ({ app: entry.app, settings: settingValuesOf(entry.values) })).filter(entry => Object.keys(entry.settings).length > 0),
  }
}
