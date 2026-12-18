// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { TargetHealth } from '#shared/contract'
import { targetHealth } from '~~/server/lib/targets/health'
import { requireActor } from '~~/server/utils/auth'
import { defineStudioHandler } from '~~/server/utils/handler'
import { useStudio } from '~~/server/utils/studio'

/** The stored connection checks of the live targets, newest first. */
export default defineStudioHandler(async (event): Promise<{ items: TargetHealth[] }> => {
  await requireActor(event)
  return { items: await targetHealth(await useStudio()) }
})
