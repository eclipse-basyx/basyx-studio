<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# Security Architecture

Studio is a security boundary between users, third-party apps, local files, and one or more AAS infrastructures. The BFF and capability broker are therefore core architecture, not optional deployment helpers.

Authentication sequences are consolidated in [mechanisms.md](mechanisms.md).

## BFF boundary

The browser and Electron renderer communicate with a same-origin/local Studio API using an HttpOnly session cookie. They never receive downstream OAuth access tokens, refresh tokens, or confidential client secrets.

The Studio Service:

- resolves the active target from an authorized server-side identifier
- loads infrastructure configuration and credentials server-side
- performs resource-oriented AAS calls through `basyx-typescript-sdk`
- enforces per-user authorization before downstream calls
- records the Studio user, deployment, target, and downstream identity in audit events
- applies timeouts, limits, validation, and observability

Studio must not expose a generic authenticated proxy or accept an arbitrary renderer-supplied upstream URL.

Multiple configured infrastructures remain separate security contexts. Session
and token records are keyed by user, deployment, and opaque target ID. The BFF
never selects credentials from a renderer-provided URL and never reuses a token
for a different target merely because issuers or endpoints look similar.

Cross-target copy reauthorizes the source read and every planned destination
write immediately before execution. Its audit record identifies the Studio user,
both target IDs, both downstream identities, collision policy, idempotency key,
and per-resource outcome without logging transferred AAS contents.

## Authentication modes

### Authorization code with PKCE

Use for user login. The BFF creates state, nonce, and PKCE verifier material, receives the callback, exchanges the code, and keeps tokens server-side.

Hosted user sessions are stored in PostgreSQL initially. Desktop token material is protected through Electron `safeStorage` and the operating-system keychain. Native login opens the system browser.

### Client credentials

Use when an AAS provider intentionally gives only a particular hosted Studio deployment access to its infrastructure, for example a product catalogue.

The client secret is deployment configuration, not user data. The BFF obtains and caches service tokens. Because the downstream server sees the Studio service identity, Studio must independently authorize the logged-in user and audit both identities.

### Unsecured infrastructure

Studio may connect without OAuth when explicitly configured. The same endpoint validation and authorization rules still apply.

### Client certificates (mutual TLS)

Some infrastructures require a TLS client certificate on every connection, including their identity provider ([ADR 0025](../adr/0025-client-certificates-for-infrastructures.md)). The certificate belongs to the infrastructure, independent of the access mode above, so it combines with each of them.

- **Format.** A PKCS#12 bundle (`.p12`/`.pfx`) with the private key and the certificate, plus its passphrase. Hosted deployments reference deployment files (`file:/path.p12`, passphrase as `env:NAME` or `file:/path`); the desktop Studio stores an uploaded bundle and passphrase encrypted, like client secrets (SEC-007).
- **Where it is presented.** The Studio Service presents it on every HTTPS request it sends for the infrastructure: AAS calls, the connection probe, OIDC discovery, token exchange and refresh. It never presents it over plain HTTP. Connection pools are keyed by infrastructure and revision, so a certificate is never used for another infrastructure, and pools close when the infrastructure changes or is deleted.
- **Browser sign-in.** Interactive sign-in happens in the system browser, which uses the operating system's certificate store. Users import the same `.p12` there (macOS: double-click it to add it to the login keychain; then allow the browser to use it when the IdP asks). Studio cannot use keychain identities itself, because their keys are often not exportable.
- **Material.** Bundles, keys and passphrases never appear in API responses, logs, audit records or the public runtime config. The API returns the subject, issuer, expiry and, for references, the reference.
- **Failures.** Missing, rejected and expired certificates and wrong passphrases are reported as their own problems (`target_client_certificate_required`, `target_client_certificate_rejected`, `client_certificate_invalid`, or violations on `clientCertificate` when saving), not as an unreachable infrastructure.

## OIDC portability

