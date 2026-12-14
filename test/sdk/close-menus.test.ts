// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { closeMenusOnBlur } from '@basyx/studio-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Menus across frames: a click on the other side of a frame's border never
// reaches the menu's document, so the window that loses the focus clicks its
// own body, which closes menus (Vuetify's click-outside) and not dialogs.

let received: string[]
const blur = () => window.dispatchEvent(new Event('blur'))

beforeEach(() => {
  vi.useFakeTimers()
  // A window whose body records the events it gets.
  const body = new EventTarget()
  received = []
  for (const type of ['mousedown', 'click']) {
    body.addEventListener(type, event => received.push(`${event.type}${event.bubbles ? ' bubbles' : ''}`))
  }
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', { body })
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

  it('stops when turned off', () => {
    closeMenusOnBlur()()

    blur()
    vi.runAllTimers()
    expect(received).toEqual([])
  })
})
