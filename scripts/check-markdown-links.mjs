// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// Checks the links of every Markdown file in the repository: relative links,
// anchors and external URLs, with the settings in .markdown-link-check.json.
//
//   pnpm lint:links             every tracked Markdown file
//   pnpm lint:links <file>…     only these files
//
// Files come from git, so build output and other untracked files are skipped.
// The release-notes template is skipped: its links hold placeholders.
// npmjs.com answers automated requests with 403, so its links are not checked.
//
// markdown-link-check retries only on 429. GitHub also answers bursts of
// requests from CI runners with 503, so when every dead link of a run is
// such a temporary server error, the files with dead links are checked
// again after a pause; any other status fails at once.

import { execFileSync, spawnSync } from 'node:child_process'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'

const temporaryStatuses = new Set([429, 500, 502, 503, 504])
const pausesSeconds = [30, 60]

let files = process.argv.length > 2
  ? process.argv.slice(2)
  : execFileSync('git', ['ls-files', '-z', '*.md'], { encoding: 'utf8' }).split('\0').filter(file => file && file !== '.github/release-notes.md')

/** One run of markdown-link-check, its output passed through. */
function check (paths) {
  const result = spawnSync(
    'markdown-link-check',
    ['--quiet', '--retry', '--config', '.markdown-link-check.json', ...paths],
    { encoding: 'utf8', shell: process.platform === 'win32' },
  )
  if (result.error) {
    throw result.error
  }
  process.stdout.write(result.stdout ?? '')
  process.stderr.write(result.stderr ?? '')
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
  return {
    status: result.status ?? 1,
    failed: [...output.matchAll(/dead links? found in (.+) !/g)].map(match => match[1]),
    statuses: [...output.matchAll(/\[✖\] .* → Status: (\d+)/g)].map(match => Number(match[1])),
  }
}

let result = check(files)
for (const seconds of pausesSeconds) {
  const temporary = result.status !== 0 && result.failed.length > 0 && result.statuses.length > 0 && result.statuses.every(status => temporaryStatuses.has(status))
  if (!temporary) {
    break
  }
  files = result.failed
  console.log(`\nOnly temporary server errors (${[...new Set(result.statuses)].join(', ')}); checking ${files.join(', ')} again in ${seconds} s.`)
  await sleep(seconds * 1000)
  result = check(files)
}
process.exitCode = result.status
