<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0065: Handing off a PGlite data directory after shutdown

- Status: Proposed
- Date: 2026-12-17
- Deciders: BaSyx Studio maintainers
- Amends: the one-owner rule in [ADR 0011](0011-single-postgresql-dialect-with-pglite.md)
- Requirements: DEP-005, DEP-007, OPS-003

## Context

A replacement pod often has a different hostname. It cannot probe the
previous owner's local socket, even after Studio shut down cleanly.

## Decision

Keep one writer. Once all engines have closed successfully, the owner
atomically marks its generation as released before closing its socket.
An opener on any host can then claim the next generation. The highest
generation still determines ownership.

Without a release marker, only a failed local socket probe that confirms
the owner is gone permits takeover. If an engine fails to close, Studio
keeps the lock and any conversion state. The same process cannot retry.

## Consequences

Both versions must understand the marker for a handoff across hosts.
An interrupted shutdown or an older release can require
[manual recovery](../deployment/README.md#pglite-across-pod-replacements).

## Alternatives considered

Deleting the generation lets a delayed opener reuse its number. Expiring
the lock after a timeout could admit another writer while the first is
paused.
