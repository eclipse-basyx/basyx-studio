// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Evidence } from './data-quality'

export const qualitySemanticId = 'https://github.com/eclipse-basyx/basyx-datalink/semantics/DataQuality/1/0/Submodel'

// Milliseconds lose ordering at a deadline. Keep nanoseconds through all comparisons.
export function ns (time: string) {
  return BigInt(Date.parse(time.slice(0, 19) + 'Z')) * 1_000_000n + BigInt(time.slice(20, -1).padEnd(9, '0'))
}

/** Without a combined clock bound we can warn about local expiry, never assert usability. */
export function snapshotExpiry (evidence: Evidence, now: number) {
  const until = evidence.observation.ValidUntil
  if (evidence.reportedStale) {
    return 'reportedStaleSnapshot'
  }
  if (until && BigInt(now) * 1_000_000n >= ns(until)) {
    return 'expiredSnapshot'
  }
}
