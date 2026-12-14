// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// What the Studio service and the desktop app share about an engine upgrade
// of the embedded database (ADR 0011): while one runs, a state file sits next
// to the data directory and the desktop app waits for the service longer; a
// failure is written next to it for the desktop app to show.

/** The embedded database's folder in `STUDIO_DATA_DIR`. */
export const databaseDirName = 'db'

/** The state file of an upgrade in progress: `<dataDir>.upgrading`. */
export const upgradeStateSuffix = '.upgrading'

/** Why the last upgrade failed: `<dataDir>.upgrade-failed`. */
export const upgradeFailureSuffix = '.upgrade-failed'

/**
 * The PGlite 0.5 engine (PostgreSQL 18) and its pg_dump under aliases. The
 * server imports them by these names, which Rollup does not trace, and
 * nuxt.config copies them into the server build.
 */
export const legacyEnginePackages = { pglite: 'pglite-pg18', pgDump: 'pglite-tools-pg18' } as const

/** How long the desktop app waits at most for a service that is upgrading its database. */
export const upgradeStartupTimeoutMs = 15 * 60_000
