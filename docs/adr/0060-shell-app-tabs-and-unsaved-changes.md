<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0060: Shell apps as tabs, and unsaved changes of apps

- Status: Proposed
- Date: 2026-12-04
- Deciders: BaSyx Studio maintainers
- Requirements: UX-005, APP-024
- Amends: where shell modules are shown ([ADR 0056](0056-asset-interfaces-configurator.md)
  and the module contributions of the app manifest)

## Context

A module with `context: shell` was a link in the navigation rail. The link
appeared only while a shell was open, so the rail changed whenever the user
selected a shell, and once the module was open the page no longer showed
which shell it edited. The Asset Interfaces editor was the first such
module, and users noticed both.

The editor also kept unsaved changes in its frame. Leaving the page, or
closing the window, dropped them without a question. Studio's own editors
keep their drafts across navigation (ADR 0006), so they did not have the
problem, but nothing told Studio that an app had changes.

## Decision

- A shell module is a tab of the shell's page, after Studio's own views
  and a divider, as plugin tabs on a Backstage entity page. Studio's views
  are *Submodels*, *Overview*, *Changes* and *JSON*. A short divider sets
  the apps apart, followed by *Add a tab*, with its label where all tabs
  fit with it, in the collapsed row too. Tabs that do not fit go into a *More* tab's
  menu, as the rail folds its items: *Changes* and *JSON* first, then the
  apps, then *Overview*; the open tab stays. *More* carries the dot of an
  app with unsaved changes in its menu. Its key in the URL is
  `?tab=app:<installation>:<route>`, its sub-path `?path=`. The rail no
  longer lists shell modules; the old module address opens the tab.
- The shell's header and its tabs sit in one header above the page, edge
  to edge, in the colour of the drawers beside it (`<v-sheet-page-header>`).
  The tabs are Vuetify's own, on the header's lower edge. The header names
  the shell whichever tab is open. A submodel's page has the same header
  with its own tabs.
