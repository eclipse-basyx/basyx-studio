// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Checks the server build's database engines (ADR 0011): `.output` must run
// the installed PGlite, and carry the PostgreSQL 18 engine and its pg_dump
// beside it under their aliases for engine upgrades. Both are named
// @electric-sql/pglite; when Nitro traced the alias, it linked the old engine
// in the current one's place and the whole server ran PostgreSQL 18.
//
//   node scripts/check-server-output.mjs   after `nuxt build`

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const server = '.output/server/node_modules'
const packages = [
  { name: '@electric-sql/pglite', wasm: 'dist/pglite.wasm' },
  { name: 'pglite-pg18', wasm: 'dist/pglite.wasm' },
  { name: 'pglite-tools-pg18', wasm: 'dist/pg_dump.wasm' },
]

const version = path => JSON.parse(readFileSync(path, 'utf8')).version
const problems = []
for (const { name, wasm } of packages) {
  const built = join(server, name)
  if (!existsSync(join(built, 'package.json'))) {
    problems.push(`${built} is missing`)
    continue
  }
  const expected = version(join('node_modules', name, 'package.json'))
  const found = version(join(built, 'package.json'))
  if (found !== expected) {
    problems.push(`${built} is ${found}, not the installed ${expected}`)
  }
  if (!existsSync(join(built, wasm))) {
    problems.push(`${join(built, wasm)} is missing`)
  }
}

if (problems.length > 0) {
  console.error(`The server build's database engines are wrong:\n- ${problems.join('\n- ')}`)
  process.exitCode = 1
} else {
  console.info(`The server build carries ${packages.map(({ name }) => `${name} ${version(join(server, name, 'package.json'))}`).join(', ')}.`)
}
