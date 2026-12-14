// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { CopyDependencies } from '#shared/contract'
import type { JsonObject } from '~~/server/lib/aas/outline'
import type { CopyContext } from '~~/server/lib/copies/execute'
import type { AasTarget } from '~~/server/lib/targets/aas-target'
import { describe, expect, it } from 'vitest'
import { toAasXml } from '~~/server/lib/aas/xml'
import { packagedFilePaths, rewriteReferences, semanticIdsOf } from '~~/server/lib/copies/content'
import { executeCopy, newCopyRun } from '~~/server/lib/copies/execute'
import { planCopy } from '~~/server/lib/copies/plan'
import { allRoots, collectEnvironment, exportEnvironment } from '~~/server/lib/copies/serialize'
import { EnvironmentReader } from '~~/server/lib/copies/source'
import { checkPastedText, parsePastedElement, parsePastedText } from '~~/server/lib/copies/text'
import { StudioProblem } from '~~/server/lib/problem'
import { WorkspaceModel } from '~~/server/lib/workspaces/model'
import { extractEnvironment, packEnvironment } from '~~/server/lib/workspaces/package'
import { copyEnvironment, copyIds, manual, memoryFiles, packageTarget } from '../support/copies'

const { shellId, nameplateId, documentsId, conceptId } = copyIds()
const scheme = { type: 'uuid', prefix: '' } as const
const dependencies: CopyDependencies = { submodels: 'referenced', conceptDescriptions: 'referenced', supplementaryFiles: 'referenced' }
const noSync = { registry: false, submodelRegistry: false, discovery: false }
const environment = () => copyEnvironment()
const targetOf = packageTarget

function packages () {
  const sourceModel = new WorkspaceModel(environment(), memoryFiles([['/aasx/manual.pdf', manual]]))
  const destinationFiles = memoryFiles()
  const destinationModel = new WorkspaceModel({ assetAdministrationShells: [], submodels: [], conceptDescriptions: [] }, destinationFiles)
  return { source: targetOf(sourceModel), destination: targetOf(destinationModel), destinationModel, destinationFiles }
}

describe('copy content', () => {
  it('finds packaged files by path, including list items, and the semantic IDs of all elements', () => {
    const [nameplate, documents] = environment().submodels as JsonObject[]
    expect(packagedFilePaths(documents!)).toEqual(['Files[0]'])
    expect([...semanticIdsOf(nameplate)]).toEqual([conceptId, 'urn:eclass:not-here'])
  })

  it('rewrites references into the copied set only', () => {
    const nameplate = (environment().submodels as JsonObject[])[0]!
    const rewritten = rewriteReferences(nameplate, new Map([[documentsId, 'urn:new:documents']]))
    const elements = rewritten.submodelElements as JsonObject[]
    expect(elements[2]).toMatchObject({ value: { keys: [{ value: 'urn:new:documents' }] } })
    expect(elements[0]).toMatchObject({ semanticId: { keys: [{ value: conceptId }] } })
  })
})