Keycloak is the primary reference and development IdP, but implementation must use standard discovery, authorization, token, logout, and claim handling. BaSyx Go also tests alternative providers such as Ory and Entra ID; Studio must not hard-code realm URLs or Keycloak-only claim shapes.

## Hosted authorization

Initial authorization may use deployment roles and OIDC user/group claims stored/mapped in PostgreSQL. Keep installation scope separate from visibility:

- deployment administrators install/update/remove apps and infrastructures
- app visibility rules select permitted users/groups
- app capabilities remain subject to the current user's rights on the active target

Adopt a relationship-authorization service only if the PostgreSQL policy model becomes demonstrably insufficient.

## Network security

All downstream and app-mediated requests require:

- configured target or declared-origin allowlists
- scheme and port policy
- DNS resolution and private/link-local/loopback policy appropriate to deployment
- redirect revalidation on every hop
- connection, request, and response timeouts
- response-size and streaming limits
- proxy behavior that cannot bypass address checks
- rejection of embedded credentials and unsafe URL forms

Local Docker targets are a supported desktop use case, so loopback/private-address policy must be explicit rather than globally forbidden.

## Connections to third-party services

An infrastructure may declare connections to services that are not AAS services, such as a time series database ([ADR 0040](../adr/0040-connections-on-infrastructures.md)). Their credentials follow the rules of infrastructure secrets: references to deployment secrets when hosted, encrypted values on desktop, summaries only in responses and exports.

- Only the Studio Service uses a connection, through its type's adapter or through operations an administrator bound to an app. There is no generic proxy.
- An `http` connection serves the app connections its `apps` list binds, by app ID and connection ID ([ADR 0047](../adr/0047-http-connections-for-apps.md)). An app reaches only the operations its manifest declares in an OpenAPI document of its package: the connection's URL and the operation's path template, with every parameter in one segment or a declared query or header parameter, the operation's method, and values and JSON bodies validated against the document. Updates that add operations need the administrator's confirmation.
- Before a call uses any credential, also a service identity, Studio checks that the user may open the infrastructure. Calls are limited to 8 MiB bodies and four in flight per session and connection; redirects are refused, not followed.
- A credential is used only for content read from the same infrastructure. When AAS content names a service, its origin must match the connection's URL or one of its aliases, and the request goes to the configured URL, never to the URL in the content.
- Requests go through the guarded fetch with the connection's origin as the only allowed origin, no redirects, a timeout of at most 120 s and a 20 MiB response cap.
- Adapters check what AAS content asks for. The time series adapter only sends Flux queries to `/api/v2/query` and rejects writes (`to()`) and imports other than `strings`, `math`, `date`, `array` and `experimental/aggregate`. The documented boundary is still a read-only database token for the needed buckets.
- The user's identity reaches a service only by token exchange (RFC 8693) or, where an administrator allows it, by forwarding the user's token if its audience names the service.
- Every use is audited with user, app, infrastructure, connection and operation, without request or response bodies. For app calls (`connection.call`), also the status, the duration, the identity the service saw and whether the user's token was exchanged or forwarded; refusals are always audited.

## External files

AAS content may name a file by its address at another host. Studio's viewers and `studio.ui.readExternalFile` fetch it in the browser, without credentials or referrer. When the host sends no CORS headers, Studio's server fetches it instead, but only for origins the deployment lists in `STUDIO_EXTERNAL_FILE_ORIGINS` ([ADR 0042](../adr/0042-external-files-through-studio.md)).

- The route takes an element, never an address: Studio reads the element as the user and fetches the address stored in it.
- Hosted deployments list no origins by default; desktop allows `*`. In hosted deployments, `*` never reaches private or loopback addresses.
- The guarded fetch applies the address policy to every hop, follows at most three redirects to listed origins, and stops at 30 s and 200 MiB. The request carries no credentials, cookies, user token, `Origin` or `Referer`.
- The answer is a sandboxed download with `nosniff`. Every fetch is audited with the origin, not the path.

## App security

