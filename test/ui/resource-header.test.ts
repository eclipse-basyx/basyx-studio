import { describe, expect, it } from 'vitest'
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