describe('copy plans', () => {
  it('lists a shell with its submodels, the concept descriptions the source has and the files', async () => {
    const { source, destination } = packages()
    const plan = await planCopy({ reader: source, roots: [{ type: 'shell', id: shellId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    expect(plan.resources.map(resource => [resource.resourceType, resource.identifier, resource.role, resource.files])).toEqual([
      ['shell', shellId, 'root', 0],
      ['submodel', nameplateId, 'dependency', 0],
      ['submodel', documentsId, 'dependency', 1],
      ['submodel', 'urn:test:sm:missing', 'dependency', 0],
      ['conceptDescription', conceptId, 'dependency', 0],
    ])
    // A dangling reference cannot be read, and is left out.
    expect(plan.resources[3]!.blocked).toBeTruthy()
    expect(plan.resources.every(resource => !resource.exists)).toBe(true)
    expect(plan.defaultCollisionPolicy).toBe('fail_without_changes')
    expect(plan.allowedCollisionPolicies).toContain('replace')
  })

  it('leaves out the submodels and concepts the user did not ask for', async () => {
    const { source, destination } = packages()
    const plan = await planCopy({ reader: source, roots: [{ type: 'shell', id: shellId }], destination, dependencies: { ...dependencies, submodels: 'none', conceptDescriptions: 'none' }, sameTarget: false, filesAllowed: true })
    expect(plan.resources.map(resource => resource.resourceType)).toEqual(['shell'])
  })
})

describe('copy execution', () => {
  it('copies a shell with its submodels, concept description and files into another package', async () => {
    const { source, destination, destinationModel, destinationFiles } = packages()
    const plan = await planCopy({ reader: source, roots: [{ type: 'shell', id: shellId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    const report = await executeCopy({ reader: source, destination, scheme, sync: noSync, dependencies, destinationShellId: null, filesAllowed: true, revisions: plan.revisions }, 'p1', plan.resources, 'fail_without_changes', new Set(), newCopyRun())

    expect(report.status).toBe('succeeded')
    expect(report.counts).toMatchObject({ planned: 4, created: 4, failed: 0 })
    // Concept descriptions first, then submodels, then the shell.
    expect(report.outcomes.map(outcome => outcome.resourceType)).toEqual(['conceptDescription', 'submodel', 'submodel', 'shell'])
    expect(destinationModel.shell(shellId).idShort).toBe('Motor')
    expect(destinationModel.conceptDescription(conceptId).idShort).toBe('SerialNumber')
    const copied = await destinationModel.attachment(documentsId, 'Files[0]')
    expect(copied.bytes).toEqual(manual.bytes)
    expect([...destinationFiles.parts.keys()]).toHaveLength(1)
    expect(report.shellKey).toBeTruthy()
  })

  it('refuses before writing when an identifier exists, and skips or replaces on request', async () => {
    const { source, destination, destinationModel } = packages()
    destinationModel.createSubmodel({ modelType: 'Submodel', id: nameplateId, idShort: 'OldNameplate' })
    const plan = await planCopy({ reader: source, roots: [{ type: 'shell', id: shellId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    expect(plan.resources.find(resource => resource.identifier === nameplateId)!.exists).toBe(true)
    expect(plan.defaultCollisionPolicy).toBe('skip_existing')
    const context = { reader: source, destination, scheme, sync: noSync, dependencies, destinationShellId: null, filesAllowed: true, revisions: plan.revisions }

    await expect(executeCopy(context, 'p1', plan.resources, 'fail_without_changes', new Set(), newCopyRun())).rejects.toMatchObject({ code: 'identifier_conflict' })
    expect(() => destinationModel.shell(shellId)).toThrow()

    const skipped = await executeCopy(context, 'p1', plan.resources, 'skip_existing', new Set(), newCopyRun())
    expect(skipped.outcomes.find(outcome => outcome.identifier === nameplateId)).toMatchObject({ status: 'skipped' })
    expect(destinationModel.submodel(nameplateId).idShort).toBe('OldNameplate')

    const replaced = await executeCopy(context, 'p2', plan.resources, 'replace', new Set(), newCopyRun())
    expect(replaced.outcomes.find(outcome => outcome.identifier === nameplateId)).toMatchObject({ status: 'replaced' })
    expect(destinationModel.submodel(nameplateId).idShort).toBe('Nameplate')
  })

  it('gives copies in the same package new identifiers and points the references at them', async () => {
    const files = memoryFiles([['/aasx/manual.pdf', manual]])
    const model = new WorkspaceModel(environment(), files)
    const target = targetOf(model)
    const plan = await planCopy({ reader: target, roots: [{ type: 'shell', id: shellId }], destination: target, dependencies, sameTarget: true, filesAllowed: true })
    expect(plan.defaultCollisionPolicy).toBe('new_identifiers')
    expect(plan.allowedCollisionPolicies).not.toContain('replace')
    const report = await executeCopy({ reader: target, destination: target, scheme, sync: noSync, dependencies, destinationShellId: null, filesAllowed: true, revisions: plan.revisions }, 'p1', plan.resources, 'new_identifiers', new Set(), newCopyRun())

    const byId = new Map(report.outcomes.map(outcome => [outcome.identifier, outcome]))
    // The concept keeps its identifier and exists already.
    expect(byId.get(conceptId)).toMatchObject({ status: 'skipped', destinationIdentifier: conceptId })
    const newShell = model.shell(byId.get(shellId)!.destinationIdentifier)
    const newNameplate = byId.get(nameplateId)!.destinationIdentifier
    const newDocuments = byId.get(documentsId)!.destinationIdentifier
    expect(newNameplate).toMatch(/^urn:uuid:/)
    expect((newShell.submodels as JsonObject[]).map(reference => (reference.keys as JsonObject[])[0]!.value)).toEqual([newNameplate, newDocuments, 'urn:test:sm:missing'])
    expect(model.submodel(newNameplate).submodelElements).toContainEqual(expect.objectContaining({ idShort: 'SeeDocuments', value: { type: 'ModelReference', keys: [{ type: 'Submodel', value: newDocuments }] } }))
    // The original stays as it was (DATA-014).
    expect(model.shell(shellId).submodels).toEqual((environment().assetAdministrationShells as JsonObject[])[0]!.submodels)
  })

  it('skips on a second run what the first run wrote, with the same identifiers (DATA-015)', async () => {
    const { source, destination, destinationModel } = packages()
    const plan = await planCopy({ reader: source, roots: [{ type: 'shell', id: shellId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    const run = newCopyRun()
    const context = { reader: source, destination, scheme, sync: noSync, dependencies, destinationShellId: null, filesAllowed: true, revisions: plan.revisions }
    const first = await executeCopy(context, 'p1', plan.resources, 'new_identifiers', new Set(), run)
    const second = await executeCopy(context, 'p1', plan.resources, 'new_identifiers', new Set(), run)
    expect(second.counts).toMatchObject({ created: 0, skipped: 4 })
    expect(second.outcomes.map(outcome => outcome.destinationIdentifier)).toEqual(first.outcomes.map(outcome => outcome.destinationIdentifier))
    expect(destinationModel.listShells(10, undefined).items).toHaveLength(1)
  })

  it('references a pasted submodel from the destination shell and leaves out excluded resources', async () => {
    const { source, destination, destinationModel } = packages()
    destinationModel.createShell({ modelType: 'AssetAdministrationShell', id: 'urn:test:aas:line', assetInformation: { assetKind: 'Instance', globalAssetId: 'urn:test:asset:line' } })
    const plan = await planCopy({ reader: source, roots: [{ type: 'submodel', id: nameplateId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    const concept = plan.resources.find(resource => resource.resourceType === 'conceptDescription')!
    const report = await executeCopy({ reader: source, destination, scheme, sync: noSync, dependencies, destinationShellId: 'urn:test:aas:line', filesAllowed: true, revisions: plan.revisions }, 'p1', plan.resources, 'fail_without_changes', new Set([concept.key]), newCopyRun())
    expect(report.outcomes.map(outcome => outcome.resourceType)).toEqual(['submodel'])
    expect(destinationModel.submodelIds('urn:test:aas:line')).toEqual([nameplateId])
    expect(() => destinationModel.conceptDescription(conceptId)).toThrow()
  })
})

describe('pasted text', () => {
  it('takes an environment, or a single submodel in JSON or XML', async () => {
    expect(parsePastedText('json', JSON.stringify(environment())).label).toBe('Pasted environment')
    const submodel = (environment().submodels as JsonObject[])[0]!
    const fromJson = parsePastedText('json', JSON.stringify(submodel))
    expect(new EnvironmentReader(fromJson.environment).submodels.map(item => item.id)).toEqual([nameplateId])
    const fromXml = parsePastedText('xml', toAasXml(submodel, 'submodel'))
    expect(await new EnvironmentReader(fromXml.environment).submodel(nameplateId)).toMatchObject({ idShort: 'Nameplate' })
  })

  it('says what the text of an environment holds, with findings by idShort', () => {
    const environment = copyEnvironment()
    ;(environment.submodels as JsonObject[]).push({ modelType: 'Submodel', id: '', idShort: 'Broken' })
    const checked = checkPastedText('json', JSON.stringify(environment))
    expect(checked.contents).toEqual({ shells: 1, submodels: 3, conceptDescriptions: 1 })
    expect(checked.violations[0]!.path).toMatch(/^Broken/)
  })

  it('reads an element from JSON or XML for the tree', () => {
    const element = { modelType: 'Property', idShort: 'Speed', valueType: 'xs:int', value: '7' }
    expect(parsePastedElement('json', JSON.stringify(element))).toMatchObject(element)
    const xml = '<property xmlns="https://admin-shell.io/aas/3/1"><idShort>Speed</idShort><valueType>xs:int</valueType><value>7</value></property>'
    expect(parsePastedElement('xml', xml)).toMatchObject(element)
    expect(() => parsePastedElement('json', JSON.stringify({ modelType: 'Submodel', id: 'x' }))).toThrow(/not a submodel element/)
  })

  it('sends submodel elements to the tree', () => {
    expect(() => parsePastedText('json', JSON.stringify({ modelType: 'Property', idShort: 'A', valueType: 'xs:string' }))).toThrow(/element tree/)
    expect(() => parsePastedText('json', '{')).toThrow(/not valid JSON/)
  })
})

describe('packages of copied content', () => {
  it('packs an environment with its files and extracts both again', async () => {
    const bytes = await packEnvironment(environment(), [{ path: '/aasx/manual.pdf', contentType: 'application/pdf', bytes: manual.bytes }])
    const extracted = await extractEnvironment(bytes, 'aasx')
    expect((extracted.environment.assetAdministrationShells as JsonObject[])[0]!.id).toBe(shellId)
    expect(extracted.files).toEqual([{ path: '/aasx/manual.pdf', contentType: 'application/pdf', bytes: manual.bytes }])
    const reader = new EnvironmentReader(extracted.environment, extracted.files)
    expect((await reader.attachment(documentsId, 'Files[0]')).bytes).toEqual(manual.bytes)
  })
})

describe('exports', () => {
  it('collects a shell with its readable submodels, the concepts it names and its files', async () => {
    const { source } = packages()
    const { environment, files } = await collectEnvironment(source, [{ type: 'shell', id: shellId }])
    expect((environment.submodels as JsonObject[]).map(submodel => submodel.id)).toEqual([nameplateId, documentsId])
    expect((environment.conceptDescriptions as JsonObject[]).map(cd => cd.id)).toEqual([conceptId])
    expect(files).toEqual([{ path: '/aasx/manual.pdf', contentType: 'application/pdf', bytes: manual.bytes }])
  })

  it('writes JSON and XML that read back as the same environment', async () => {
    const { source } = packages()
    const pack = async () => new Uint8Array()
    const json = await exportEnvironment(source, [{ type: 'submodel', id: nameplateId }], 'json', pack)
    const xml = await exportEnvironment(source, [{ type: 'submodel', id: nameplateId }], 'xml', pack)
    const fromJson = parsePastedText('json', new TextDecoder().decode(json.bytes))
    const fromXml = parsePastedText('xml', new TextDecoder().decode(xml.bytes))
    expect(fromXml.environment).toEqual(fromJson.environment)
    expect((fromJson.environment.conceptDescriptions as JsonObject[])[0]!.id).toBe(conceptId)
  })

  it('lists every resource of a package once, with referenced submodels under their shell', async () => {
    const model = new WorkspaceModel({ ...environment(), submodels: [...(environment().submodels as JsonObject[]), { modelType: 'Submodel', id: 'urn:test:sm:alone', idShort: 'Alone' }] })
    expect(await allRoots(targetOf(model))).toEqual([
      { type: 'shell', id: shellId },
      { type: 'submodel', id: 'urn:test:sm:alone' },
      { type: 'conceptDescription', id: conceptId },
    ])
  })
})

describe('review findings', () => {
  const context = (source: AasTarget, destination: AasTarget, plan: { revisions: Map<string, string> }, extra: Partial<CopyContext> = {}): CopyContext =>
    ({ reader: source, destination, scheme, sync: noSync, dependencies, destinationShellId: null, filesAllowed: true, revisions: plan.revisions, ...extra })

  it('refuses to run a plan whose source changed since, before writing anything', async () => {
    const sourceModel = new WorkspaceModel(environment(), memoryFiles([['/aasx/manual.pdf', manual]]))
    const { destination, destinationModel } = packages()
    const source = targetOf(sourceModel)
    const plan = await planCopy({ reader: source, roots: [{ type: 'shell', id: shellId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    sourceModel.removeSubmodelRef(shellId, documentsId)
    await expect(executeCopy(context(source, destination, plan), 'p1', plan.resources, 'fail_without_changes', new Set(), newCopyRun()))
      .rejects
      .toMatchObject({ code: 'revision_conflict' })
    expect(destinationModel.listShells(10, undefined).items).toHaveLength(0)
  })

  it('completes on a retry the steps after a written submodel that failed', async () => {
    const { source, destination, destinationModel } = packages()
    destinationModel.createShell({ modelType: 'AssetAdministrationShell', id: 'urn:test:aas:line', assetInformation: { assetKind: 'Instance', globalAssetId: 'urn:test:asset:line' } })
    const plan = await planCopy({ reader: source, roots: [{ type: 'submodel', id: documentsId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    const run = newCopyRun()
    let failing = true
    const flaky = new Proxy(destination, {
      get: (target, name) => name === 'addSubmodelRef' && failing
        ? async () => {
          throw new StudioProblem('target_unreachable', 'The target is down.')
        }
        : Reflect.get(target, name),
    })
    const first = await executeCopy(context(source, flaky, plan, { destinationShellId: 'urn:test:aas:line' }), 'p1', plan.resources, 'fail_without_changes', new Set(), run)
    expect(first.outcomes[0]).toMatchObject({ status: 'failed', message: expect.stringMatching(/^Written, but a later step failed/) })
    failing = false
    const second = await executeCopy(context(source, flaky, plan, { destinationShellId: 'urn:test:aas:line' }), 'p1', plan.resources, 'fail_without_changes', new Set(), run)
    expect(second.outcomes[0]).toMatchObject({ status: 'created' })
    expect(destinationModel.submodelIds('urn:test:aas:line')).toEqual([documentsId])
  })

  it('copies no files where the deployment allows no uploads, and says so', async () => {
    const { source, destination, destinationFiles } = packages()
    const plan = await planCopy({ reader: source, roots: [{ type: 'submodel', id: documentsId }], destination, dependencies, sameTarget: false, filesAllowed: false })
    expect(plan.notes).toContainEqual(expect.stringMatching(/does not allow file uploads/))
    const report = await executeCopy(context(source, destination, plan, { filesAllowed: false }), 'p1', plan.resources, 'fail_without_changes', new Set(), newCopyRun())
    expect(report.outcomes[0]!.message).toMatch(/1 file\(s\) were not copied/)
    expect(destinationFiles.parts.size).toBe(0)
  })

  it('copies and exports files of operation variables', async () => {
    const env = environment()
    ;(env.submodels as JsonObject[])[1]!.submodelElements = [{
      modelType: 'Operation',
      idShort: 'Print',
      inputVariables: [{ value: { modelType: 'File', idShort: 'Manual', contentType: 'application/pdf', value: '/aasx/manual.pdf' } }],
    }]
    const source = targetOf(new WorkspaceModel(env, memoryFiles([['/aasx/manual.pdf', manual]])))
    const { destination, destinationModel } = packages()
    expect(packagedFilePaths((env.submodels as JsonObject[])[1]!)).toEqual(['Print@input.Manual'])
    const plan = await planCopy({ reader: source, roots: [{ type: 'submodel', id: documentsId }], destination, dependencies, sameTarget: false, filesAllowed: true })
    await executeCopy(context(source, destination, plan), 'p1', plan.resources, 'fail_without_changes', new Set(), newCopyRun())
    expect((await destinationModel.attachment(documentsId, 'Print@input.Manual')).bytes).toEqual(manual.bytes)
    const { files } = await collectEnvironment(new EnvironmentReader(env, [{ path: '/aasx/manual.pdf', contentType: 'application/pdf', bytes: manual.bytes }]), [{ type: 'submodel', id: documentsId }])
    expect(files.map(file => file.path)).toEqual(['/aasx/manual.pdf'])
  })

  it('keeps the spec of a packed environment when a file has its usual path', async () => {
    const env = environment()
    ;((env.submodels as JsonObject[])[1]!.submodelElements as JsonObject[])[0]!.value = [{ modelType: 'File', contentType: 'application/json', value: '/aasx/data.json' }]
    const bytes = await packEnvironment(env, [{ path: '/aasx/data.json', contentType: 'application/json', bytes: new Uint8Array([7]) }])
    const extracted = await extractEnvironment(bytes, 'aasx')
    expect((extracted.environment.assetAdministrationShells as JsonObject[])[0]!.id).toBe(shellId)
    expect(extracted.files).toContainEqual({ path: '/aasx/data.json', contentType: 'application/json', bytes: new Uint8Array([7]) })
  })

  it('fails an export when the source fails, instead of leaving content out', async () => {
    const { source } = packages()
    const failing = new Proxy(source, {
      get: (target, name) => name === 'submodel'
        ? async () => {
          throw new StudioProblem('target_unreachable', 'The target is down.')
        }
        : Reflect.get(target, name),
    })
    await expect(collectEnvironment(failing, [{ type: 'shell', id: shellId }])).rejects.toMatchObject({ code: 'target_unreachable' })
  })
})
