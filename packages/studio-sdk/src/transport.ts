// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { ActionResultMessage, AppContext, HostMessage, Problem, RequestMessage, UnsavedAction } from './protocol.ts'

/** A capability call that Studio refused or that failed. */
export class StudioError extends Error {
  readonly problem: Problem

  constructor (problem: Problem, options?: ErrorOptions) {
    super(problem.detail ?? problem.title, options)
    this.name = 'StudioError'
    this.problem = problem
  }

  get code (): string {
    return this.problem.code
  }
}

/**
 * How a `StudioClient` reaches Studio. In a frame it is the MessagePort of
 * `studio-sdk/0` (`connect()`); in a dev server or a unit test it is the
 * in-memory transport of `@basyx/studio-sdk/testing`.
 */
export interface Transport {
  /** Sends a capability call. Rejects with a `StudioError` when Studio refuses it or it fails. */
  call: (method: string, params: unknown) => Promise<unknown>
  /** Called with every context Studio sends after the first. Returns an unsubscribe function. */
  onContext: (listener: (context: AppContext) => void) => () => void
  /**
   * Sets what answers Studio's `save` and `discard` actions; `undefined`
   * answers each with failure. Absent on transports without actions.
   */
  onAction?: (handler: ((action: UnsavedAction) => Promise<boolean>) | undefined) => void
  /** Ends the connection; pending calls are rejected. */
  close: () => void
}

/** The transport of `studio-sdk/0` over the port that Studio transferred with `connect`. */
export function portTransport (port: MessagePort): Transport {
  let nextId = 1
  let closed = false
  const pending = new Map<number, { resolve: (value: unknown) => void, reject: (error: Error) => void }>()
  const listeners = new Set<(context: AppContext) => void>()
  let actionHandler: ((action: UnsavedAction) => Promise<boolean>) | undefined

  port.addEventListener('message', event => {
    const message = event.data as HostMessage
    if (message.type === 'context') {
      for (const listener of listeners) {
        listener(message.context)
      }
      return
    }
    if (message.type === 'action') {
      const answer = (ok: boolean) => port.postMessage({ type: 'actionResult', id: message.id, ok } satisfies ActionResultMessage)
      if (!actionHandler) {
        answer(false)
        return
      }
      actionHandler(message.action).then(ok => answer(ok === true), () => answer(false))
      return
    }
    const entry = pending.get(message.id)
    if (!entry) {
      return
    }
    pending.delete(message.id)
    if (message.type === 'response') {
      entry.resolve(message.result)
    } else {
      entry.reject(new StudioError(message.problem))
    }
  })
  port.start()

  return {
    call (method, params) {
      if (closed) {
        return Promise.reject(new Error('The connection to BaSyx Studio is closed.'))
      }
      const id = nextId++
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        const request: RequestMessage = { type: 'request', id, method, params }
        port.postMessage(request)
      })
    },
    onContext (listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    onAction (handler) {
      actionHandler = handler
    },
    close () {
      closed = true
      port.close()
      for (const entry of pending.values()) {
        entry.reject(new Error('The connection to BaSyx Studio was closed.'))
      }
      pending.clear()
      listeners.clear()
    },
  }
}
