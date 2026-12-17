// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Preferences } from '#shared/contract'
import { resolveBranding } from '~~/server/lib/branding'
import { getPreferences } from '~~/server/lib/preferences'
import { requireActor } from '~~/server/utils/auth'
import { defineStudioHandler } from '~~/server/utils/handler'
import { useStudio } from '~~/server/utils/studio'
import { effectivePreferences, preferencePolicy } from '#shared/preference-policy'

/** The user's preferences in effect, with the deployment's defaults and locks (ADR 0055). */
export default defineStudioHandler(async (event): Promise<Preferences> => {
  const actor = await requireActor(event)
  const studio = await useStudio()
  const policy = preferencePolicy((await resolveBranding(studio)).settings)
  // Without login every visitor is the same user; their preferences stay in the browser (ADR 0058).
  return studio.config.anonymous ? effectivePreferences({}, policy) : getPreferences(studio, actor.subject, policy)
})
