import type { AidModel } from './aid'
import type { AimcModel, MappingConfiguration } from './aimc'
import type { BindingId } from './bindings'
import type { Reference } from './references'
import type { Resolved } from './resolve'
import { flatProperties } from './aid'
import { bindingOf } from './bindings'
import { joinPath } from './elements'
import { inputCount, inputOptional, readFlow, sourcesRead } from './flow'
import { checkLua, stripLua } from './lua-check'
import { nodeIdOfHref } from './opcua'
import { locate } from './references'
import { canHoldValue } from './resolve'

// Findings about AID and AIMC content: errors make it invalid or keep a Data
// Mapping Processor from running it, warnings point at likely mistakes.
// `code` is the key of the finding's text (`finding.<code>`), `params` fill
// it in.

export interface Finding {
  severity: 'error' | 'warning'
  code: string
  /** The idShortPath the finding is about; `''` for the submodel. */
  path: string
  params?: Record<string, string | number>
}

/** Findings about an Asset Interfaces Description. */
export function validateAid (model: AidModel): Finding[] {
  const findings: Finding[] = []
  if (model.version === undefined) {
    findings.push({ severity: 'warning', code: 'aidUnknownVersion', path: '' })
  }
  for (const item of model.interfaces) {
    if (!item.title) {
      findings.push({ severity: 'error', code: 'interfaceTitleMissing', path: item.path })
    }
    if (!item.binding) {
      findings.push({ severity: 'warning', code: 'bindingUnknown', path: item.path })
    } else if (item.declaredBinding && item.declaredBinding !== item.binding) {
      findings.push({
        severity: 'warning',
        code: 'bindingMismatch',
        path: item.path,
        params: { declared: bindingOf(item.declaredBinding).label, used: bindingOf(item.binding).label },
      })
    }
    const defined = new Set(item.securitySchemes.map(scheme => scheme.name))
    const checkSecurity = (names: string[], path: string) => {
      for (const name of names) {
        if (!name) {
          findings.push({ severity: 'error', code: 'securityReferenceInvalid', path })
        } else if (!defined.has(name)) {
          findings.push({ severity: 'error', code: 'securityUndefined', path, params: { name } })
        }
      }
    }
    checkSecurity(item.security, joinPath(item.path, 'EndpointMetadata.security'))
    for (const property of item.properties) {
      if (!property.form) {
        findings.push({ severity: 'error', code: 'formMissing', path: property.path, params: { name: property.idShort } })
        continue
      }
      if (!property.form.href) {
        findings.push({ severity: 'error', code: 'hrefMissing', path: property.form.path, params: { name: property.idShort } })
      } else if (item.binding === 'opcua' && !nodeIdOfHref(property.form.href)) {
        findings.push({ severity: 'warning', code: 'opcuaNodeId', path: property.form.path, params: { name: property.idShort } })
      }
      checkSecurity(property.form.security, joinPath(property.form.path, 'security'))
    }
    const keys = new Map<string, number>()
    for (const property of flatProperties(item.properties)) {
      if (property.key) {
        keys.set(property.key, (keys.get(property.key) ?? 0) + 1)
      }
    }
    for (const [key, count] of keys) {
      if (count > 1) {
        findings.push({ severity: 'warning', code: 'keyDuplicate', path: item.path, params: { key } })
      }
    }
  }
  return findings
}

/** What validation of a mapping needs to know about its sources beyond the AIMC content. */
export interface MappingContext {
  /** The binding of a source that is an AID property; `undefined` for other sources or unknown ones. */
  bindingOfSource?: (sourceIndex: number, configuration: MappingConfiguration) => BindingId | undefined
}

/** Whether a Lua script defines the entry point `aimc_main`. */
export function definesEntryPoint (script: string): boolean {
  // A processor calls the global `aimc_main`; a local one is not found.
  const code = stripLua(script)
  return /(?<!\blocal\s+)\bfunction\s+aimc_main\s*\(/.test(code) || /(?<!\blocal\s+)\baimc_main\s*=\s*function\s*\(/.test(code)
}

function duplicates (values: string[]): string[] {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) {
      repeated.add(value)
    }
    seen.add(value)
  }
  return [...repeated]
}

