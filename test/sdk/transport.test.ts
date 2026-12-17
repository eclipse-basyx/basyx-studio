// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { AppContext, HostMessage, RequestMessage, ShellSummary } from '@basyx/studio-sdk'
import { portTransport, saveFileMaxBytes, StudioClient, StudioError } from '@basyx/studio-sdk'
import { createTestStudio, studioError, testContext } from '@basyx/studio-sdk/testing'
import { describe, expect, it } from 'vitest'

// The client on its transports (MVP-7 D1 and D2, ADR 0043): the MessagePort
// of studio-sdk/0 and the in-memory Studio for dev servers and tests.

const shell: ShellSummary = { id: 'urn:example:shell:1', idShort: 'Pump', displayName: [], assetKind: 'Instance', globalAssetId: null, assetType: 'urn:example:type:pump', specificAssetIds: [{ name: 'serialNumber', value: 'P-1' }] }

describe('portTransport', () => {
  /** A client on one end of a channel, and a host on the other that answers with `respond`. */
  function connected (respond: (request: RequestMessage) => HostMessage) {
    const channel = new MessageChannel()
    channel.port2.addEventListener('message', event => channel.port2.postMessage(respond(event.data as RequestMessage)))
    channel.port2.start()
    const client = new StudioClient(portTransport(channel.port1), testContext())
    return { client, host: channel.port2 }
  }

  it('answers calls and refusals from the host', async () => {
    const { client } = connected(request => request.method === 'studio.aas.getShell'
      ? { type: 'error', id: request.id, problem: { code: 'target_resource_not_found', title: 'Not found', status: 404, retryable: false } }
      : { type: 'response', id: request.id, result: { items: [shell], page: { nextCursor: null, hasMore: false } } })
    await expect(client.aas.listShells()).resolves.toMatchObject({ items: [shell] })
    const refused = await client.aas.getShell('urn:missing').catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(StudioError)
    expect((refused as StudioError).code).toBe('target_resource_not_found')
    client.close()
  })

  it('follows the context the host sends', async () => {
    const { client, host } = connected(request => ({ type: 'response', id: request.id, result: null }))
    const seen = new Promise<AppContext>(resolve => client.onContext(resolve))
    host.postMessage({ type: 'context', context: testContext({ subPath: 'shells/1' }) } satisfies HostMessage)
    expect((await seen).subPath).toBe('shells/1')
    expect(client.context.subPath).toBe('shells/1')
    client.close()
  })

  it('saves or discards when Studio asks, and answers false without a handler (app API 0.1.19)', async () => {
    const { client, host } = connected(request => ({ type: 'response', id: request.id, result: null }))
    const results: unknown[] = []
    host.addEventListener('message', event => {
      if ((event.data as { type: string }).type === 'actionResult') {
        results.push(event.data)
      }
    })
    const answered = (count: number) => new Promise<void>(resolve => {
      const check = () => (results.length >= count ? resolve() : setTimeout(check, 1))
      check()
    })
    host.postMessage({ type: 'action', id: 1, action: 'save' } satisfies HostMessage)
    await answered(1)
    const actions: string[] = []
    client.ui.onUnsavedAction(action => {
      actions.push(action)
      return action === 'save'
    })
    host.postMessage({ type: 'action', id: 2, action: 'save' } satisfies HostMessage)
    host.postMessage({ type: 'action', id: 3, action: 'discard' } satisfies HostMessage)
    await answered(3)
    expect(results).toEqual([{ type: 'actionResult', id: 1, ok: false }, { type: 'actionResult', id: 2, ok: true }, { type: 'actionResult', id: 3, ok: false }])
    expect(actions).toEqual(['save', 'discard'])
    client.close()
  })

  it('rejects calls after close', async () => {
    const { client } = connected(request => ({ type: 'response', id: request.id, result: null }))
    client.close()
    await expect(client.ui.setHeight(10)).rejects.toThrow('closed')
  })
})

