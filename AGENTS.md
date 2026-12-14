<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# Project Rules

## General

- Follow the existing code style and patterns.
- Use pnpm for running project commands.
- Keep code in TypeScript unless migration is required.
- Start every new file with the SPDX header of the files next to it
  (MIT, 2026 the Eclipse BaSyx Authors; see CONTRIBUTING.md). Files that
  can not carry a comment get their license in `REUSE.toml`; `reuse lint`
  must pass.

## Stack

- Framework: Nuxt 4
- UI Library: Vuetify
- Enabled Features: ESLint, Vuetify MCP, Pinia, Vue I18n, Client Hints

## UI and Vuetify

- Build the UI from Vuetify components, their props, and Vuetify utility
  classes (spacing, flex, typography, colors, overflow). Do not write custom
  CSS: no `<style>` blocks and no inline `style` attributes or bindings.
- Configure look and feel once in `vuetify.config.ts`: theme colors, global
  component `defaults` (including contextual defaults), and `aliases` for
  recurring roles such as `<v-btn-primary>` and `<v-card-pane>`. Do not
  restate a global default in a template; add or change the default instead.
- Group buttons with a bare `<v-btn-toggle>` (one choice of several) or
  `<v-btn-group>` (related actions or menus). Do not style the group or its
  buttons (`variant`, `color`, `density`, `rounded`, `border`, `divided`,
  `size`) and do not build a toggle from separate buttons with `:active`.
  In a `<v-btn-toggle>`, choices with text are `<v-btn>`; icon-only
  choices are `<v-btn-toggle-icon>` with an `aria-label` and a `v-tooltip`,
  never `<v-btn icon>` (as on the targets page, `app/pages/index.vue`).
  Icon-only actions in a `<v-btn-group>` are `<v-btn-group-icon>`, likewise
  with an `aria-label` and a `v-tooltip`, so they match the toggle's icons
  beside them. This holds in Studio and in the bundled apps, whose kit
  registers the same aliases and the `v-tooltip` directive.
  The look comes from `packages/studio-app-kit/src/vuetify-defaults.ts`.
- Menus are a `<v-menu>` with a bare `<v-list>` of `<v-list-item>`s
  (`prepend-icon`, `title`, `subtitle`), grouped by bare `<v-divider>`s
  and `<v-list-subheader>`s. Do not style the list, its items, subheaders
  or dividers (`density`, `slim`, `prepend-gap`, `bg-color`, `border`,
  `rounded`, `elevation`, `min-height`, `nav`, padding or margin classes);
  the menu defaults make every menu dense: 32 px rows, 8 px padding,
  small icons, 4 px around dividers, 24 px subheaders in label text.
  Change the look there, not in a menu. A divider separates each group:
  the item's actions, a section under a subheader, and the destructive
  actions, which come last.
- Full-screen dialogs, and app views that fill the window, run edge to
  edge: their surface is `<v-card-fullscreen>`, never a `<v-card>`, so it
  has no border and no radius.
- A look that Studio and the bundled apps share (fields, button groups,
  toggle icons, menus, full-screen surfaces) is defined once in
  `packages/studio-app-kit/src/vuetify-defaults.ts` and spread into both
  `vuetify.config.ts` and the kit's `defaults.ts`. When you add or change
  such a default in `vuetify.config.ts`, check whether apps use the same
  component; if they do, put it there instead.
- The bundled apps (`apps/`) have their own Vuetify instance, set up by
  `@basyx/studio-app-kit` (`packages/studio-app-kit`), which they import
  like an app from another repository. Its defaults are in
  `packages/studio-app-kit/src/defaults.ts`, and the rules above apply
  there too. Studio's Vuetify Sass settings are in the kit's
  `settings.scss` and shared with the apps (ADR 0043).
- A click in Studio's page never reaches an app's frame, and a click in a
  frame never reaches Studio's page, so Vuetify cannot see it to close a
  menu. Apps mount with the kit's `mountApp`, which closes the app's menus
  when the focus leaves its frame (`closeMenusOnBlur` from
  `@basyx/studio-sdk`); an app that mounts its UI itself, such as the
  examples in `examples/apps`, calls `closeMenusOnBlur()`. Studio does the
  same for its own menus when the focus moves into a frame
  (`app/plugins/frame-clicks.client.ts`).
- Vue single-file components are ordered `<template>`, `<script>`, `<style>`.
- ESLint enforces these rules (`eslint.config.js`); restated defaults are
  derived from `vuetify.config.ts` and the kit's `defaults.ts`
  automatically.

## End-to-end tests

- After resizing a window, wait for the rendered behavior under test with
  Playwright's retrying assertions. The viewport size can update before the
  layout and native window controls settle.
- When comparing element positions or sizes, read all related bounds in one
  browser evaluation per assertion attempt. Use a bounded `expect.poll` or
  `toPass` for asynchronous layout. Keep every edge and visibility check
  that defines the expected behavior.
- Avoid fixed sleeps and whole-test retries as substitutes for observable
  readiness. Verify changes to platform-specific behavior on the affected
  platform.
- Click into app frames with `clickInFrame` (`test/e2e/web/support.ts`),
  not `click()` on a frame locator. App frames run out of process: a click
  right after Playwright scrolls them into view can go to Studio's page.

## Server code

- Route handlers, server middleware, and `server/utils` import their helpers
  explicitly from `nuxt/server` (Nuxt 4.6+), so the same code runs on Nuxt 4
  (Nitro v2) and Nuxt 5 (Nitro v3). Do not use h3's auto-imported helpers.
- Import project server utilities explicitly (`~~/server/utils/...`) instead
  of relying on Nitro auto-imports.
- Keep domain logic in `server/lib`: it must not import `nuxt/server`, `h3`,
  or Nitro, so it stays unit-testable and runtime-independent.
- Nitro-specific APIs that `nuxt/server` does not cover (storage and server
  assets, plugins, caching) belong only in `server/plugins/` and
  `server/nitro/`, and must be ported when moving to Nitro v3.
- Server middleware only extends `event.context` or throws; it never sends a
  response.

## Tooling

- The Vuetify MCP server is configured in `.mcp.json` and runs the version
  pinned in `pnpm-lock.yaml` (`@vuetify/mcp`). Use it to look up Vuetify 4
  component APIs, props, slots, and breaking changes instead of guessing.
  Tools that create bins, links, or playgrounds publish content to Vuetify's
  services; do not use them with project code.
- The official Nuxt MCP server (`https://nuxt.com/mcp`, read-only docs) is
  configured in `.mcp.json`. Use it for Nuxt 4 and Nitro questions such as
  server assets, route rules, runtime config, and module APIs.