function validateConfiguration (configuration: MappingConfiguration, context: MappingContext): Finding[] {
  const findings: Finding[] = []
  const { path } = configuration
  const sourceIds = configuration.sources.map(source => source.sourceId)
  const sinkIds = configuration.sinks.map(sink => sink.sinkId)
  if (configuration.sources.length === 0) {
    findings.push({ severity: 'error', code: 'sourcesMissing', path })
  }
  if (configuration.sinks.length === 0) {
    findings.push({ severity: 'error', code: 'sinksMissing', path })
  }
  for (const [index, source] of configuration.sources.entries()) {
    const sourcePath = source.path ?? path
    if (!source.sourceId) {
      findings.push({ severity: 'error', code: 'sourceIdMissing', path: sourcePath, params: { index: index + 1 } })
    }
    if (!locate(source.reference)) {
      findings.push({ severity: 'error', code: 'sourceReferenceMissing', path: sourcePath, params: { id: source.sourceId || String(index + 1) } })
    }
    const binding = context.bindingOfSource?.(index, configuration)
    if (binding && bindingOf(binding).delivery === 'poll' && source.pollingInterval === undefined && configuration.defaultPollingInterval === undefined) {
      findings.push({ severity: 'warning', code: 'pollingMissing', path: sourcePath, params: { id: source.sourceId, protocol: bindingOf(binding).label } })
    }
    if (source.pollingInterval !== undefined && source.pollingInterval <= 0) {
      findings.push({ severity: 'error', code: 'pollingInvalid', path: sourcePath, params: { id: source.sourceId } })
    }
  }
  for (const [index, sink] of configuration.sinks.entries()) {
    const sinkPath = sink.path ?? path
    if (!sink.sinkId) {
      findings.push({ severity: 'error', code: 'sinkIdMissing', path: sinkPath, params: { index: index + 1 } })
    }
    if (!locate(sink.reference)) {
      findings.push({ severity: 'error', code: 'sinkReferenceMissing', path: sinkPath, params: { id: sink.sinkId || String(index + 1) } })
    }
  }
  for (const id of duplicates(sourceIds.filter(Boolean))) {
    findings.push({ severity: 'error', code: 'sourceIdDuplicate', path, params: { id } })
  }
  for (const id of duplicates(sinkIds.filter(Boolean))) {
    findings.push({ severity: 'error', code: 'sinkIdDuplicate', path, params: { id } })
  }
  if (configuration.defaultPollingInterval !== undefined && configuration.defaultPollingInterval <= 0) {
    findings.push({ severity: 'error', code: 'pollingInvalid', path, params: { id: 'DefaultPollingInterval' } })
  }
  if (configuration.transformation === undefined) {
    if (configuration.sources.length !== configuration.sinks.length) {
      findings.push({ severity: 'error', code: 'pairCount', path, params: { sources: configuration.sources.length, sinks: configuration.sinks.length } })
    }
    const sinkSet = new Set(sinkIds)
    const sourceSet = new Set(sourceIds)
    for (const id of sourceIds.filter(value => value && !sinkSet.has(value))) {
      findings.push({ severity: 'error', code: 'sourceUnpaired', path, params: { id } })
    }
    for (const id of sinkIds.filter(value => value && !sourceSet.has(value))) {
      findings.push({ severity: 'error', code: 'sinkUnpaired', path, params: { id } })
    }
  } else {
    findings.push(...transformationFindings(configuration.transformation, `${path}.Transformation`, sourceIds, sinkIds))
  }
  return findings
}

/** Findings about a transformation: its entry point, what keeps it from running everywhere, and what its blocks refer to. */
function transformationFindings (script: string, path: string, sourceIds: string[], sinkIds: string[]): Finding[] {
  const findings: Finding[] = []
  if (!definesEntryPoint(script)) {
    findings.push({ severity: 'error', code: 'entryPointMissing', path })
  }
  for (const issue of checkLua(script)) {
    findings.push({ severity: issue.severity, code: issue.severity === 'error' ? 'luaForbidden' : 'luaPortability', path, params: { found: issue.found, line: issue.line } })
  }
  const blocks = readFlow(script)
  if (blocks && !blocks.edited) {
    const known = new Set(sourceIds)
    for (const id of sourcesRead(blocks.graph).filter(id => !known.has(id))) {
      findings.push({ severity: 'error', code: 'blocksUnknownSource', path, params: { id } })
    }
    for (const node of blocks.graph.nodes) {
      const count = inputCount(node)
      if (Array.from({ length: count }, (_, index) => node.inputs[index] ?? null).some((input, index) => !input && !inputOptional(node.block, index, false))) {
        findings.push({ severity: 'warning', code: 'blockInputMissing', path, params: { id: node.id } })
      }
    }
    const written = new Set(blocks.graph.outputs.filter(output => output.from).map(output => output.sinkId))
    for (const id of sinkIds.filter(value => value && !written.has(value))) {
      findings.push({ severity: 'warning', code: 'sinkNotWritten', path, params: { id } })
    }
    const targets = new Set(sinkIds)
    for (const id of written) {
      if (!targets.has(id)) {
        findings.push({ severity: 'warning', code: 'blocksUnknownSink', path, params: { id } })
      }
    }
  }
  return findings
}

/** Findings about an Asset Interfaces Mapping Configuration. */
export function validateAimc (model: AimcModel, context: MappingContext = {}): Finding[] {
  const findings: Finding[] = []
  if (model.version === '1.0') {
    findings.push({ severity: 'warning', code: 'aimcVersion1', path: '' })
  } else if (model.version === undefined) {
    findings.push({ severity: 'warning', code: 'aimcUnknownVersion', path: '' })
  }
  for (const configuration of model.configurations) {
    findings.push(...validateConfiguration(configuration, context))
  }
  return findings
}

/**
 * Findings about an AIMC with its sources and sinks resolved: those of
 * `validateAimc`, with the polling interval checked by each source's
 * binding, references to elements that are missing or not readable, and
 * sinks that cannot hold a value.
 */
export function validateAimcResolved (model: AimcModel, resolve: (reference: Reference | null) => Resolved): Finding[] {
  const findings = validateAimc(model, {
    bindingOfSource: (index, configuration) => resolve(configuration.sources[index]!.reference).aid?.item.binding,
  })
  for (const configuration of model.configurations) {
    for (const source of configuration.sources) {
      if (locate(source.reference) && !resolve(source.reference).found) {
        findings.push({ severity: 'warning', code: 'sourceNotFound', path: source.path ?? configuration.path, params: { id: source.sourceId } })
      }
    }
    for (const sink of configuration.sinks) {
      const target = resolve(sink.reference)
      if (locate(sink.reference) && !target.found) {
        findings.push({ severity: 'warning', code: 'sinkNotFound', path: sink.path ?? configuration.path, params: { id: sink.sinkId } })
      } else if (target.found && !canHoldValue(target.element)) {
        findings.push({ severity: 'error', code: 'sinkCannotHoldValue', path: sink.path ?? configuration.path, params: { id: sink.sinkId } })
      }
    }
  }
  return findings
}
