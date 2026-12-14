// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { SubmodelSummary, TargetCapabilities } from '#shared/contract'
import type { AasCallContext } from '~~/server/lib/apps/calls'
import type { AasTarget } from '~~/server/lib/targets/aas-target'
import type { WorkspaceWorkerClient } from '~~/server/lib/workspaces/client'
import type { WorkspaceInfo } from '~~/server/lib/workspaces/protocol'
import { describe, expect, it, vi } from 'vitest'
import { executeAasMethod, findScanPages } from '~~/server/lib/apps/calls'
import { WorkspaceManager } from '~~/server/lib/workspaces/manager'
import { WorkspaceWorker } from '~~/server/lib/workspaces/worker'
import { workspaceIdScheme } from '#shared/aas/identifiers'
import { appMethodParamsSchemas, noCapabilities } from '#shared/contract'
import { parseSearch, submodelSearchFields } from '#shared/search/expression'

// `studio.aas.findSubmodels` (app API 0.1.18): the submodels with a semantic
// ID, by a target's search where it has one, else by filtering its list.

const nameplate = 'https://admin-shell.io/idta/nameplate/3/0/Nameplate'
const noSync = async () => ({ registry: false, submodelRegistry: false, discovery: false })
const contextOf = (target: AasTarget): AasCallContext => ({ target, idScheme: { type: 'iri', prefix: 'https://example.com/ids/' }, syncPlan: noSync })

function row (id: string, semanticId: string | null): SubmodelSummary {
  return { key: id, id, idShort: null, displayName: [], description: [], kind: 'Instance', semanticId, administration: null }
}

/** A target without a search whose submodel list has `rows`, paged by an offset cursor. */
function listTarget (rows: SubmodelSummary[], capabilities: Partial<TargetCapabilities> = {}) {
  return {
    capabilities: { ...noCapabilities, submodelListSource: 'repository', ...capabilities },
    listSubmodels: vi.fn(async (limit: number, cursor: string | undefined) => {
      const start = cursor ? Number(cursor) : 0
      const next = start + limit < rows.length ? String(start + limit) : null
      return { items: rows.slice(start, start + limit), page: { nextCursor: next, hasMore: next !== null } }
    }),
    searchSubmodels: vi.fn(),
    submodelOwners: vi.fn(async (ids: string[]) => ({
      shells: Object.fromEntries(ids.map(id => [id, [{ id: `${id}:shell` }]])),
      method: 'scan' as const,
      complete: false,
      scanned: 1000,
    })),
  } as unknown as AasTarget & { listSubmodels: ReturnType<typeof vi.fn>, searchSubmodels: ReturnType<typeof vi.fn>, submodelOwners: ReturnType<typeof vi.fn> }
}