describe('createTestStudio', () => {
  it('answers with the handlers and records the calls', async () => {
    const studio = createTestStudio({
      handlers: { 'studio.aas.listShells': ({ limit }) => ({ items: [shell].slice(0, limit), page: { nextCursor: null, hasMore: false } }) },
    })
    const page = await studio.client.aas.listShells({ limit: 1 })
    expect(page.items).toEqual([shell])
    expect(studio.calls).toEqual([{ method: 'studio.aas.listShells', params: { limit: 1 } }])
  })

  it('copies values as a MessagePort does', async () => {
    const items = [shell]
    const studio = createTestStudio({ handlers: { 'studio.aas.listShells': () => ({ items, page: { nextCursor: null, hasMore: false } }) } })
    const page = await studio.client.aas.listShells()
    page.items.pop()
    expect(items).toHaveLength(1)
    await expect(studio.client.call('studio.ui.notify', { message: 'x', level: 'info', extra: () => 1 } as never)).rejects.toThrow()
  })

  it('records unsaved changes and lets a test ask the app to save (app API 0.1.19)', async () => {
    const studio = createTestStudio()
    await studio.client.ui.setUnsavedChanges([{ title: 'Interface HTTP' }])
    expect(studio.unsavedChanges).toEqual([{ title: 'Interface HTTP' }])
    expect(studio.canSave).toBe(false)
    await expect(studio.requestAction('save')).resolves.toBe(false)
    studio.client.ui.onUnsavedAction(() => true)
    await studio.client.ui.setUnsavedChanges([{ title: 'Interface HTTP' }])
    expect(studio.canSave).toBe(true)
    await expect(studio.requestAction('save')).resolves.toBe(true)
  })

  it('answers Studio’s UI methods and moves the sub-path on navigate', async () => {
    const studio = createTestStudio({ context: { locale: 'de' } })
    const changed = new Promise<AppContext>(resolve => studio.client.onContext(resolve))
    await studio.client.ui.navigate('shells/1')
    expect((await changed).subPath).toBe('shells/1')
    expect(studio.client.context).toMatchObject({ subPath: 'shells/1', locale: 'de' })
    await studio.client.ui.notify('Saved', 'success')
    expect(studio.notifications).toEqual([{ message: 'Saved', level: 'success' }])
    await expect(studio.client.call('studio.ui.getContext', {})).resolves.toMatchObject({ subPath: 'shells/1' })
  })

  it('pushes sub-paths that back and forward move through, as the browser does (app API 0.1.8)', async () => {
    const studio = createTestStudio()
    await studio.client.ui.navigate('shells/1', { history: 'push' })
    await studio.client.ui.navigate('shells/1/files', { history: 'push' })
    await studio.client.ui.navigate('shells/1/documents')
    expect(studio.navigations).toEqual([
      { subPath: 'shells/1', history: 'push' },
      { subPath: 'shells/1/files', history: 'push' },
      { subPath: 'shells/1/documents', history: 'replace' },
    ])
    // Only pushed entries are sent: the old client sends no history at all.
    expect(studio.calls.map(call => call.params)).toEqual([
      { subPath: 'shells/1', history: 'push' },
      { subPath: 'shells/1/files', history: 'push' },
      { subPath: 'shells/1/documents' },
    ])
    expect(studio.back()).toBe(true)
    expect(studio.client.context.subPath).toBe('shells/1')
    expect(studio.back()).toBe(true)
    expect(studio.client.context.subPath).toBe('')
    expect(studio.back()).toBe(false)
    expect(studio.forward()).toBe(true)
    expect(studio.forward()).toBe(true)
    expect(studio.client.context.subPath).toBe('shells/1/documents')
    expect(studio.forward()).toBe(false)
  })

  it('records the shells an app opens', async () => {
    const studio = createTestStudio({ permissions: ['studio.ui.navigation'] })
    await studio.client.ui.openShell('urn:example:aas:1')
    await studio.client.ui.openShell('urn:example:aas:1', { submodelId: 'urn:example:sm:bom' })
    expect(studio.openedShells).toEqual([{ shellId: 'urn:example:aas:1' }, { shellId: 'urn:example:aas:1', submodelId: 'urn:example:sm:bom' }])
    expect(studio.calls.map(call => call.method)).toEqual(['studio.ui.openShell', 'studio.ui.openShell'])
    await expect(createTestStudio({ permissions: [] }).client.ui.openShell('urn:example:aas:1')).rejects.toMatchObject({ code: 'app_permission_not_declared' })
  })

  it('records the views an app opens, open until the user closes them', async () => {
    const studio = createTestStudio({ permissions: ['studio.ui.navigation'] })
    const seen: (boolean | undefined)[] = []
    studio.client.onContext(context => seen.push(context.fullscreenOpen))
    await studio.client.ui.openView('urn:example:sm:bom', { shellId: 'urn:example:aas:1' })
    expect(studio.openedViews).toEqual([{ submodelId: 'urn:example:sm:bom', shellId: 'urn:example:aas:1' }])
    expect(studio.context.fullscreenOpen).toBe(true)
    studio.setContext({ fullscreenOpen: false })
    expect(seen).toEqual([true, false])
    await expect(createTestStudio({ permissions: [] }).client.ui.openView('urn:example:sm:bom')).rejects.toMatchObject({ code: 'app_permission_not_declared' })
  })

  it('keeps the view state an app reports, without a permission (app API 0.1.13)', async () => {
    const studio = createTestStudio({ permissions: [] })
    expect(studio.viewState).toBe('')
    await studio.client.ui.setViewState('{"document":"Documents[1]"}')
    await studio.client.ui.setViewState('{"document":"Documents[3]"}')
    expect(studio.viewState).toBe('{"document":"Documents[3]"}')
  })

  it('keeps the files an app saves, with studio.ui.saveFiles only (app API 0.1.14)', async () => {
    const studio = createTestStudio({ permissions: ['studio.ui.saveFiles'] })
    await studio.client.ui.saveFile('Jane Doe.vcf', 'BEGIN:VCARD\r\nEND:VCARD\r\n', 'text/vcard')
    await studio.client.ui.saveFile('notes.txt', 'Notes')
    expect(studio.savedFiles).toEqual([
      { fileName: 'Jane Doe.vcf', contentType: 'text/vcard', text: 'BEGIN:VCARD\r\nEND:VCARD\r\n' },
      { fileName: 'notes.txt', contentType: 'text/plain', text: 'Notes' },
    ])
    await expect(createTestStudio({ permissions: [] }).client.ui.saveFile('a.txt', 'a')).rejects.toMatchObject({ code: 'app_permission_not_declared' })
  })

  it('saves bytes as binary files, up to saveFileMaxBytes (app API 0.1.21)', async () => {
    const studio = createTestStudio({ permissions: ['studio.ui.saveFiles'] })
    const png = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x00, 0xFF])
    await studio.client.ui.saveFile('chart.png', png, 'image/png')
    await studio.client.ui.saveFile('chart.bin', png.buffer)
    expect(studio.savedFiles).toEqual([
      { fileName: 'chart.png', contentType: 'image/png', data: png },
      { fileName: 'chart.bin', contentType: 'application/octet-stream', data: png.buffer },
    ])
    await expect(studio.client.ui.saveFile('big.bin', new ArrayBuffer(saveFileMaxBytes + 1))).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(studio.client.call('studio.ui.saveFile', { fileName: 'both.png', contentType: 'image/png', text: 'x', data: png } as never)).rejects.toMatchObject({ code: 'invalid_request' })
  })

  it('sends a changed context to the app', () => {
    const studio = createTestStudio()
    studio.setContext({ theme: { dark: true, colors: {} } })
    expect(studio.client.context.theme.dark).toBe(true)
  })

  it('refuses methods without a handler and undeclared permissions as Studio does', async () => {
    const studio = createTestStudio({
      permissions: ['studio.aas.read'],
      handlers: { 'studio.ui.copyText': () => null },
    })
    await expect(studio.client.aas.getShell('x')).rejects.toMatchObject({ code: 'unsupported_operation' })
    await expect(studio.client.ui.copyText('x')).rejects.toMatchObject({ code: 'app_permission_not_declared', problem: { status: 403 } })
    await expect(studio.client.call('studio.nothing' as never, {} as never)).rejects.toMatchObject({ code: 'invalid_request' })
  })

  it('passes refusals from handlers on and reports other errors as internal errors', async () => {
    const studio = createTestStudio({
      handlers: {
        'studio.aas.getShell': () => {
          throw studioError('target_forbidden', 'No access.', 403)
        },
        'studio.aas.getSubmodel': () => {
          throw new Error('broken fixture')
        },
      },
    })
    await expect(studio.client.aas.getShell('x')).rejects.toMatchObject({ code: 'target_forbidden', message: 'No access.' })
    await expect(studio.client.aas.getSubmodel('x')).rejects.toMatchObject({ code: 'internal_error', message: 'broken fixture' })
  })

  it('rejects calls after close', async () => {
    const studio = createTestStudio()
    studio.close()
    await expect(studio.client.ui.setHeight(1)).rejects.toThrow('closed')
  })

  it('rejects pending calls on close and ignores their handlers’ results', async () => {
    let started!: () => void
    let finish!: (submodel: Record<string, unknown>) => void
    const running = new Promise<void>(resolve => (started = resolve))
    const studio = createTestStudio({
      handlers: {
        'studio.aas.getSubmodel': () => new Promise(resolve => {
          finish = resolve
          started()
        }),
      },
    })
    const call = studio.client.aas.getSubmodel('urn:x')
    await running
    studio.close()
    finish({ modelType: 'Submodel' })
    await expect(call).rejects.toThrow('closed')
  })
})
