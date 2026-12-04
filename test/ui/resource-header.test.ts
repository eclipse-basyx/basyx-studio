import { describe, expect, it } from 'vitest'
import { useHeaderCollapse } from '~~/app/composables/useHeaderCollapse'
import { fitTabs, titleRoom } from '~~/app/utils/resource-header'

describe('the tab bar\'s fitting', () => {
  const tabs = ['submodels', 'overview', 'app:a', 'app:b']
  const widths = new Map(tabs.map(tab => [tab, 100]))
  const fit = (room: number, open = 'submodels', always = false) => [...fitTabs(tabs, widths, room, open, { width: 80, always })]

  it('shows every tab that fits, without a More tab', () => {
    expect(fit(400)).toEqual(tabs)
  })

  it('folds the last tabs first and makes room for More', () => {
    expect(fit(379)).toEqual(['submodels', 'overview'])
    expect(fit(380)).toEqual(['submodels', 'overview', 'app:a'])
  })

  it('keeps the open tab in place of the last one shown', () => {
    expect(fit(380, 'app:b')).toEqual(['submodels', 'overview', 'app:b'])
    expect(fit(280, 'app:b')).toEqual(['submodels', 'app:b'])
    expect(fit(100, 'app:b')).toEqual(['app:b'])
  })

  it('counts a More tab that always shows', () => {
    expect(fit(400, 'submodels', true)).toEqual(['submodels', 'overview', 'app:a'])
  })
})

describe('the collapsed title\'s room', () => {
  const widths = { all: 600, essential: 300 }

  it('takes all that the tabs leave', () => {
    expect(titleRoom(1000, widths)).toBe(400)
  })

  it('keeps its own width before tabs fold, and gives way to the first, the open one and More', () => {
    expect(titleRoom(700, widths)).toBe(240)
    expect(titleRoom(400, widths)).toBe(100)
    expect(titleRoom(200, widths)).toBe(0)
  })
})

describe('the header\'s collapsing', () => {
  const scroll = (onScroll: (event: Event) => void, scrollTop: number) =>
    onScroll({ target: { scrollTop, scrollHeight: 2000, clientHeight: 600 } } as unknown as Event)

  it('collapses on the way down and expands on the way up near the top, before the content stops', () => {
    const { collapsed, onScroll } = useHeaderCollapse(() => 'overview', () => false)
    scroll(onScroll, 20)
    expect(collapsed.value).toBe(false)
    scroll(onScroll, 300)
    expect(collapsed.value).toBe(true)
    scroll(onScroll, 150)
    expect(collapsed.value).toBe(true)
    scroll(onScroll, 70)
    expect(collapsed.value).toBe(false)
    // Expanded above the top, it stays so on the way up, and collapses on the way down.
    scroll(onScroll, 50)
    expect(collapsed.value).toBe(false)
    scroll(onScroll, 60)
    expect(collapsed.value).toBe(true)
  })

  it('keeps the toggle\'s choice until the content is back at the top', () => {
    const { collapsed, onScroll, toggle } = useHeaderCollapse(() => 'overview', () => false)
    scroll(onScroll, 300)
    toggle()
    scroll(onScroll, 320)
    expect(collapsed.value).toBe(false)
    scroll(onScroll, 0)
    scroll(onScroll, 300)
    expect(collapsed.value).toBe(true)
  })
})