App signatures establish artifact integrity and publisher identity; they do not prove that an app is safe. Runtime permissions and isolation remain mandatory.

- UI apps use sandboxed isolated origins and strict content security policy. With one origin per installation, frames keep their own origin (`allow-same-origin`); with a shared apps origin, they stay opaque ([ADR 0045](../adr/0045-app-origins-embeds-and-full-page-modules.md)).
- Third-party origins an app reaches from the browser (embedded pages, keyless public APIs, images, media) are declared in its manifest, shown with a data-egress note, and part of the update's consent. They may not cover Studio's own origins. Connect origins together with WebAssembly or workers need the publisher's `remoteCode` grant in the trust store, because the app could run code that is not in its package.
- Backend apps use separate constrained runtimes/processes.
- Capability requests are validated, authorized, and audited.
- Network plus AAS-read permission receives an explicit data-egress warning.
- Purpose-specific capabilities that read through connections (`studio.timeseries.read`) are reserved for bundled apps and for signed apps whose publisher the deployment's trust store grants them; the install dialog shows whether it does ([ADR 0044](../adr/0044-app-package-signatures-trust-store-and-updates.md)).
- Until the marketplace exists, packages are signed with publisher keys that the deployment trusts per app ID (`STUDIO_APPS_TRUSTED_PUBLISHERS`). Unsigned packages need developer mode, except managed packages the operator mounts. Updates need the same publisher's signature.
- Apps never receive OAuth tokens, client secrets, database credentials, host Pinia stores, or unrestricted Electron IPC.
- Revoked artifacts cannot be newly installed and can be disabled according to deployment policy. Removing a key from the trust store revokes the apps it signed at the next start: their files, contributions and calls are refused.

## View-definition and binding security

Treat imported/saved view definitions, widget configuration, and AAS binding
descriptors as untrusted data. Validate schema version, sizes, identifiers,
layout bounds, binding kinds, and app contribution ownership before persistence
and again before rendering.

- Definitions contain no executable JavaScript, Vue templates, HTML, service
  URLs, credentials, or ambient filesystem paths.
- Opening or editing a shared view does not grant access to its bound AAS data.
- Every binding call is authorized for the current user, target, action, and app
  identity where applicable.
- Write bindings and AAS operations require explicit widget declarations and UI
  actions; safety-relevant actions may require confirmation.
- App widgets remain cross-origin sandboxed and receive scoped handles through
  the capability broker.
- Rich text and labels are rendered with safe components and sanitization where
  formatted content is intentionally supported.

## Electron security

- renderer sandbox enabled
- `contextIsolation: true`
- no Node integration in renderers
- minimal preload API
- schema validation for every IPC message and return value
- native file operations constrained to validated handles/workspaces
- local Studio Service bound to random loopback port
- one-time launch secret between Electron and local Studio Service
- explicit readiness and process supervision
- code-signed/notarized application and signed updates
- secrets stored through OS-protected storage

The local Nitro service, workspace worker, and app extension host are distinct processes with explicit shutdown and crash behavior.

## Input validation

- Use Zod for Studio-owned HTTP, WebSocket, Electron IPC, configuration, and internal app-RPC boundaries.
- Use strict schemas for security-sensitive objects.
- Use JSON Schema/Ajv for public app manifests.
- Use JSON Schema/Ajv for portable view definitions and app widget contribution schemas.
- Use generated client types plus AAS Core/package validation for AAS payloads.
- Validate persisted data again when it crosses into a newer application version.

## Browser protections

- HttpOnly, Secure, SameSite session cookies in hosted production
- CSRF protection or strict Origin validation for state-changing endpoints
- restrictive CSP and no inline third-party app execution
- output escaping and safe URL rendering
- frame/source separation for UI apps
- no secret-bearing public runtime configuration

## Audit versus diagnostic logs

Security/audit events and diagnostic logs are different data products. Audit records are durable, authorized application records. Diagnostic logs are operational streams. Do not rely on Loki retention as the only audit trail, and do not put secrets or package contents in either.
