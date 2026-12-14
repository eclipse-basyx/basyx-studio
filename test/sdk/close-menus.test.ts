// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { BlurTarget } from '@basyx/studio-sdk'
import { closeMenusOnBlur } from '@basyx/studio-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Menus across frames: a click on the other side of a frame's border never
// reaches the menu's document, so the window that loses the focus clicks its
// own body, which closes menus (Vuetify's click-outside) and not dialogs.

/** A window with a body that records the events it gets. */
function fakeWindow () {
  const window = new EventTarget()
  const body = new EventTarget()
  const received: string[] = []
  for (const type of ['mousedown', 'click']) {
    body.addEventListener(type, event => received.push(`${event.type}${event.bubbles ? ' bubbles' : ''}`))
  }
  const target = Object.assign(window, { document: { body }, MouseEvent: Event as unknown as typeof MouseEvent }) as unknown as BlurTarget
  return { target, received, blur: () => window.dispatchEvent(new Event('blur')) }
}

describe('closing menus when the focus leaves the window', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('clicks the body once the focus has moved, as Vuetify needs: mousedown, then click', () => {
    const { target, received, blur } = fakeWindow()
    closeMenusOnBlur(target)

    blur()
    expect(received).toEqual([])
    vi.runAllTimers()
    expect(received).toEqual(['mousedown bubbles', 'click bubbles'])
  })

  it('asks the condition after the blur, and clicks nothing when it says no', () => {
    const { target, received, blur } = fakeWindow()
    let focusInFrame = false
    const when = vi.fn(() => focusInFrame)
    closeMenusOnBlur(target, when)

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
    const { target, received, blur } = fakeWindow()
    closeMenusOnBlur(target)()

    blur()
    vi.runAllTimers()
    expect(received).toEqual([])
  })
})
