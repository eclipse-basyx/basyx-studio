// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { keepsPage, keepsPath, keepsRoute } from '~~/app/stores/unsaved'

// Which navigations keep the page and its app frames, so Studio does not ask
// about unsaved changes (ADR 0060).
describe('keepsPage', () => {
  const page = (path: string) => ({ path })

  it('keeps the page when only the query changes, e.g. a shell tab', () => {
    expect(keepsPage(page('/targets/t1/shells/s1'), page('/targets/t1/shells/s1'))).toBe(true)
  })

  it('keeps a module page when only its sub-path changes', () => {
    expect(keepsPage(page('/targets/t1/apps/i1/editor'), page('/targets/t1/apps/i1/editor/aid/x'))).toBe(true)
    expect(keepsPage(page('/apps/i1/editor/a'), page('/apps/i1/editor'))).toBe(true)
  })

  it('leaves for another shell, module or page', () => {
    expect(keepsPage(page('/targets/t1/shells/s1'), page('/targets/t1/shells/s2'))).toBe(false)
    expect(keepsPage(page('/targets/t1/apps/i1/editor'), page('/targets/t1/apps/i1/other'))).toBe(false)
    expect(keepsPage(page('/targets/t1/apps/i1/editor'), page('/targets/t2/apps/i1/editor'))).toBe(false)
    expect(keepsPage(page('/targets/t1/apps/i1/editor'), page('/targets/t1'))).toBe(false)
  })
})

// Frames in one tab of a page go with the tab; a shell's opened app tabs stay
// while the shell does.
describe('keepsRoute and keepsPath', () => {
  const at = (path: string, query: Record<string, string> = {}) => ({ path, query })

  it('keeps a tab\'s frames only while the route stays', () => {
    expect(keepsRoute(at('/targets/t1/shells/s1', { tab: 'overview' }), at('/targets/t1/shells/s1', { tab: 'overview' }))).toBe(true)
    expect(keepsRoute(at('/targets/t1/shells/s1', { tab: 'overview' }), at('/targets/t1/shells/s1'))).toBe(false)
    expect(keepsRoute(at('/targets/t1/shells/s1'), at('/targets/t1/shells/s1', { element: 'e1' }))).toBe(false)
  })

  it('keeps a shell\'s app tabs across its tabs, not across shells', () => {
    expect(keepsPath(at('/targets/t1/shells/s1', { tab: 'app:i1:editor' }), at('/targets/t1/shells/s1'))).toBe(true)
    expect(keepsPath(at('/targets/t1/shells/s1'), at('/targets/t1/shells/s2'))).toBe(false)
  })
})
