import type { UnsavedAction, UnsavedChange } from '#shared/contract'
import type { RouteLocationNormalized } from 'vue-router'
import { defineStore } from 'pinia'

/** Something on the page with changes it has not saved, e.g. an app's frame (app API 0.1.19). */
export interface UnsavedSource {
  /** Who has them, e.g. the app's title. */
  title: string
  changes: UnsavedChange[]
  /** Whether `act` can save and discard; otherwise only leaving drops them. */
  canSave: boolean
  /** Saves or discards; `true` once done. */
  act: (action: UnsavedAction) => Promise<boolean>
}

/** A pending navigation the user is asked about, and how it ends. */
interface LeaveQuestion {
  sources: UnsavedSource[]
  answer: (leave: boolean) => void
}

/**
 * Whether a navigation keeps the page and so the frames on it: the same
 * path, where only the query changes (a shell's tab, a selected element),
 * or the same module page, where only its sub-path changes.
 */
export function keepsPage (from: Pick<RouteLocationNormalized, 'path'>, to: Pick<RouteLocationNormalized, 'path'>): boolean {
  if (from.path === to.path) {
    return true
  }
  const modulePage = /^(?:\/targets\/[^/]+)?\/apps\/[^/]+\/[^/]+/
  const page = modulePage.exec(from.path)?.[0]
  return page !== undefined && page === modulePage.exec(to.path)?.[0]
}

/**
 * The unsaved changes of what the page shows, so Studio can ask before the
 * user leaves it, and can save them first (ADR 0060). Studio's own editors
 * keep their drafts across navigation (ADR 0006) and are not listed here.
 */
export const useUnsavedStore = defineStore('unsaved', () => {
  const sources = shallowRef(new Map<string, UnsavedSource>())
  const question = shallowRef<LeaveQuestion | null>(null)

  /** Sets or, with no changes, removes what `id` has not saved. */
  function set (id: string, source: UnsavedSource | null) {
    const next = new Map(sources.value)
    if (source && source.changes.length > 0) {
      next.set(id, source)
    } else {
      next.delete(id)
    }
    sources.value = next
  }

  const pending = computed(() => [...sources.value.values()])

  /** Asks the user whether to leave; resolves `true` to go on. */
  function ask (): Promise<boolean> {
    question.value?.answer(false)
    return new Promise(resolve => {
      question.value = {
        sources: pending.value,
        answer: leave => {
          question.value = null
          resolve(leave)
        },
      }
    })
  }

  return { sources, pending, question, set, ask }
})
