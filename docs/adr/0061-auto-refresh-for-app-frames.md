<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0061: Auto-refresh reaches app frames

- Status: Proposed
- Date: 2026-12-10
- Deciders: BaSyx Studio maintainers
- Relates to: the app context of [ADR 0045](0045-app-origins-embeds-and-full-page-modules.md),
  the Asset Interfaces app ([ADR 0056](0056-asset-interfaces-configurator.md))

## Context

Studio's element tree reads its values again while the user's auto-refresh
preference is on (`autoRefresh`, every `refreshIntervalSeconds`), except in
a view of the past. App frames had no way to know: the preference stays in
Studio, and an app frame cannot read Studio's storage.

So a view that shows values read them once. The Asset Interfaces mapping
editor shows the values of its targets, e.g. `Power.Total · OperationalData
· 1830.5`. With a service that runs the mappings and writes the values every
second, the tree beside it changed and the mapping editor did not, which
looked as if the service did not work.

## Decision

- The app context carries `refreshSeconds` (Studio app API 0.1.20): the
  interval of Studio's auto-refresh, set while it is on and the frame shows
  the present on screen. It is absent while auto-refresh is off, in a view
  of the past (the as-of date of a shell's page or the details drawer), in a
  shell's app tab that is not the open one, in a closed details drawer, and
  before 0.1.20.
- Studio sends a changed context when any of these change, as for the
  theme. The app starts or stops its own timer; Studio sends no tick.
- Apps read again only what changes, e.g. the values of the elements they
  show, and never replace what the user is editing. They may skip a read
  while the document is hidden.
- The Asset Interfaces app is the first to use it: the mapping editor's
  graph and table and the AIMC view read the values of their AAS sources
  and targets again, element by element where a submodel holds up to five
  of them and as the whole submodel where it holds more. The AIMC itself
  and the AID are not read again. A read that fails for a while (a network
  error, a busy server) keeps the values shown; only a submodel or element
  that is gone or forbidden shows as missing. While a block is dragged in
  the graph, the graph waits for the drop.

## Consequences

- Apps show values at the same pace as Studio's tree, and stop when it
  stops, without a setting of their own.
- Every app that follows it reads at that pace; the interval is at least
  one second, as Studio's preference allows.
- An app on an older Studio sees no `refreshSeconds` and shows values as it
  read them.

## Alternatives considered

- **A tick message from Studio.** Studio would need a timer per frame and a
  new message type; the context already reaches every frame when it
  changes, and a timer in the app costs nothing.
- **An auto-refresh switch in the app.** A second switch for the same thing,
  which the user would have to find in every app.
- **Polling in the app regardless of the preference.** Reads the target when
  the user turned auto-refresh off, e.g. on a slow or metered connection,
  and in views of the past.
