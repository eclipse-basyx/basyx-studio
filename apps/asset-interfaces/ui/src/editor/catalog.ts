import type { JsonObject, ShellSummary, StudioClient, SubmodelSummary } from '@basyx/studio-sdk'

// What the mapping editor reads from the target besides its own submodel:
// shells, their submodels and the submodels' content, each read once.
// A submodel that cannot be read (missing, forbidden) is `null`.

/** The most shells the picker lists; the rest are not offered. */
const shellLimit = 500

export interface Catalog {
  shells: () => Promise<ShellSummary[]>
  submodelsOf: (shellId: string) => Promise<SubmodelSummary[]>
  submodel: (submodelId: string) => Promise<JsonObject | null>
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
