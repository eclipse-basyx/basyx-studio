// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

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
  /** Whether it is still there after the navigation from `from` to `to`; only then Studio does not ask. */
  keeps: (from: RouteLocationNormalized, to: RouteLocationNormalized) => boolean
}

/** A pending navigation the user is asked about, and how it ends. */
interface LeaveQuestion {
  sources: UnsavedSource[]
  answer: (leave: boolean) => void
}

/**
 * Whether a navigation keeps the page: the same path, where only the query
 * changes (a shell's tab, a selected element), or the same module page,
 * where only its sub-path changes. Frames that the page keeps across such a
 * change (a shell's app tabs, a module) stay with it; others, e.g. in one
 * tab of the page, only while the whole route stays (`keepsRoute`).
 */
export function keepsPage (from: Pick<RouteLocationNormalized, 'path'>, to: Pick<RouteLocationNormalized, 'path'>): boolean {
  if (from.path === to.path) {
    return true
  }
  const modulePage = /^(?:\/targets\/[^/]+)?\/apps\/[^/]+\/[^/]+/
  const page = modulePage.exec(from.path)?.[0]
  return page !== undefined && page === modulePage.exec(to.path)?.[0]
}

/** Whether a navigation keeps the route's path, e.g. the shell whose opened app tabs the page keeps. */
export function keepsPath (from: Pick<RouteLocationNormalized, 'path'>, to: Pick<RouteLocationNormalized, 'path'>): boolean {
  return from.path === to.path
}

/** Whether a navigation keeps the route's path and query, e.g. the open tab with what it shows. */
export function keepsRoute (from: Pick<RouteLocationNormalized, 'path' | 'query'>, to: Pick<RouteLocationNormalized, 'path' | 'query'>): boolean {
  if (from.path !== to.path) {
    return false
  }
  const keys = new Set([...Object.keys(from.query), ...Object.keys(to.query)])
  return [...keys].every(key => JSON.stringify(from.query[key] ?? null) === JSON.stringify(to.query[key] ?? null))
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

  /** What a navigation from `from` to `to` would drop: the sources that do not stay. */
  function lost (from: RouteLocationNormalized, to: RouteLocationNormalized): UnsavedSource[] {
    return pending.value.filter(source => !source.keeps(from, to))
  }

  /**
   * Asks the user whether to leave `lost`; resolves `true` to go on. A new
   * question ends the one before; an answer to that one, e.g. once its save
   * finishes, no longer closes the new one.
   */
  function ask (lost: UnsavedSource[]): Promise<boolean> {
    question.value?.answer(false)
    return new Promise(resolve => {
      const asked: LeaveQuestion = {
        sources: lost,
        answer: leave => {
          if (question.value === asked) {
            question.value = null
          }
          resolve(leave)
        },
      }
      question.value = asked
    })
  }

  return { sources, pending, question, set, lost, ask }
})
