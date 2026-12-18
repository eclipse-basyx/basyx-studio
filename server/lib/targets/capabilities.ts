// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { TargetCapabilities } from '#shared/contract'
import type { InfrastructureRecord } from '../infrastructures'
import { serviceUrl } from '#shared/contract'
import { environmentUrl } from '../infrastructures'
import { announcedFeatures } from './profiles'

/**
 * Capabilities of a live infrastructure: what its configured endpoints offer
 * and what its services announce in `/description` (MVP-4 plan, I6).
 */
export function liveCapabilities (record: Pick<InfrastructureRecord, 'endpoints' | 'template' | 'serviceProfiles' | 'security' | 'listSource'>): TargetCapabilities {
  const environment = environmentUrl(record) !== undefined
  const announced = announcedFeatures(record)
  const registry = serviceUrl(record, 'aasRegistry') !== undefined
  const repository = serviceUrl(record, 'aasRepository') !== undefined
  const listSource = registry && (record.listSource === 'registry' || !repository) ? 'registry' : 'repository'
  // Queries run where the list comes from, else on the other AAS service that can.
  const queryable = { registry: announced.query.aasRegistry, repository: announced.query.aasRepository }
  const other = listSource === 'registry' ? 'repository' : 'registry'
  const queryTarget = queryable[listSource] ? listSource : (queryable[other] ? other : null)
  // Submodels on their own: from the list source where both services exist,
  // else from the one there is. Without either they are reached only
  // through a shell (EndpointResolver), and the submodel view is hidden.
  const submodelRegistry = serviceUrl(record, 'submodelRegistry') !== undefined
  const submodelRepository = serviceUrl(record, 'submodelRepository') !== undefined
  const submodelListSource = submodelRegistry && (record.listSource === 'registry' || !submodelRepository)
    ? 'registry'
    : (submodelRepository ? 'repository' : null)
  return {
    write: true,
    writeStructure: true,
    createResources: true,
    // BaSyx Go returns named children by name; only list items keep a position.
    orderedChildren: false,
    undo: false,
    persistence: 'immediate',
    deleteShells: true,
    files: true,
    operations: true,
    conceptDescriptions: serviceUrl(record, 'conceptDescriptionRepository') !== undefined,
    conceptDescriptionSearch: announced.query.conceptDescriptionRepository ? 'query' : 'filter',
    search: queryTarget ? 'query' : 'filter',
    queryTarget,
    elementSearch: announced.query.submodelRepository,
    discovery: serviceUrl(record, 'aasDiscovery') !== undefined,
    export: environment,
    upload: environment,
    history: announced.history,
    changeFeed: announced.changeFeed,
    // Grants and rights mean something only when the target sees the user (D15).
    sharing: announced.rebac && record.security.mode === 'delegated_user',
    listSource,
    submodelListSource,
    // The submodel registry announces no query profile Studio knows; queries run on the repository.
    submodelSearch: submodelRepository && announced.query.submodelRepository ? 'query' : 'filter',
  }
}

/** The deployment's switches that narrow capabilities (ADR 0035). */
export interface CapabilityRestrictions {
  /** STUDIO_READ_ONLY: nothing on any target changes. */
  readOnly: boolean
  /** STUDIO_ALLOW_UPLOADS=false: no file uploads to targets. */
  uploads: boolean
}

/**
 * The capabilities a deployment allows. The UI hides what a target cannot do,
 * and routes check the same capabilities, so a switch both hides and blocks.
 */
export function restrictCapabilities (capabilities: TargetCapabilities, restrictions: CapabilityRestrictions): TargetCapabilities {
  if (restrictions.readOnly) {
    return { ...capabilities, write: false, writeStructure: false, createResources: false, deleteShells: false, upload: false, operations: false, sharing: false }
  }
  return restrictions.uploads ? capabilities : { ...capabilities, upload: false }
}

/** Desktop AASX workspaces: local editing without server-only features (D13). */
export const workspaceCapabilities: TargetCapabilities = {
  write: true,
  writeStructure: true,
  createResources: true,
  orderedChildren: true,
  undo: true,
  persistence: 'explicit_save',
  deleteShells: true,
  files: true,
  operations: false,
  conceptDescriptions: true,
  conceptDescriptionSearch: 'expression',
  search: 'expression',
  queryTarget: null,
  elementSearch: true,
  discovery: false,
  // Studio writes the export (package editing plan, E4); imports are copies.
  export: true,
  upload: false,
  history: false,
  changeFeed: false,
  sharing: false,
  listSource: 'repository',
  submodelListSource: 'repository',
  submodelSearch: 'expression',
}
