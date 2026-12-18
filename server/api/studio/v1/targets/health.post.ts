// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { TargetHealth } from '#shared/contract'
import { checkTargets } from '~~/server/lib/targets/health'
import { requireActor, requireCsrf } from '~~/server/utils/auth'
import { defineStudioHandler, readValidated } from '~~/server/utils/handler'
import { useStudio } from '~~/server/utils/studio'
import { targetHealthRequestSchema } from '#shared/contract'

/** Checks the live targets' endpoints (those not checked lately, or all) and answers every target's checks. */
export default defineStudioHandler(async (event): Promise<{ items: TargetHealth[] }> => {
  await requireActor(event)
  await requireCsrf(event)
  const { scope, targetIds } = await readValidated(event, targetHealthRequestSchema)
  return { items: await checkTargets(await useStudio(), scope, targetIds) }
})
