import type { AppContext, JsonObject } from '@basyx/studio-sdk'
import type { TestStudio } from '@basyx/studio-sdk/testing'
import { createTestStudio, memoryAas } from '@basyx/studio-sdk/testing'
import demo from '../../../../test-setup/fixtures/open/studio-asset-interfaces.json'
import idta from '../../../../test/apps/fixtures/asset-interfaces/aid-1.2.1-example.json'
import manifest from '../../studio-app.json'

// A Studio in memory for `pnpm dev`: the power meter of the test
// environment's demo (test-setup/fixtures/generate-asset-interfaces.mjs) or
// the IDTA AID 1.2.1 example. `?view=` picks the view and its submodel:
// `aid` (default), `aimc`, `aimc1`, `idta-aid` or `idta-aimc`.

const views: Record<string, { contribution: 'aid' | 'aimc', environment: { assetAdministrationShells: JsonObject[], submodels: JsonObject[] }, idShort: string }> = {
  'aid': { contribution: 'aid', environment: demo, idShort: 'AssetInterfacesDescription' },
  'aimc': { contribution: 'aimc', environment: demo, idShort: 'AssetInterfacesMappingConfiguration' },
  'aimc1': { contribution: 'aimc', environment: demo, idShort: 'AssetInterfacesMappingConfigurationV1' },
  'idta-aid': { contribution: 'aid', environment: idta as never, idShort: 'AssetInterfacesDescription' },
  'idta-aimc': { contribution: 'aimc', environment: idta as never, idShort: 'AssetInterfacesMappingConfiguration' },
}

export function createDevStudio (view: string, context: Partial<AppContext> = {}): TestStudio {
  const chosen = views[view] ?? views.aid!
  const { assetAdministrationShells: shells, submodels } = chosen.environment
  const submodel = submodels.find(item => item.idShort === chosen.idShort)!
  const semanticId = (submodel.semanticId as { keys: Array<{ value: string }> } | undefined)?.keys[0]?.value ?? null
  return createTestStudio({
    manifest,
    context: {
      contribution: { kind: 'submodelView', id: chosen.contribution },
      target: { id: 'demo', name: 'Demo target', write: false, persistence: 'immediate' },
      shell: { id: String(shells[0]!.id) },
      submodel: { id: String(submodel.id), semanticId },
      ...context,
    },
    handlers: memoryAas({ shells, submodels }).handlers,
  })
}