- The header shows the thumbnail, the title with a button that copies the
  main identifier, a meta line (idShort, kind, submodels) and the actions.
  All identifiers are in ⋮, each copied by a click; the target is left out,
  as the app bar names it. A submodel's referencing shells are a menu among
  the actions. The actions are bordered buttons of one height, none of them
  primary, with labels while the whole title fits beside them. *Edit* opens
  the form in the details drawer, which belongs to *Submodels* (*Elements*
  on a submodel's page), so it shows on that tab only; the others are about
  the whole shell and show on every tab.
- The header stays above the content, which scrolls below it. Collapsed,
  it is one line: the tabs, where they were, and the actions as icons. Its
  upper part folds away, animated, and the actions fade into the tabs'
  row; the tabs never move sideways. The row shows no thumbnail and no
  title: the shell list marks the open shell, the browser tab and the
  desktop window are named after it, the heading stays for screen
  readers, and the name is a scroll or a click away. Each
  view keeps its own state until the page is left: a view that fills the
  height (a full-page app, *JSON*) starts collapsed, as an app cannot
  scroll the header away; Studio's other views share one state, which
  follows the scrolling and collapses only where the content stays
  scrollable without the header, so it does not flap. It collapses on the
  way down and expands on the way up within the header's 96 px of the top,
  so it unfolds while the content still moves instead of after it stopped
  at the top. A toggle at the end
  of the tabs' row collapses or expands it for the open view; in a
  scrolling view the choice holds until the content is back at its top.
  Switching between views in different states animates the change. A menu
  opened from the header follows its tab while the header still moves, and
  closes only when its tab goes away.
- The tab bar never scrolls. It keeps the room for the first tab
  (*Submodels*, *Elements*), the open one and *More*, so the way back to
  the tree stays one click.
  The collapsed row's actions show only their icons, unless the content
  area is at least 1400 px wide. Where tabs fold into *More* or the row
  has no room, what the page puts beside the tabs (an app's unsaved
  changes) shows compact and the actions go into ⋮ first, as the views
  matter more and the actions are also in the expanded header; where the
  row still does not fit, the tabs show only their icons. Each step holds until the row
  is as wide as it needed, and the expanded and the collapsed row each
  keep their own. The details drawer's tabs keep scrolling, as the
  drawer's width does not change.
  On phones the bar is one tab, named after the open view, whose menu
  holds all views, apps and *Add a tab*; the collapsed row shows that tab
  and the toggle, and the expanded header a smaller
  avatar, the whole title, actions without labels (a one-word title
  cannot wrap, so a label would cut it) and no meta line. On touch-sized windows the
  expanded header's buttons keep their full height; the one-line row keeps
  a toolbar's, as it has no room for them.
- On the shell and submodel pages, the header uses the whole width in
  every view, so its tabs stay in place when the view changes. *Overview*,
  a dashboard, *JSON* and a full-page app use the whole width too. The
  element tree and *Changes* are centred, at most 1440 px wide, so a row's
  name and value stay close; an app in a card keeps the page's 1280 px.
  Left-aligned, they looked lost on wide screens. A centred view moves
  when the details pane opens.
- The headers of the list drawer, the page and the details drawer have one
  height, so their lower borders line up while the page's header is
  expanded. The list's filter chips sit on its lower edge, as the tabs.
- An app tab follows the module's `layout`: `fullPage` fills the space below
  the header, `standard` sits in a card with the page's margins. The tab has
  no list toggle in Studio's bar, as that bar toggles the shell list, so an
  app with a `list` shows its own toggle there (`context.listOpen` absent).
- A module lists the semantic IDs of the submodels it works on in
  `submodels` (app API 0.1.19). Its tab shows on shells with such a
  submodel. On other shells a *+* button next to the tabs offers it under
  *Add a tab*, e.g. to create the first such submodel; administrators also
  find *Find more apps* there. A module without `submodels` shows on every
  shell, as before.
- A tab's frame stays once it was opened, so switching between tabs keeps
  what the app shows and what it has not saved; so does the tab, also for
  an app opened from a link on a shell without its submodels. Another
  shell starts with its own tabs. A link to an app that is not installed
  shows that, in place of the app.
- An app reports its unsaved changes with `ui.setUnsavedChanges` (no
  permission, frames only). Studio marks the tab and, before a navigation
  that leaves the page, asks: *Discard and leave*, *Stay*, or *Save and
  leave* when every app with changes can save. It asks only about the
  frames the navigation removes: a shell's app tabs stay while the shell
  does, a module page's frame across its sub-paths, and any other frame,
  e.g. an Overview widget or a view in the details pane, only while the
  route's path and query stay. A newer question replaces an open one. An
  app's report holds at most 50 changes; Studio refuses a longer one, so it
  never lets the user leave unasked. An app that does not answer *Save* or
  *Discard* within 30 seconds counts as failed. An app in view mode, e.g.
  with a date in the past chosen, cannot change anything here.
- An app that registers `ui.onUnsavedAction` lets Studio save or discard
  for it: Studio sends an `action` message on the app's port and the app
  answers with `actionResult`. Where Studio shows *Save* and *Discard* for
  the open tab, `context.unsavedControl` is `true` and the app can leave
  out its own buttons. Studio shows them at the end of the tabs' row,
  after a neutral chip with the number of changes and a warning dot, set apart from the header's own
  actions by a divider; on touch-sized windows and in a crowded row as
  icons, the number as *Save*'s badge. *Discard* asks first
  (*Discard 3 changes?*, *Keep editing*), as the app drops all of them at
  once. The button of the running action spins and the other waits; when
  the app reports that it did not save or discard, Studio says so.
- Closing or reloading the window asks the browser's own question while an
  app or one of Studio's editors has unsaved changes. The desktop app asks
  it in a native dialog; after *Stay*, the next close asks about unsaved
  packages again.
- The app keeps one layout at every width. Only the shell list beside the
  page folds, by its toggle.

## Consequences

- The rail stays the same whichever shell is selected, and the shell's
  header and list stay visible while an app tab is open.
- The tab bar gets longer with each installed shell app; what does not
  fit is in *More*, one click further away.
- Apps written for the rail keep working: they become tabs on every shell
  until they declare `submodels`.
- An app that does not call `ui.setUnsavedChanges` loses its changes on
  leaving as before. The bundled Asset Interfaces app adopts it in a
  separate change.

## Alternatives considered

- **Closable tabs, as in a browser:** tabs follow the shell's data, so a
  closed tab would come back on the next visit. An added tab without data
  disappears when the user leaves the shell.
- **Keep the rail link and show the shell's name in the module:** the rail
  still changes on every selection.
- **Hide the shell list when an app tab is open, or fold it by width:**
  the page would shift as the window changes size.
- **Thumbnail and title in the collapsed row:** the tabs moved up to
  240 px to the right whenever the header collapsed, under the pointer of
  someone reaching for one, and the title, tabs and actions fought over
  one row. A fixed column for the thumbnail kept the tabs in place but
  moved them under the title in the expanded header.
