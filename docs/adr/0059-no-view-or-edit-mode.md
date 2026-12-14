<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0059: No view or edit mode

- Status: Proposed
- Date: 2026-12-03
- Deciders: BaSyx Studio maintainers
- Requirements: UX-006, APP-021
- Amends: the edit mode of [ADR 0049](0049-structural-writes-and-attachments-for-apps.md)
  and of the app context (`context.mode`)

## Context

Studio had a view and an edit mode, switched in the app bar or with ⌘E.
Every edit control checked the mode first, then the target's capabilities
and the user's rights. The mode protected nothing: the server enforces the
capabilities and the rights, and a read-only deployment (`STUDIO_READ_ONLY`)
already removes every write capability.

The switch was odd most of all on the desktop. A user who opens their own
AASX package had to switch to edit mode before changing anything, although
packages have undo and an explicit save. On hosted deployments it hid
import, create and paste behind a control that people did not find.

The mode also did one useful thing: it kept forms out of the way. In edit
mode the details drawer replaced the readable view of an element or a
concept description with its form.

## Decision

- Studio has no view or edit mode. An edit control appears where the
  target's capabilities and the user's rights allow the change, and nowhere
  else. The app bar's toggle, ⌘E and the command palette's *Toggle edit mode*
  are gone.
- The details drawer shows the readable view. A View/Edit toggle in its
  header, the same pair of icons as the former app bar toggle, switches it
  to the form of the selected element, submodel or concept description;
  selecting something else switches back. The form opens by itself for a
  selection with unapplied changes, and the submodel page's *Edit* opens it
  as well. The tree row menu has no *Edit submodel*: selecting the
  submodel does the same.
- Structure actions stay in the tree row's menu, and add and import buttons
  stay where they were.
- A right-click on a shell or submodel in its list opens that item's actions
  at the pointer, the same as its page header's, and highlights the row
  while the menu is open. The open page stays; only *Edit* and *Convert*
  open the item, whose page then carries them out.
- Apps keep `context.mode`. Studio sets it to `edit` wherever the target
  allows writes (`target.write`), and to `view` elsewhere and in embedded
  views. Studio's server still refuses structural writes in `view`
  (`app_edit_mode_required`), so existing apps keep working unchanged.
- `context.mode: edit` means that the app may offer edits; each app decides
  how. The Digital Nameplate, Contacts and Technical Data apps keep their
  view as it is. A pencil beside a value changes it in a small form at the
  pencil; a value the view combines from several elements (an address, the
  versions, a heading, a class) has one pencil, whose form has a field for
  each and one Save (the app kit's `useFieldsEditor`). Apps
  that act on the target (BOM, File System, Asset Interfaces) show their
  actions where editing is allowed.
- A read-only deployment (`STUDIO_READ_ONLY`) does not depend on the apps:
  apps get `target.write: false` and `mode: view`, and Studio's server
  refuses every write from an app, so an app that shows edit controls
  anyway cannot change anything.

## Consequences

- Users of a package or a writable infrastructure change values without
  switching first: one click on *Edit* per element instead of one switch for
  the window.
- A user with write rights sees add, import and delete controls all the
  time. Read-only deployments and users without rights see none, as before.
- Apps no longer start in a read-only state on writable targets. An app that
  wants a read-only presentation decides that itself, as the bundled data
  sheet apps do with their pencils. The app kit is unchanged.
- `app_edit_mode_required` now means that the target does not allow writes
  or that the view is embedded; its texts say so.
- UX-006 is reworded and APP-021 (apps asking for edit mode) is superseded.

## Alternatives considered

- **A single pencil button in the drawer:** it changes state like a toggle
  but does not show the state it is in; the project shows such choices as a
  `v-btn-toggle`.
- **Keep the mode, start in edit mode on the desktop:** two behaviours for
  the same control, and the hosted problem stays.
- **The drawer is always the form where the user may edit:** fastest for
  editing packages, but every page with write rights reads like a form.
- **Values become fields when clicked, other attributes behind Edit:** easier
  to use, but each value type needs its own inline editor. It can follow
  later without changing this decision.
