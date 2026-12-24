// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AppContext, JsonObject } from '@basyx/studio-sdk'
import type { TestStudio } from '@basyx/studio-sdk/testing'
import { connectionsHandler, createTestStudio, memoryAas } from '@basyx/studio-sdk/testing'
import demo from '../../../../test-setup/fixtures/open/studio-asset-interfaces.json'
import idta from '../../../../test/apps/fixtures/asset-interfaces/aid-1.2.1-example.json'
import manifest from '../../studio-app.json'

// A Studio in memory for `pnpm dev`: the power meter of the test
// environment's demo (test-setup/fixtures/generate-asset-interfaces.mjs) or
// the IDTA AID 1.2.1 example. `?view=` picks the view and its submodel:
// `aid` (default), `aid-editor` (its full-screen editor), `editor` and
// `mappings` (the page for a shell, on either tab), `aimc`, `aimc-editor`,
// `aimc1`, `aimc1-editor`, `idta-aid` or `idta-aimc`. `&edit`
// switches to Studio's edit mode on a writable target, `&datalink` binds a
// DataLink that answers with made-up values and statuses (ADR 0062, 0064).

const views: Record<string, { contribution: 'aid' | 'aimc' | 'editor', environment: { assetAdministrationShells: JsonObject[], submodels: JsonObject[] }, idShort: string, fullscreen?: boolean, subPath?: string }> = {
  'aid': { contribution: 'aid', environment: demo, idShort: 'AssetInterfacesDescription' },
  'aid-editor': { contribution: 'aid', environment: demo, idShort: 'AssetInterfacesDescription', fullscreen: true },
  'editor': { contribution: 'editor', environment: demo, idShort: 'AssetInterfacesDescription' },
  'aimc': { contribution: 'aimc', environment: demo, idShort: 'AssetInterfacesMappingConfiguration' },
  'aimc-editor': { contribution: 'aimc', environment: demo, idShort: 'AssetInterfacesMappingConfiguration', fullscreen: true },
  'aimc1-editor': { contribution: 'aimc', environment: demo, idShort: 'AssetInterfacesMappingConfigurationV1', fullscreen: true },
  'mappings': { contribution: 'editor', environment: demo, idShort: 'AssetInterfacesMappingConfiguration', subPath: 'mappings' },
  'aimc1': { contribution: 'aimc', environment: demo, idShort: 'AssetInterfacesMappingConfigurationV1' },
  'idta-aid': { contribution: 'aid', environment: idta as never, idShort: 'AssetInterfacesDescription' },
  'idta-aimc': { contribution: 'aimc', environment: idta as never, idShort: 'AssetInterfacesMappingConfiguration' },
}

/** The IDs of the sources or sinks of a MappingConfiguration in AAS JSON. */
function idsIn (element: unknown, idShort: string): string[] {
  if (Array.isArray(element)) {
    return element.flatMap(child => idsIn(child, idShort))
  }
  const item = element as { idShort?: string, value?: unknown } | null
  return item?.idShort === idShort && typeof item.value === 'string' ? [item.value] : idsIn(item?.value ?? [], idShort)
}

