<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# Notices for Eclipse BaSyx

This content is produced and maintained by the Eclipse BaSyx project.

* Project home: <https://projects.eclipse.org/projects/dt.basyx>

## Trademarks

Eclipse BaSyx is a trademark of the Eclipse Foundation.

## Copyright

All content is the property of the respective authors or their employers.
For more information regarding authorship of content, please consult the
listed source code repository logs.

## Declared Project Licenses

This program and the accompanying materials are made available under the
terms of the MIT License which is available at
<https://opensource.org/licenses/MIT>.

SPDX-License-Identifier: MIT

See [REUSE.toml](REUSE.toml) for the license of each file.

## Source Code

The project maintains the following source code repositories:

* <https://github.com/eclipse-basyx/basyx-studio>

## Third-party Content

### Content in this repository

IDTA submodel templates (CC-BY-4.0), Copyright Industrial Digital Twin
Association e.V. (IDTA). `server/lib/templates` keeps the submodel of the
Digital Nameplate, Technical Data and Handover Documentation templates and the
contact information collection of the Contact Information template.
`apps/asset-interfaces/ui/src/model/templates` keeps the submodel of the Asset
Interfaces Description and Asset Interfaces Mapping Configuration templates
(see [apps/asset-interfaces/NOTICE.md](apps/asset-interfaces/NOTICE.md)).
`test/apps/fixtures/asset-interfaces` has unmodified copies:

* <https://github.com/admin-shell-io/submodel-templates>

The JSON schema of the AAS query language and access rules (CC-BY-4.0),
Copyright Industrial Digital Twin Association e.V. (IDTA), in
`shared/search/query-schema.json`:

* <https://github.com/admin-shell-io/aas-specs-api>

A fix to Vuetify (MIT), Copyright Vuetify, LLC, in `patches`, which pnpm
applies on install:

* <https://github.com/vuetifyjs/vuetify>

The logos in `public/about-assets/organisations` are trademarks of ARENA2036
e.V., Deutsches Forschungszentrum für Künstliche Intelligenz GmbH (DFKI),
HARTING Technology Group, Hochschule für Technik und Wirtschaft Berlin (HTW
Berlin), Industrial Digital Twin Association e.V. (IDTA),
Fraunhofer-Gesellschaft zur Förderung der angewandten Forschung e.V.
(Fraunhofer IESE) and F. Hoffmann-La Roche Ltd. The photos in
`public/about-assets/people` show the contributors named on the About page.
Both are used with permission and are not under the MIT License, see
[LicenseRef-UsedWithPermission](LICENSES/LicenseRef-UsedWithPermission.txt).

### Runtime dependencies

Studio (the web server, the desktop app and the container image), its bundled
apps and the published `@basyx/*` packages use the following npm packages and
the packages they depend on. `pnpm-lock.yaml` lists the exact versions. Each
build generates the full list with the license notices of every package, which
Studio's About page shows.

Eclipse AAS Core Works and Eclipse BaSyx (MIT):

* @aas-core-works/aas-core3.1-typescript: <https://github.com/eclipse-aascw/aas-core3.1-typescript>
* aas-package3-typescript: <https://github.com/eclipse-aascw/aas-package3-typescript>
* basyx-typescript-sdk: <https://github.com/eclipse-basyx/basyx-typescript-sdk>

MIT:

* @nuxtjs/i18n: <https://github.com/nuxt-modules/i18n>
* @pinia/colada, @pinia/colada-nuxt: <https://github.com/posva/pinia-colada>
* @plantuml/core: <https://github.com/plantuml/plantuml>
* @vue-flow/background, @vue-flow/core: <https://github.com/bcakmakoglu/vue-flow>
* ajv, ajv-formats: <https://github.com/ajv-validator/ajv>
* fflate: <https://github.com/101arrowz/fflate>
* grid-layout-plus: <https://github.com/qmhc/grid-layout-plus>
* markdown-it: <https://github.com/markdown-it/markdown-it>
* monaco-editor: <https://github.com/microsoft/monaco-editor>
* nuxt: <https://github.com/nuxt/nuxt>
* openid-client: <https://github.com/panva/openid-client>
* pg: <https://github.com/brianc/node-postgres>
* pinia: <https://github.com/vuejs/pinia>
* sass: <https://github.com/sass/dart-sass>
* three: <https://github.com/mrdoob/three.js>
* undici: <https://github.com/nodejs/undici>
* uqr: <https://github.com/unjs/uqr>
* vite: <https://github.com/vitejs/vite>
* vue: <https://github.com/vuejs/core>
* vue-router: <https://github.com/vuejs/router>
* vuetify: <https://github.com/vuetifyjs/vuetify>
* vuetify-nuxt-module: <https://github.com/vuetifyjs/nuxt-module>
* wasmoon, with Lua: <https://github.com/ceifa/wasmoon>
* zod: <https://github.com/colinhacks/zod>

Apache-2.0:

* @agentclientprotocol/claude-agent-acp: <https://github.com/agentclientprotocol/claude-agent-acp>
* @agentclientprotocol/codex-acp: <https://github.com/agentclientprotocol/codex-acp>
* @agentclientprotocol/sdk: <https://github.com/agentclientprotocol/typescript-sdk>
* @electric-sql/pglite, @electric-sql/pglite-tools: <https://github.com/electric-sql/pglite>
* @mdi/font: <https://github.com/Templarian/MaterialDesign-Webfont>
* drizzle-orm: <https://github.com/drizzle-team/drizzle-orm>
* echarts: <https://github.com/apache/echarts>
  (Apache ECharts, Copyright 2017-2026 The Apache Software Foundation. This
  product includes software developed at The Apache Software Foundation,
  <https://www.apache.org/>. Parts of it come from d3, BSD-3-Clause:
  <https://github.com/d3/d3>)
* jsqr: <https://github.com/cozmo/jsQR>
* pdfjs-dist: <https://github.com/mozilla/pdf.js>

ISC:

* semver: <https://github.com/npm/node-semver>
* yaml: <https://github.com/eemeli/yaml>

MPL-2.0 OR Apache-2.0:

* dompurify: <https://github.com/cure53/DOMPurify>

MPL-2.0:

* web-ifc: <https://github.com/ThatOpen/engine_web-ifc>

LGPL-2.1:

* occt-import-js: <https://github.com/kovacsv/occt-import-js>

BSD-3-Clause:

* zrender: <https://github.com/ecomfe/zrender>

BSD-3-Clause OR GPL-2.0:

* node-forge: <https://github.com/digitalbazaar/forge>

The desktop app is built on Electron (MIT), which includes Chromium and its
notices. The desktop app and the container image include Deno (MIT), which
runs the backends of apps, and the container image is based on the Node.js
image (MIT) on Debian:

* <https://github.com/electron/electron>
* <https://github.com/denoland/deno>
* <https://github.com/nodejs/docker-node>

Proprietary, "© Anthropic PBC. All rights reserved. Use is subject to the
Legal Agreements outlined here: <https://code.claude.com/docs/en/legal-and-compliance>",
not an open source license. The Claude adapter of the App Builder
(@agentclientprotocol/claude-agent-acp) depends on it. Studio ships it
without the Claude Code binary and runs the `claude` that the user installed:

* @anthropic-ai/claude-agent-sdk: <https://github.com/anthropics/claude-agent-sdk-typescript>
