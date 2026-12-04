import { describe, expect, it } from 'vitest'
import { keepsPage } from '~~/app/stores/unsaved'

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
