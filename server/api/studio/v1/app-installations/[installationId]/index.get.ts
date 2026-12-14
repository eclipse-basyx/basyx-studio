// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AppInstallation } from '#shared/contract'
import { describeInstallation, getInstallation } from '~~/server/lib/apps/store'
import { requireActor } from '~~/server/utils/auth'
import { defineStudioHandler, routeParam } from '~~/server/utils/handler'
import { useStudio } from '~~/server/utils/studio'

export default defineStudioHandler(async (event): Promise<AppInstallation> => {
  await requireActor(event)
  const studio = await useStudio()
  return describeInstallation(studio, await getInstallation(studio, routeParam(event, 'installationId')))
})
