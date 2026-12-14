<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0057: The list toggle of app modules in Studio's app bar

- Status: Accepted
- Date: 2026-11-30
- Deciders: BaSyx Studio maintainers
- Amends: full-page modules of
  [ADR 0045](0045-app-origins-embeds-and-full-page-modules.md)
- Relates to: the Asset Interfaces app ([ADR 0056](0056-asset-interfaces-configurator.md))

## Context

Studio's shell and submodel browsers show a list beside the page. Their
toggle is the first control of Studio's app bar: the sidebar icon in the
desktop window and, in the browser, a menu icon.

A full-page module that shows a list of its own (the Asset Interfaces editor
lists interfaces or mappings) had no place for such a toggle in Studio's bar.
It drew a second toggle at the start of its own bar, below Studio's, so the
same control sat in a different place on the module's page than on Studio's
pages. An app frame cannot draw into Studio's bar.

The same app also runs where there is no Studio bar: in the full-screen
dialog of its views, in its own development page (`createTestStudio`), and on
a Studio from before this change. There it still needs a toggle.

## Decision

- A module contribution may declare `"list": true` (Studio app API 0.1.17).
  The manifest check records it as a feature of 0.1.17, so a manifest that
  uses it needs `studioApi` from 0.1.17.
- While the frame of such a module is shown, Studio's app bar shows the list
  toggle at the place of the shell list's toggle, labelled *Show or hide the
  list*. It uses the one open state of Studio's side lists (`listDrawer`:
  open unless the user closed it, closed at first on phones), so the list
  stays open or closed when the user moves between the shell browser and the
  module.
- Studio sends that state to the frame as `context.listOpen`. The app shows
  or hides its list as it says and shows no toggle of its own.
- `context.listOpen` is absent wherever Studio shows no toggle for the frame:
  full-screen dialogs, views, modules without `list`, older Studios and
  `createTestStudio`. There the app shows its own toggle, first in its bar.
  The SDK's README shows the pattern. Asset Interfaces, the first app to
  declare `list`, no longer does: its list became a menu at the page's
  title, so there is no list beside the page to toggle.
- In the browser, Studio's list toggle shows the desktop window's sidebar
  icons (closed and open) instead of the menu icon, so it looks the same in
  both and on Studio's and modules' pages.

## Consequences

- One list toggle, at one place, on Studio's pages and on modules' pages.
- Apps keep a fallback toggle for the places without Studio's bar, so they
  run unchanged on their own and on older Studios.
- The app cannot open or close the list itself, e.g. after a choice on a
  phone. A method for that can follow if an app needs it.

## Alternatives considered

- **A runtime call (`ui.setList`) instead of the manifest field.** Studio
  would show the toggle only once the frame connected, so it would appear
  late on every visit. Modules that show a list show it on every page.
- **A state per module.** A list that opens again when the user moves from
  the shell browser to a module and back would surprise; Studio's two lists
  already share one state.
- **Keeping the toggle in the app's bar.** It puts the same control in two
  places, and the app's bar starts below and to the right of Studio's.
