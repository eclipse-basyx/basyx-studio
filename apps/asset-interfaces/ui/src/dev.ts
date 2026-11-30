import type { AppContext, JsonObject } from '@basyx/studio-sdk'
import type { TestStudio } from '@basyx/studio-sdk/testing'
import { createTestStudio, memoryAas } from '@basyx/studio-sdk/testing'
import demo from '../../../../test-setup/fixtures/open/studio-asset-interfaces.json'
import idta from '../../../../test/apps/fixtures/asset-interfaces/aid-1.2.1-example.json'
import manifest from '../../studio-app.json'

// A Studio in memory for `pnpm dev`: the power meter of the test
// environment's demo (test-setup/fixtures/generate-asset-interfaces.mjs) or
// the IDTA AID 1.2.1 example. `?view=` picks the view and its submodel:
// `aid` (default), `aid-editor` (its full-screen editor), `editor` and
// `mappings` (the page for a shell, on either tab), `aimc`, `aimc-editor`,
// `aimc1`, `aimc1-editor`, `idta-aid` or `idta-aimc`. `&edit`
// switches to Studio's edit mode on a writable target.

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

export function createDevStudio (view: string, edit: boolean, context: Partial<AppContext> = {}): TestStudio {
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
      ...context,
    },
    handlers: memoryAas({ shells, submodels }).handlers,
  })
}
