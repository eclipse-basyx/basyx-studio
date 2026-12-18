// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { InfrastructureDetection } from '#shared/contract'
import { detectInfrastructure } from '~~/server/lib/infrastructure-detection'
import { requireAdmin, requireCsrf } from '~~/server/utils/auth'
import { defineStudioHandler, readValidated } from '~~/server/utils/handler'
import { useStudio } from '~~/server/utils/studio'
import { infrastructureDetectionRequestSchema } from '#shared/contract'

/** Asks a pasted address what it serves, for the Add infrastructure dialog. */
export default defineStudioHandler(async (event): Promise<InfrastructureDetection> => {
  await requireAdmin(event)
  await requireCsrf(event)
  const { url, allowPrivateNetwork } = await readValidated(event, infrastructureDetectionRequestSchema)
  return detectInfrastructure(await useStudio(), url, allowPrivateNetwork)
})
