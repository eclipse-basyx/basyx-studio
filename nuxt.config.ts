// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ElectronOptions } from 'nuxt-electron'
import { readFileSync } from 'node:fs'
import { cp, realpath } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveClaudeAdapter } from './server/lib/agents/claude-adapter'
import { legacyEnginePackages } from './shared/database-upgrade'
import { locales } from './shared/i18n/locales'

// Shown in Settings; container builds pass the snapshot or release version
// and the commit as build arguments (Dockerfile).
const packageVersion = (JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }).version

// nuxt-electron does not augment the Nuxt config type itself.
declare module '@nuxt/schema' {
  interface NuxtConfig {
    electron?: ElectronOptions
  }
}

const electronOptions: ElectronOptions = {
  disableDefaultOptions: true,
  build: [
    {
      // Main-Process entry file of the Electron App.
      entry: 'electron/main.ts',
    },
    {
      // Sandboxed preloads must be CommonJS (dist-electron/preload.cjs).
      entry: 'electron/preload.ts',
      onstart: ({ reload }) => reload(),
      vite: {
        build: {
          lib: { entry: 'electron/preload.ts', formats: ['cjs'], fileName: () => 'preload.cjs' },
        },
      },
    },
  ],
}

/** The PGlite 0.5 engine and its pg_dump, under aliases for engine upgrades (ADR 0011). */
const legacyDatabasePackages = Object.values(legacyEnginePackages)

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-12-21',
  // Off: since Nuxt 4.7, DevTools is not installed with Nuxt, and `nuxt dev`
  // shows a button to install it instead, whose glow reaches below the window
  // and lets the page scroll past the panel. Add @nuxt/devtools to use it.
  devtools: { enabled: false },

  modules: [
    '@nuxt/fonts',
    'vuetify-nuxt-module',
    '@nuxt/eslint',
    '@pinia/nuxt',
    '@nuxtjs/i18n',
    '@pinia/colada-nuxt',
  ],

  // All application fonts are shipped by Studio or its dependencies. Keeping
  // resolution local makes production and desktop builds network-independent.
  fonts: {
    provider: 'local',
  },

  $env: {
    electron: {
      ssr: false,
      modules: ['nuxt-electron'],
      electron: electronOptions,
      // The Studio Service's public URL and the RFC 8252 loopback redirect use
      // 127.0.0.1; `localhost` may bind only [::1], and the IdP's redirect
      // would then miss the dev server.
      devServer: { host: '127.0.0.1' },
      runtimeConfig: {
        studio: {
          deploymentMode: 'desktop',
        },
      },
    },
  },

  // Theme of the Overview's grid library (ADR 0032); the desktop title bar's
  // drag region, which only CSS can express.
  css: ['~/assets/styles/grid-layout.css', '~/assets/styles/title-bar.css'],

  app: {
    // The CSS layer order (public/layers.css) and the favicons are linked in
    // app.vue, under the base path that is only known at runtime
    // (STUDIO_BASE_PATH).
    head: {
      title: 'BaSyx Studio',
      meta: [
        { name: 'description', content: 'BaSyx Studio: view, edit and extend Asset Administration Shells across infrastructures and AASX packages.' },
      ],
    },
  },

  runtimeConfig: {
    studio: {
      // Overridable at runtime with NUXT_STUDIO_DEPLOYMENT_MODE.
      deploymentMode: 'hosted',
      version: process.env.STUDIO_VERSION || packageVersion,
      commit: process.env.STUDIO_COMMIT_SHA ?? '',
      buildDate: process.env.STUDIO_BUILD_DATE ?? '',
      // Path of the bundled Workspace Worker; set for `nuxt dev` by
      // modules/workspace-worker.ts, next to the server entry otherwise.
      workspaceWorker: '',
    },
  },

  vite: {
    // Classic workers, as in apps (studioApp() of the kit): the 3D viewer
    // (packages/file-viewer/src/model) starts its parser worker from the
    // script's text, which needs a self-contained script (ADR 0038).
    worker: { format: 'iife' },
  },

  routeRules: {
    // Only Studio may frame Studio pages; app frames run on other origins
    // (ADR 0017). App files set their own policy.
    '/**': { headers: { 'Content-Security-Policy': 'frame-ancestors \'self\'' } },
  },

  nitro: {
    // Bundles and styles are served gzip- and brotli-compressed, built once
    // (Lighthouse: about 1.3 MB less per first load without a compressing proxy).
    compressPublicAssets: true,
    // The ESM build of aas-core3.1-typescript uses extensionless relative
    // imports that plain Node ESM cannot load, so it must be bundled.
    externals: {
      inline: ['@aas-core-works/aas-core3.1-typescript'],
      // The App Builder starts the ACP adapters as scripts (ADR 0054); nothing
      // imports them, so tracing has to be told to copy them.
      traceInclude: [
        resolveClaudeAdapter(createRequire(import.meta.url).resolve),
        createRequire(import.meta.url).resolve('@agentclientprotocol/codex-acp/dist/index.js'),
      ],
    },
    // The PostgreSQL 18 engine that moves old desktop data (ADR 0011) is
    // @electric-sql/pglite under an alias. The server imports it by a name
    // Rollup cannot trace, so a build copies it into .output as it is
    // (`scripts/check-server-output.mjs` checks the result). Nitro v2: check
    // the hook and the tracing when moving to Nitro v3.
    hooks: {
      async compiled (nitro) {
        // `nuxt dev` loads it from node_modules; its rebuilds need no copy.
        if (nitro.options.dev) {
          return
        }
        for (const name of legacyDatabasePackages) {
          const source = await realpath(fileURLToPath(new URL(`node_modules/${name}`, import.meta.url)))
          await cp(source, join(nitro.options.output.serverDir, 'node_modules', name), { recursive: true, dereference: true })
        }
      },
    },
    serverAssets: [
      { baseName: 'migrations', dir: './database/migrations' },
      // Apps shipped with Studio (ADR 0023), packaged by `pnpm apps:bundle`.
      { baseName: 'bundled-apps', dir: './bundled-apps' },
      // The App Builder's template for new projects (ADR 0054).
      { baseName: 'app-template', dir: '../examples/apps/starter', ignore: ['node_modules/**', 'dist/**', '*.zip', '*.sig'] },
      // The sources of the bundled apps, which the App Builder copies (ADR 0054, plan P4).
      { baseName: 'bundled-app-sources', dir: '../apps', ignore: ['**/node_modules/**', '**/dist/**', '**/*.zip', '**/*.sig'] },
    ],
  },

  vuetify: {
    moduleOptions: {
      prefixComposables: ['useLayout'],
      // Studio's Vuetify Sass settings, shared with its apps (ADR 0043).
      styles: { configFile: createRequire(import.meta.url).resolve('@basyx/studio-app-kit/settings.scss') },

      ssrClientHints: {
        reloadOnFirstRequest: false,
        viewportSize: true,
        prefersColorScheme: true,
        prefersReducedMotion: true,

        prefersColorSchemeOptions: {
          useBrowserThemeOnly: false,
        },
      },
    },
    // Theme, aliases and component defaults live in vuetify.config.ts.
  },

  eslint: {
    config: {
      import: {
        package: 'eslint-plugin-import-lite',
      },
    },
  },

  // UI locales (ADR 0026): lazy-loaded Studio and Vuetify messages per
  // locale. The server renders in the locale from the i18n_redirected cookie
  // or Accept-Language, so the client hydrates in the same one.
  i18n: {
    defaultLocale: 'en',
    strategy: 'no_prefix',
    locales: locales.filter(locale => locale.available).map(({ code, language, name, base, hidden }) => ({
      code,
      // Detection falls back to the primary subtag (`de`), so a hidden dialect
      // gets a private-use tag no browser sends; `<html lang>` and Intl use
      // its real tag (app.vue, i18n.config.ts).
      language: hidden ? `x-${code}` : language,
      name,
      // A dialect loads its base locale first and overrides some of its messages.
      files: [...(base ? [`${base}.json`] : []), `${code}.json`, `vuetify/${base ?? code}.ts`],
    })),
    detectBrowserLanguage: { useCookie: true, cookieKey: 'i18n_redirected', fallbackLocale: 'en' },
    vueI18n: './i18n.config.ts',
  },
})
