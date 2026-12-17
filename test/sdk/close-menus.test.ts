// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { closeMenusOnBlur } from '@basyx/studio-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Menus across frames: a click on the other side of a frame's border never
// reaches the menu's document, so the window that loses the focus clicks its
// own body when a menu is on top. Vuetify's click-outside closes the menu;
// dialogs, which a click outside would close too, get no click.

let received: string[]
/** The classes of Vuetify's open overlays, in the order of their container. */
let overlays: string[][]
const blur = () => window.dispatchEvent(new Event('blur'))

beforeEach(() => {
  vi.useFakeTimers()
  // A window whose body records the events it gets.
  const body = new EventTarget()
  received = []
  for (const type of ['mousedown', 'click']) {
    body.addEventListener(type, event => received.push(`${event.type}${event.bubbles ? ' bubbles' : ''}`))
  }
  overlays = [['v-overlay', 'v-overlay--active', 'v-menu']]
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', {
    body,
    // Enough of the selector `closeMenusOnBlur` uses: open overlays that are not tooltips or snackbars.
    querySelectorAll: () => overlays
      .filter(classes => classes.includes('v-overlay--active') && !classes.includes('v-tooltip') && !classes.includes('v-snackbar'))
      .map(classes => ({ classList: { contains: (name: string) => classes.includes(name) } })),
  })
  vi.stubGlobal('MouseEvent', Event)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('closing menus when the focus leaves the window', () => {
  it('clicks the body once the focus has moved, as Vuetify needs: mousedown, then click', () => {
    closeMenusOnBlur()

    blur()
    expect(received).toEqual([])
    vi.runAllTimers()
    expect(received).toEqual(['mousedown bubbles', 'click bubbles'])
  })

  it('asks the condition after the blur, and clicks nothing when it says no', () => {
    let focusInFrame = false
    const when = vi.fn(() => focusInFrame)
    closeMenusOnBlur(when)

    blur()
    focusInFrame = true
    vi.runAllTimers()
    expect(received).toHaveLength(2)

    received.length = 0
    focusInFrame = false
    blur()
    vi.runAllTimers()
    expect(received).toEqual([])
    expect(when).toHaveBeenCalledTimes(2)
  })

  it('clicks nothing when a dialog is on top or no menu is open, so dialogs without a scrim stay open', () => {
    closeMenusOnBlur()
    const blurred = () => {
      blur()
      vi.runAllTimers()
      return received.splice(0)
    }

    overlays = [['v-overlay', 'v-overlay--active', 'v-dialog']]
    expect(blurred()).toEqual([])
    overlays = [['v-overlay', 'v-menu']]
    expect(blurred()).toEqual([])
    overlays = []
    expect(blurred()).toEqual([])
    // A menu in a dialog is on top of it and closes; tooltips and snackbars on top do not count.
    overlays = [['v-overlay', 'v-overlay--active', 'v-dialog'], ['v-overlay', 'v-overlay--active', 'v-menu'], ['v-overlay', 'v-overlay--active', 'v-tooltip'], ['v-overlay', 'v-overlay--active', 'v-snackbar']]
    expect(blurred()).toHaveLength(2)
    // A dialog opened over a menu takes the click from it.
    overlays = [['v-overlay', 'v-overlay--active', 'v-menu'], ['v-overlay', 'v-overlay--active', 'v-dialog']]
    expect(blurred()).toEqual([])
  })

  it('stops when turned off', () => {
    closeMenusOnBlur()()

    blur()
    vi.runAllTimers()
    expect(received).toEqual([])
  })
})