const datalink = connectionsHandler({
  datalink: {
    browse: ({ body }) => {
      const { node, filter } = body as { node?: string, filter?: string }
      if (filter !== undefined) {
        return { body: { truncated: false, nodes: [], topics: [
          { topic: 'pm200/power', href: '/pm200/power', type: 'number' },
          { topic: 'pm200/state', href: '/pm200/state', type: 'string', contentType: 'text/plain' },
        ] } }
      }
      return node
        ? { body: { truncated: false, nodes: ['Temperature', 'Voltage'].map(name => ({ nodeId: `${node}.${name}`, href: `?id=${node}.${name}`, browseName: `2:${name}`, browsePath: `/Objects/2:Device/2:${name}`, displayName: name, nodeClass: 'Variable', dataType: 'Double', type: 'number', readable: true })) } }
        : { body: { truncated: false, nodes: [{ nodeId: 'ns=2;s=Device', href: '?id=ns=2;s=Device', browseName: '2:Device', browsePath: '/Objects/2:Device', displayName: 'Device', nodeClass: 'Object' }] } }
    },
    read: () => ({ body: { value: 230.4 } }),
    dryRun: ({ body }) => {
      const { mapping, values } = body as { mapping: unknown, values?: Record<string, unknown> }
      // With `values`, the mapping writes to assets: each sink gets the request DataLink would send.
      const request = (index: number) => values && { binding: 'opcua', target: 'opc.tcp://pm-200:4840', node: 'ns=2;s=Device.Temperature', dataType: 'Double', payload: String(230 + index) }
      return { body: { sources: idsIn(mapping, 'SourceId').map((id, index) => index === 1 && !values ? { id, error: 'the address is not on the allowlist' } : { id, value: values?.[id] ?? 230 + index }), sinks: idsIn(mapping, 'SinkId').map((id, index) => ({ id, value: String(230 + index), request: request(index) })) } }
    },
    listMappings: () => ({ body: { mappings: [
      { id: 'urn:studio:test:sm:asset-interfaces:aimc#0', state: 'running', since: '2026-12-16T08:00:00Z',
        sourceValues: {
          power_total: { value: 1830.5, at: '2026-12-16T08:11:00Z', receivedAt: '2026-12-16T08:11:00Z' },
          energy_total: { value: 15_422.8, at: '2026-12-16T08:11:11Z', receivedAt: '2026-12-16T08:11:11Z' },
        },
        sourceFreshness: { power_total: { reason: 'silence', age: '12s', limit: '5s', since: '2026-12-16T08:11:05Z' } },
        outputs: {
          power_total: { inputs: ['power_total'], dependencies: 'direct', freshness: 'stale', reason: 'stale', quality: 'Unknown', receivedAt: '2026-12-16T08:11:00Z', writtenAt: '2026-12-16T08:11:01Z' },
          energy_total: { inputs: ['energy_total'], dependencies: 'direct', freshness: 'fresh', quality: 'Unknown', receivedAt: '2026-12-16T08:11:11Z', evaluatedAt: '2026-12-16T08:11:11Z', writtenAt: '2026-12-16T08:11:01Z' },
        },
        sinkValues: { power_total: { value: '1830.5', at: '2026-12-16T08:11:01Z' }, energy_total: { value: '15422.8', at: '2026-12-16T08:11:01Z' } },
      },
      { id: 'urn:studio:test:sm:asset-interfaces:aimc#2', state: 'failing', since: '2026-12-16T09:30:00Z', error: 'the device did not answer' },
      { id: 'urn:studio:test:sm:asset-interfaces:aimc#4', state: 'running', since: '2026-12-16T10:00:00Z', deviceSinks: {
        Total: { binding: 'opcua', target: 'opc.tcp://pm-200:4840', node: 'ns=2;s=Device.Temperature', last: { value: 1830.5, at: '2026-12-16T10:05:00Z' }, result: 'refused', resultAt: '2026-12-16T10:05:00Z', answer: 'BadOutOfRange' },
      } },
    ] } }),
  },
})

export function createDevStudio (view: string, edit: boolean, context: Partial<AppContext> = {}, bindDataLink = false): TestStudio {
  const chosen = views[view] ?? views.aid!
  const { assetAdministrationShells: shells, submodels } = chosen.environment
  const submodel = submodels.find(item => item.idShort === chosen.idShort)!
  const semanticId = (submodel.semanticId as { keys: Array<{ value: string }> } | undefined)?.keys[0]?.value ?? null
  return createTestStudio({
    manifest,
    context: {
      contribution: { kind: chosen.contribution === 'editor' ? 'module' : 'submodelView', id: chosen.contribution },
      target: { id: 'demo', name: 'Demo target', write: edit, persistence: 'immediate' },
      mode: edit ? 'edit' : 'view',
      fullscreen: chosen.fullscreen ?? false,
      viewState: chosen.fullscreen ? 'editor' : '',
      subPath: chosen.subPath ?? '',
      shell: { id: String(shells[0]!.id) },
      submodel: chosen.contribution === 'editor' ? null : { id: String(submodel.id), semanticId },
      connections: { datalink: { bound: bindDataLink } },
      ...context,
    },
    handlers: { ...memoryAas({ shells, submodels }).handlers, 'studio.connections.call': datalink },
  })
}
