// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { SubmodelRef } from '#shared/contract'
import type { AasTarget } from '../targets/aas-target'
import { StudioProblem } from '../problem'
import { encodeKey } from './keys'
import { firstKeyValue } from './outline'
import { administrationOf } from './submodels'

const concurrency = 6

/**
 * Resolves names and semantic IDs of submodel references. A forbidden or
 * missing submodel is reported on its entry instead of failing the whole
 * list (partial access).
 */
export async function resolveSubmodelRefs (target: AasTarget, ids: string[]): Promise<SubmodelRef[]> {
  const items: SubmodelRef[] = Array.from({ length: ids.length })
  let next = 0
  async function worker () {
    while (next < ids.length) {
      const index = next++
      const submodelId = ids[index]!
      const base = { key: encodeKey(submodelId), submodelId, idShort: null, semanticId: null }
      try {
        const metadata = await target.submodelMetadata(submodelId)
        items[index] = {
          ...base,
          idShort: typeof metadata.idShort === 'string' ? metadata.idShort : null,
          semanticId: firstKeyValue(metadata.semanticId),
          kind: typeof metadata.kind === 'string' ? metadata.kind : null,
          administration: administrationOf(metadata.administration),
          status: 'available',
        }
      } catch (error) {
        if (!(error instanceof StudioProblem)) {
          throw error
        }
        if (error.code === 'target_auth_required' || error.code === 'target_credentials_rejected') {
          throw error
        }
        const statuses: Partial<Record<typeof error.code, SubmodelRef['status']>> = {
          target_forbidden: 'forbidden',
          target_resource_not_found: 'not_found',
          descriptor_endpoint_blocked: 'blocked',
        }
        const status = statuses[error.code] ?? 'error'
        items[index] = { ...base, status }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, () => worker()))
  return items
}
