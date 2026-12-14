// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Writes the templates the app creates submodels from: the submodel of the
// IDTA AID 1.2.1 and AIMC 2.0.1 templates (CC BY 4.0, admin-shell-io/
// submodel-templates, kept in test/apps/fixtures/asset-interfaces/), without
// the template's shell and concept descriptions, as compact JSON. The result
// is a modified copy of the templates; NOTICE.md in the app says so.
//
// Run with: pnpm --filter @basyx/studio-app-asset-interfaces templates

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const fixtures = join(app, '..', '..', 'test', 'apps', 'fixtures', 'asset-interfaces')
const output = join(app, 'ui', 'src', 'model', 'templates')

for (const [source, target] of [['aid-1.2.1-template.json', 'aid-1.2.1.json'], ['aimc-2.0.1-template.json', 'aimc-2.0.1.json']]) {
  const environment = JSON.parse(readFileSync(join(fixtures, source), 'utf8'))
  const [submodel] = environment.submodels
  writeFileSync(join(output, target), `${JSON.stringify(submodel)}\n`)
  console.info(`${target}: ${submodel.submodelElements.length} elements`)
}