describe('findSubmodels', () => {
  it('filters the submodel list, resumes within a page and finds every match once', async () => {
    // 250 rows, every 7th a nameplate: 36 matches over three pages of the list.
    const rows = Array.from({ length: 250 }, (_, index) => row(`urn:sm:${index}`, index % 7 === 0 ? nameplate : 'urn:other'))
    const target = listTarget(rows)
    const found: string[] = []
    let cursor: string | undefined
    let calls = 0
    do {
      const page = await executeAasMethod(contextOf(target), 'studio.aas.findSubmodels', { semanticId: nameplate, limit: 10, cursor })
      expect(page.items.length).toBeLessThanOrEqual(10)
      found.push(...page.items.map(item => item.id))
      cursor = page.page.nextCursor ?? undefined
      expect(page.page.hasMore).toBe(cursor !== undefined)
      calls++
    } while (cursor && calls < 20)
    expect(found).toEqual(rows.filter(item => item.semanticId === nameplate).map(item => item.id))
    expect(target.listSubmodels).toHaveBeenCalledWith(100, undefined)
  })

  it('maps the shells that reference the items and says whether they are all known', async () => {
    const target = listTarget([row('urn:sm:a', nameplate), row('urn:sm:b', 'urn:other')])
    expect(await executeAasMethod(contextOf(target), 'studio.aas.findSubmodels', { semanticId: nameplate })).toEqual({
      items: [{ id: 'urn:sm:a', idShort: null, semanticId: nameplate, status: 'available', shellIds: ['urn:sm:a:shell'] }],
      page: { nextCursor: null, hasMore: false },
      shellsComplete: false,
    })
    expect(target.submodelOwners).toHaveBeenCalledWith(['urn:sm:a'])
  })

  it('returns a short page after reading at most findScanPages pages of the list', async () => {
    const rows = Array.from({ length: (findScanPages + 5) * 100 }, (_, index) => row(`urn:sm:${index}`, index === findScanPages * 100 + 3 ? nameplate : null))
    const target = listTarget(rows)
    const first = await executeAasMethod(contextOf(target), 'studio.aas.findSubmodels', { semanticId: nameplate })
    expect(first.items).toEqual([])
    expect(first.page.hasMore).toBe(true)
    expect(target.listSubmodels).toHaveBeenCalledTimes(findScanPages)
    const second = await executeAasMethod(contextOf(target), 'studio.aas.findSubmodels', { semanticId: nameplate, cursor: first.page.nextCursor! })
    expect(second.items.map(item => item.id)).toEqual([`urn:sm:${findScanPages * 100 + 3}`])
    expect(second.page.hasMore).toBe(false)
  })

  it('asks the target\'s search for an exact semantic ID where it has one', async () => {
    const target = listTarget([], { submodelSearch: 'query' })
    target.searchSubmodels.mockResolvedValue({ items: [row('urn:sm:a', 'urn:x "quoted" y')], page: { nextCursor: 'next', hasMore: true }, endpoint: 'repository' })
    const page = await executeAasMethod(contextOf(target), 'studio.aas.findSubmodels', { semanticId: 'urn:x "quoted" y', limit: 5, cursor: 'c' })
    expect(page.page).toEqual({ nextCursor: 'next', hasMore: true })
    const [search, limit, cursor] = target.searchSubmodels.mock.calls[0]!
    expect([limit, cursor]).toEqual([5, 'c'])
    expect(parseSearch(search.expression, submodelSearchFields)).toEqual({ text: '', filters: [{ field: 'semanticId', operator: 'equals', value: 'urn:x "quoted" y' }] })
    expect(target.listSubmodels).not.toHaveBeenCalled()
  })

  it('refuses targets that reach submodels only through shells, and cursors it did not return', async () => {
    await expect(executeAasMethod(contextOf(listTarget([], { submodelListSource: null })), 'studio.aas.findSubmodels', { semanticId: nameplate }))
      .rejects
      .toMatchObject({ code: 'unsupported_operation' })
    await expect(executeAasMethod(contextOf(listTarget([])), 'studio.aas.findSubmodels', { semanticId: nameplate, cursor: 'not-ours' }))
      .rejects
      .toMatchObject({ code: 'invalid_request' })
  })

  it('validates its parameters as other list calls do', () => {
    const schema = appMethodParamsSchemas['studio.aas.findSubmodels']
    expect(schema.parse({ semanticId: nameplate })).toEqual({ semanticId: nameplate, limit: 50 })
    expect(schema.safeParse({}).success).toBe(false)
    expect(schema.safeParse({ semanticId: nameplate, limit: 201 }).success).toBe(false)
    expect(schema.safeParse({ semanticId: nameplate, other: true }).success).toBe(false)
  })

  it('finds submodels in an AASX workspace with the shells that reference them', async () => {
    const worker = new WorkspaceWorker()
    const manager = new WorkspaceManager({ request: (request: Parameters<WorkspaceWorker['handle']>[0]) => worker.handle(request), close: () => {} } as unknown as WorkspaceWorkerClient)
    const { workspaceId } = await worker.handle({ op: 'create' }) as WorkspaceInfo
    const context: AasCallContext = { target: manager.target(workspaceId), idScheme: workspaceIdScheme, syncPlan: noSync }
    const semanticId = { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: nameplate }] }
    const { shell, steps } = await executeAasMethod(context, 'studio.aas.createShell', {
      shell: { idShort: 'Pump' },
      submodels: [{ idShort: 'Nameplate', semanticId }, { idShort: 'Other' }],
    })
    const alone = await executeAasMethod(context, 'studio.aas.createSubmodel', { submodel: { idShort: 'Spare', semanticId } })
    const page = await executeAasMethod(context, 'studio.aas.findSubmodels', { semanticId: nameplate })
    expect(page.items).toEqual([
      { id: steps.find(step => step.resource === 'submodel')!.id, idShort: 'Nameplate', semanticId: nameplate, status: 'available', shellIds: [String(shell.id)] },
      { id: alone.submodelId, idShort: 'Spare', semanticId: nameplate, status: 'available', shellIds: [] },
    ])
    expect(page).toMatchObject({ page: { hasMore: false }, shellsComplete: true })
  })
})
