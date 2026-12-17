// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { JsonObject, ShellSummary, StudioClient, SubmodelSummary } from '@basyx/studio-sdk'
import { StudioError } from '@basyx/studio-sdk'
import { clone } from '../model/elements'
import { elementAt } from '../model/references'

// What the mapping editor reads from the target besides its own submodel:
// shells, their submodels and the submodels' content, each read once.
// A submodel that cannot be read (missing, forbidden) is `null`.

/** The most shells the picker lists; the rest are not offered. */
const shellLimit = 500

/**
 * A submodel with at most this many referenced elements is read again
 * element by element; one with more, whole.
 * shortcut: a fixed count, not the submodel's size; tune it once large targets are measured.
 */
const elementReadLimit = 5

/** Answers that the next read would give as well: the resource is gone or may not be read. */
function lasting (error: unknown): boolean {
  return error instanceof StudioError && ['target_resource_not_found', 'target_forbidden'].includes(error.code)
}

export interface Catalog {
  shells: () => Promise<ShellSummary[]>
  submodelsOf: (shellId: string) => Promise<SubmodelSummary[]>
  submodel: (submodelId: string) => Promise<JsonObject | null>
  /**
   * Reads the values of a submodel's elements at `paths` again (auto-refresh,
   * ADR 0061). A read that fails for a while, e.g. a network error, keeps
   * what was read before, so the elements do not turn up missing.
   */
  refresh: (submodelId: string, paths: string[]) => Promise<void>
  /** Forgets a submodel after the editor wrote it. */
  forget: (submodelId: string) => void
  /** Forgets a shell's submodels after the editor added one. */
  forgetShell: (shellId: string) => void
}

export function createCatalog (client: StudioClient): Catalog {
  let shells: Promise<ShellSummary[]> | undefined
  const lists = new Map<string, Promise<SubmodelSummary[]>>()
  const contents = new Map<string, Promise<JsonObject | null>>()

  async function loadShells (): Promise<ShellSummary[]> {
    const all: ShellSummary[] = []
    let cursor: string | undefined
    do {
      const page = await client.aas.listShells({ limit: 100, ...(cursor ? { cursor } : {}) })
      all.push(...page.items)
      cursor = page.page.hasMore && page.page.nextCursor ? page.page.nextCursor : undefined
    } while (cursor && all.length < shellLimit)
    return all
  }

  /** The submodel with the elements at `paths` read again, or read whole. */
  async function readAgain (submodelId: string, before: JsonObject | null, paths: string[]): Promise<JsonObject> {
    if (before && paths.length <= elementReadLimit && paths.every(path => elementAt(before, path))) {
      try {
        const snapshots = await Promise.all(paths.map(path => client.aas.getElement(submodelId, path)))
        const next = clone(before)
        for (const [index, path] of paths.entries()) {
          const element = elementAt(next, path)!
          for (const key of Object.keys(element)) {
            Reflect.deleteProperty(element, key)
          }
          Object.assign(element, snapshots[index]!.value)
        }
        return next
      } catch (error) {
        // An element that is gone: the whole submodel says what is left.
        if (!lasting(error)) {
          throw error
        }
      }
    }
    return client.aas.getSubmodel(submodelId)
  }

  return {
    shells: () => (shells ??= loadShells().catch(() => [])),
    submodelsOf: shellId => {
      let list = lists.get(shellId)
      if (!list) {
        list = client.aas.listSubmodels(shellId).then(result => result.items).catch(() => [])
        lists.set(shellId, list)
      }
      return list
    },
    submodel: submodelId => {
      let content = contents.get(submodelId)
      if (!content) {
        content = client.aas.getSubmodel(submodelId).catch(() => null)
        contents.set(submodelId, content)
      }
      return content
    },
    refresh: async (submodelId, paths) => {
      const before = await (contents.get(submodelId) ?? Promise.resolve(null))
      try {
        contents.set(submodelId, Promise.resolve(await readAgain(submodelId, before, paths)))
      } catch (error) {
        if (lasting(error)) {
          contents.set(submodelId, Promise.resolve(null))
        }
      }
    },
    forget: submodelId => {
      contents.delete(submodelId)
    },
    forgetShell: shellId => {
      lists.delete(shellId)
    },
  }
}

/** A shell's name for lists: its display name, else its idShort, else its ID. */
export function shellName (shell: ShellSummary, locale: string): string {
  const language = locale.split('-', 1)[0]
  const names = shell.displayName ?? []
  return (names.find(name => name.language.startsWith(language!)) ?? names.find(name => name.language.startsWith('en')) ?? names[0])?.text
    ?? shell.idShort ?? shell.id
}
