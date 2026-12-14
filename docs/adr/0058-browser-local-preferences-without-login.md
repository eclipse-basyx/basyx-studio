<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0058: Preferences of anonymous visitors stay in their browser

- Status: Proposed
- Date: 2026-12-03
- Deciders: BaSyx Studio maintainers
- Requirements: DEP-005, PROD-001, DATA-020
- Amends: preferences in [ADR 0036](0036-anonymous-mode.md)
- Relates to: locked appearance settings of [ADR 0055](0055-corporate-design.md)

## Context

ADR 0036 runs hosted Studio without login as one shared user, `anonymous`,
and stores preferences per user. All visitors therefore read and wrote one
record. One visitor's theme, language, overview pins and recently opened
shells reached every other visitor. `PUT /me/preferences` replaced the whole
record, so visitors overwrote each other, and opening a shell was a write to
the database.

That was acceptable for a demo or a lab network, where the visitors are one
team. It is not for a public, read-only deployment such as a product
catalogue, where the visitors are strangers.

## Decision

- Without login, each browser keeps its visitor's preferences in local
  storage, under a key with the deployment's base path, so deployments on one
  origin keep theirs apart.
- The browser applies the deployment's defaults and locks (ADR 0055) as the
  server does. The rules are in `shared/preference-policy.ts`, used by both.
- Each change reads local storage again, so a change in another tab or a
  query that has not loaded yet is not overwritten. A change that does not
  validate keeps the last valid record. Titles of recently opened shells are
  cut to the schema's limit.
- For anonymous visitors, `GET /me/preferences` returns only the deployment's
  defaults, and `PUT /me/preferences` is refused with `forbidden`.
- Registry sync choices are preferences too. For anonymous visitors targets
  report `registrySync.userOverride: false`, and the infrastructure's default
  applies.

## Consequences

- Visitors no longer see each other's choices or recently opened shells, and
  browsing writes nothing to the database.
- Preferences do not follow a visitor to another browser or device, and are
  lost when the browser's storage is cleared.
- A record stored for `anonymous` by earlier versions stays in the database
  and is no longer read.
- Anonymous visitors of a deployment that allows sync choices get the
  infrastructure's default.
- Signed-in users and the desktop app are unchanged.

## Alternatives considered

- **Preferences per session on the server:** one record per visitor that is
  lost when the session expires, and a database write per visit.
- **A cookie:** the server could render the visitor's theme, but overview
  layouts and pins do not fit in a cookie.
- **No preferences without login:** visitors could not even switch to the
  dark theme.
