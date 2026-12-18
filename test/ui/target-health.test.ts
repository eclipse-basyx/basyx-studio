// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ConnectionCheck, TargetHealth } from '#shared/contract'
import { expect, it } from 'vitest'
import { failingSince } from '../../app/utils/target-health'

function check (time: string, repository: boolean, registry: boolean): ConnectionCheck {
  const details = { status: null, latencyMs: null, error: null }
  return {
    checkedAt: `2026-01-01T${time}:00Z`,
    endpoints: [
      { type: 'aasRepository', reachable: repository, ...details },
      { type: 'aasRegistry', reachable: registry, ...details },
    ],
  }
}

it('counts only consecutive checks with the same failing endpoints', () => {
  const target: TargetHealth = { targetId: 'plant', probedAt: null, template: 'full', services: [], checks: [] }
  expect(failingSince(target)).toBeNull()
  target.checks.unshift(check('09:20', false, false), check('09:15', false, false), check('09:00', true, false))
  expect(failingSince(target)).toBe('2026-01-01T09:15:00Z')
  target.checks.unshift(check('09:30', true, false), check('09:25', false, true))
  expect(failingSince(target)).toBe('2026-01-01T09:30:00Z')
  target.checks.unshift(check('09:35', true, true))
  expect(failingSince(target)).toBeNull()
})
