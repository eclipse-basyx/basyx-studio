// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { PreviewSelection, PreviewWindowRequest } from '../shared/app-preview-window'
import type { ChildProcess } from 'node:child_process'
import type { AddressInfo } from 'node:net'

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'

import { app, BrowserWindow, dialog, ipcMain, nativeImage, protocol, safeStorage, session, shell } from 'electron'
import packageJson from '../package.json'
import { previewWindowUrl } from '../shared/app-preview-window'
import { databaseDirName, upgradeFailureSuffix, upgradeStartupTimeoutMs, upgradeStateSuffix } from '../shared/database-upgrade'
import { fileGrantExtensions, isFileGrantKind, isFolderKind, isSaveKind } from '../shared/file-grant-kinds'
import { PreviewWindows } from './preview-windows'

const launchSecretHeader = 'X-Studio-Launch-Secret'
const brokerSecretHeader = 'X-Studio-Broker-Secret'
const loopbackHost = '127.0.0.1'
const serviceStartupTimeoutMs = 15_000
const aasxFilters = [{ name: 'AASX package', extensions: ['aasx'] }]

// Installed apps run in sandboxed frames on their own origin (ADR 0017):
// studio-app://<installation>/<path>. The scheme is standard and secure so
// that module scripts, CORS and CSP work as on the hosted apps origin.
const appScheme = 'studio-app'
const installationIdPattern = /^app-[0-9a-f]{16}$/
protocol.registerSchemesAsPrivileged([
  { scheme: appScheme, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

// Authenticates this process to the Studio Service when it turns a path the
// user chose into a file grant. Unlike the launch secret, the renderer never
// receives it. `nuxt dev` shares it through the environment (modules/desktop-dev.ts).
const brokerSecret = process.env.STUDIO_BROKER_SECRET ?? randomBytes(32).toString('base64url')

let rendererUrl: string | undefined
let rendererLaunchSecret: string | undefined
let studioService: ChildProcess | undefined
let isQuitting = false
const previewSelections = new Map<number, PreviewSelection>()

function validateDevServerUrl (value: string): string {
  const url = new URL(value)
  const allowedHosts = new Set(['127.0.0.1', '::1', 'localhost'])

  if (url.protocol !== 'http:' || !allowedHosts.has(url.hostname)) {
    throw new Error('The Electron development server URL must use HTTP on loopback.')
  }

  return url.href
}

async function findAvailablePort (): Promise<number> {
  const server = createServer()

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, loopbackHost, resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Could not allocate a loopback port for the Studio Service.')
  }

  const port = (address as AddressInfo).port
  await new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve())
  })

  return port
}

/**
 * Waits until the service answers. While it moves its database to a newer
 * PostgreSQL version (its upgrade state file exists, ADR 0011), the deadline
 * moves along, up to `upgradeStartupTimeoutMs`: a large database takes
 * longer than a start, and a stuck start still times out. A failed upgrade
 * ends the wait at once with the reason the service recorded.
 */
async function waitForStudioService (
  url: string,
  launchSecret: string,
  child: ChildProcess,
  database: string,
): Promise<void> {
  const upgradeState = `${database}${upgradeStateSuffix}`
  const upgradeFailure = `${database}${upgradeFailureSuffix}`
  const started = Date.now()
  let deadline = started + serviceStartupTimeoutMs
  let spawnError: Error | undefined
  const captureSpawnError = (error: Error) => {
    spawnError = error
  }

  child.once('error', captureSpawnError)

  try {
    while (Date.now() < deadline) {
      if (spawnError) {
        throw spawnError
      }
      if (child.exitCode !== null) {
        throw new Error(`The Studio Service exited during startup with code ${child.exitCode}.`)
      }

      try {
        const response = await fetch(url, {
          headers: { [launchSecretHeader]: launchSecret },
          signal: AbortSignal.timeout(1000),
        })

        if (response.ok) {
          return
        }
      } catch {
        // The service has not started listening yet.
      }

      if (existsSync(upgradeFailure)) {
        throw new Error(await readFile(upgradeFailure, 'utf8'))
      }
      if (existsSync(upgradeState)) {
        deadline = Math.min(Math.max(deadline, Date.now() + serviceStartupTimeoutMs), started + upgradeStartupTimeoutMs)
      }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  } finally {
    child.off('error', captureSpawnError)
  }

  throw new Error(existsSync(upgradeState)
    ? 'Timed out while the local Studio Service moved its database to a newer PostgreSQL version.'
    : 'Timed out while starting the local Studio Service.')
}

/**
 * The key that encrypts tokens and stored secrets in the local database. It is
 * generated once and kept only encrypted by the OS credential store
 * (Keychain, DPAPI, libsecret/kwallet) through Electron safeStorage.
 */
async function loadDataKey (): Promise<string> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('The operating system credential store is not available.')
  }
  if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') {
    throw new Error('No supported credential store (libsecret or kwallet) was found. BaSyx Studio does not store keys in plain text.')
  }
  const keyFile = join(app.getPath('userData'), 'data-key.bin')
  if (existsSync(keyFile)) {
    return safeStorage.decryptString(await readFile(keyFile))
  }
  const key = randomBytes(32).toString('base64url')
  await mkdir(app.getPath('userData'), { recursive: true })
  await writeFile(keyFile, safeStorage.encryptString(key), { mode: 0o600 })
  return key
}

async function startStudioService (): Promise<{ launchSecret: string, url: string }> {
  const serverEntry = join(app.getAppPath(), '.output', 'server', 'index.mjs')
  if (!existsSync(serverEntry)) {
    throw new Error('The packaged Studio Service entry point is missing.')
  }

  const port = await findAvailablePort()
  const launchSecret = randomBytes(32).toString('base64url')
  const url = `http://${loopbackHost}:${port}/`

  const dataKey = await loadDataKey()
  const dataDir = join(app.getPath('userData'), 'studio-data')
  // A failure recorded by an earlier start is not this start's.
  await rm(join(dataDir, `${databaseDirName}${upgradeFailureSuffix}`), { force: true })

  studioService = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NITRO_HOST: loopbackHost,
      NITRO_PORT: String(port),
      NUXT_STUDIO_DEPLOYMENT_MODE: 'desktop',
      STUDIO_DATA_DIR: dataDir,
      STUDIO_DATA_KEY: dataKey,
      STUDIO_LAUNCH_SECRET: launchSecret,
      STUDIO_BROKER_SECRET: brokerSecret,
      // Backend apps run in the bundled Deno (electron-builder extraResources).
      STUDIO_DENO_PATH: join(process.resourcesPath, 'deno', process.platform === 'win32' ? 'deno.exe' : 'deno'),
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  })

  await waitForStudioService(url, launchSecret, studioService, join(dataDir, databaseDirName))
  studioService.once('exit', (code, signal) => {
    if (isQuitting) {
      return
    }

    dialog.showErrorBox(
      'BaSyx Studio Service stopped',
      `The local Studio Service exited unexpectedly (${signal ?? code ?? 'unknown reason'}).`,
    )
    app.quit()
  })
  return { launchSecret, url }
}

const isolatedSessions = new WeakSet<Electron.Session>()

/**
 * Serves app files under `studio-app:` from the Studio Service, which hands
 * them only to this process (broker secret), and keeps apps contained:
 * frames may only navigate within their own installation, and nothing but
 * the Studio page may request device permissions.
 */
function isolateApps (rendererSession: Electron.Session, url: string, launchSecret?: string): void {
  if (isolatedSessions.has(rendererSession)) {
    return
  }
  isolatedSessions.add(rendererSession)
  const rendererOrigin = new URL(url).origin

  rendererSession.protocol.handle(appScheme, async request => {
    const target = new URL(request.url)
    if (request.method !== 'GET' || !installationIdPattern.test(target.hostname)) {
      return new Response(null, { status: 404 })
    }
    const response = await fetch(new URL(`app/${target.hostname}${target.pathname}${target.search}`, url), {
      headers: {
        [brokerSecretHeader]: brokerSecret,
        ...(launchSecret ? { [launchSecretHeader]: launchSecret } : {}),
      },
    })
    // fetch has already decoded the body.
    const headers = new Headers(response.headers)
    headers.delete('content-encoding')
    headers.delete('content-length')
    return new Response(response.body, { status: response.status, headers })
  })

  rendererSession.setPermissionRequestHandler((_contents, _permission, callback, details) => {
    callback(new URL(details.requestingUrl).origin === rendererOrigin)
  })
  rendererSession.setPermissionCheckHandler((_contents, _permission, requestingOrigin) => requestingOrigin === rendererOrigin)
}

/** Whether a frame is nested in an app frame, at any depth. */
function insideAppFrame (frame: Electron.WebFrameMain | null | undefined): boolean {
  for (let parent = frame?.parent; parent; parent = parent.parent) {
    if (parent.url.startsWith(`${appScheme}:`)) {
      return true
    }
  }
  return false
}

/**
 * The page asks before it unloads while an app or Studio has unsaved changes
 * (ADR 0060); a browser shows its own question, Electron needs this one.
 */
function guardUnsavedChanges (win: BrowserWindow) {
  win.webContents.on('will-prevent-unload', event => {
    const response = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Stay', 'Leave without saving'],
      defaultId: 0,
      cancelId: 0,
      message: 'Some changes are not saved.',
      detail: 'They are lost if you leave.',
    })
    if (response === 1) {
      event.preventDefault()
    } else {
      // Staying ends a quit that this close was part of.
      isQuitting = false
    }
  })
}

/**
 * Subframes may load app entries and stay within their installation. Pages
 * an app embeds (ADR 0045) may load http(s) URLs: the app's `frame-src`
 * decides which, and Chromium checks it before the request is sent.
 * Nothing else.
 */
function guardFrameNavigation (win: BrowserWindow, url: string): void {
  const rendererOrigin = new URL(url).origin
  win.webContents.on('will-frame-navigate', event => {
    if (event.isMainFrame) {
      return
    }
    const next = new URL(event.url)
    const current = event.frame?.url ? new URL(event.frame.url) : null
    const allowed = next.origin === rendererOrigin
      || (next.protocol === `${appScheme}:` && (current?.protocol !== `${appScheme}:` || current.hostname === next.hostname))
      || ((next.protocol === 'https:' || next.protocol === 'http:') && current?.protocol !== `${appScheme}:` && insideAppFrame(event.frame))
    if (!allowed) {
      event.preventDefault()
    }
  })
}

async function createWindow (url: string, launchSecret?: string, preview?: PreviewWindowRequest): Promise<BrowserWindow> {
  const rendererSession = session.fromPartition('studio')
  isolateApps(rendererSession, url, launchSecret)

  if (launchSecret) {
    rendererSession.webRequest.onBeforeSendHeaders(
      { urls: [`${url}*`] },
      (details, callback) => {
        callback({
          requestHeaders: {
            ...details.requestHeaders,
            [launchSecretHeader]: launchSecret,
          },
        })
      },
    )
  }

  const win = new BrowserWindow({
    show: false,
    title: preview ? `Preview — ${brand.name}` : brand.name,
    // Packaged builds take the icon from electron-builder (build/icon.*);
    // the development window runs the stock Electron and needs it here. A
    // deployment's own PNG icon replaces both (ADR 0055).
    ...(brand.icon ? { icon: brand.icon } : (app.isPackaged ? {} : { icon: developmentIcon() })),
    // Room for the navigation rail, the shell list and the shell page; below
    // 960 px Studio switches to its phone layout.
    width: preview ? 1000 : 1440,
    height: preview ? 760 : 900,
    minWidth: preview ? 480 : 1024,
    minHeight: preview ? 400 : 640,
    // The main window has no native title bar: Studio's app bar is the
    // title bar, with the window controls inside it and the
    // window dragged by it (title-bar.css). The overlay exposes the controls'
    // area to the page (env(titlebar-area-*)) on every platform. Preview
    // windows have no app bar and keep the native one.
    ...(preview
      ? {}
      : {
          titleBarStyle: 'hidden' as const,
          // Centred in the 48 px bar (the buttons are 14 px high).
          trafficLightPosition: { x: 16, y: 17 },
          titleBarOverlay: process.platform === 'darwin' ? true : { height: 48 },
        }),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      session: rendererSession,
      preload: join(import.meta.dirname, 'preload.cjs'),
    },
  })
  if (preview) {
    const contentsId = win.webContents.id
    previewSelections.set(contentsId, preview.selection)
    win.once('closed', () => previewSelections.delete(contentsId))
  }
  guardUnsavedWorkspaces(win)
  guardUnsavedChanges(win)
  guardFrameNavigation(win, url)

  const allowedOrigin = new URL(url).origin
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (new URL(targetUrl).origin !== allowedOrigin) {
      event.preventDefault()
    }
  })
  // IdP sign-in for targets runs in the system browser (RFC 8252); the
  // renderer opens preview windows only through the validated native bridge.
  // Email addresses and phone numbers
  // that apps open (studio.ui.openExternal) go to the mail or phone app.
  win.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    const protocol = new URL(targetUrl).protocol
    if (['https:', 'http:', 'mailto:', 'tel:'].includes(protocol)) {
      void shell.openExternal(targetUrl)
    }
    return { action: 'deny' }
  })
  win.once('ready-to-show', () => win.show())

  try {
    await win.loadURL(preview ? previewWindowUrl(url, preview) : url)
    if (!app.isPackaged && !preview) {
      win.webContents.openDevTools()
    }
    return win
  } catch (error) {
    win.destroy()
    throw error
  }
}

const previewWindows = new PreviewWindows(async request => {
  if (!rendererUrl) {
    throw new Error('The Studio Service is not running.')
  }
  return createWindow(rendererUrl, rendererLaunchSecret, request)
})

/** Calls a Studio Service endpoint reserved for this process. */
async function callService<T> (path: string, init: { method?: string, body?: unknown } = {}): Promise<T> {
  if (!rendererUrl) {
    throw new Error('The Studio Service is not running.')
  }
  const response = await fetch(new URL(`api/studio/v1/${path}`, rendererUrl), {
    method: init.method ?? 'GET',
    headers: {
      [brokerSecretHeader]: brokerSecret,
      ...(rendererLaunchSecret ? { [launchSecretHeader]: rendererLaunchSecret } : {}),
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    throw new Error(`The Studio Service answered with HTTP ${response.status}.`)
  }
  return await response.json() as T
}

/** Only the Studio page in a Studio window may use the native bridge. */
function isTrustedSender (event: Electron.IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame
  return Boolean(rendererUrl && frame && frame === event.sender.mainFrame
    && new URL(frame.url).origin === new URL(rendererUrl).origin)
}

function registerDesktopBridge (): void {
  ipcMain.handle('studio:get-app-preview-selection', event => {
    if (!isTrustedSender(event)) {
      throw new Error('Untrusted sender.')
    }
    return previewSelections.get(event.sender.id) ?? null
  })

  ipcMain.handle('studio:open-app-preview', async (event, request: unknown) => {
    if (!isTrustedSender(event)) {
      throw new Error('Untrusted sender.')
    }
    await previewWindows.open(request)
  })

  // The window controls drawn over the title bar (Windows, Linux) take the
  // colours of Studio's theme, which the page sends when it changes; macOS
  // draws its traffic lights itself.
  ipcMain.handle('studio:set-title-bar-colors', (event, colors: unknown) => {
    if (!isTrustedSender(event)) {
      throw new Error('Untrusted sender.')
    }
    const { color, symbolColor } = (colors ?? {}) as { color?: unknown, symbolColor?: unknown }
    const hex = /^#[0-9A-F]{6}$/i
    if (typeof color !== 'string' || typeof symbolColor !== 'string' || !hex.test(color) || !hex.test(symbolColor)) {
      throw new Error('Invalid title bar colours.')
    }
    const window = BrowserWindow.fromWebContents(event.sender)
    if (window && process.platform !== 'darwin') {
      window.setTitleBarOverlay({ color, symbolColor, height: 48 })
    }
  })

  // Several packages at once, each as its own target (package editing plan, M4).
  ipcMain.handle('studio:choose-aasx-files', async event => {
    if (!isTrustedSender(event)) {
      throw new Error('Untrusted sender.')
    }
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = { properties: ['openFile' as const, 'multiSelections' as const], filters: aasxFilters }
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
    if (result.canceled) {
      return []
    }
    return Promise.all(result.filePaths.map(path => callService('desktop/file-grants', { method: 'POST', body: { path, purpose: 'open' } })))
  })

  ipcMain.handle('studio:choose-stack-files', (event, kind: unknown, suggestedName: unknown) => chooseStackFiles(event, kind, suggestedName))

  ipcMain.handle('studio:choose-save-location', async (event, suggestedName: unknown) => {
    if (!isTrustedSender(event)) {
      throw new Error('Untrusted sender.')
    }
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = { defaultPath: typeof suggestedName === 'string' ? suggestedName.replaceAll(/[/\\]/g, '_') : undefined, filters: aasxFilters }
    const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) {
      return null
    }
    const path = result.filePath.toLowerCase().endsWith('.aasx') ? result.filePath : `${result.filePath}.aasx`
    return callService('desktop/file-grants', { method: 'POST', body: { path, purpose: 'save' } })
  })
}

/**
 * Native dialogs for local BaSyx instances (ADR 0033): AASX files to load,
 * an export to import, and where to save an export; and for the App Builder
 * (ADR 0054): a signing key, and where to save a package. Each chosen path
 * becomes a single-use grant; the renderer only sees the handles.
 */
async function chooseStackFiles (event: Electron.IpcMainInvokeEvent, kind: unknown, suggestedName: unknown): Promise<StudioFileGrantResult[]> {
  if (!isTrustedSender(event)) {
    throw new Error('Untrusted sender.')
  }
  if (!isFileGrantKind(kind)) {
    throw new Error('Unknown file kind.')
  }
  const window = BrowserWindow.fromWebContents(event.sender)
  const grant = (path: string, purpose: 'open' | 'save') => callService<StudioFileGrantResult>('desktop/file-grants', { method: 'POST', body: { path, purpose, kind } })
  const extensions = [...fileGrantExtensions[kind]]
  if (isSaveKind(kind)) {
    const name = typeof suggestedName === 'string' && suggestedName ? suggestedName.replaceAll(/[/\\:*?"<>|]/g, '_').slice(0, 200) : (kind === 'app-package' ? 'app' : 'basyx')
    const extension = extensions[0]!
    const options = { defaultPath: `${name}.${extension}`, filters: [{ name: extension.toUpperCase(), extensions }] }
    const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) {
      return []
    }
    const path = result.filePath.toLowerCase().endsWith(`.${extension}`) ? result.filePath : `${result.filePath}.${extension}`
    return [await grant(path, 'save')]
  }
  if (isFolderKind(kind)) {
    const result = window ? await dialog.showOpenDialog(window, { properties: ['openDirectory'] }) : await dialog.showOpenDialog({ properties: ['openDirectory'] })
    return result.canceled || !result.filePaths[0] ? [] : [await grant(result.filePaths[0], 'open')]
  }
  const options: Electron.OpenDialogOptions = kind === 'stack-aasx'
    ? { properties: ['openFile', 'multiSelections'], filters: aasxFilters }
    : { properties: ['openFile'], filters: [{ name: kind === 'signing-key' ? 'Private key (PEM)' : 'BaSyx setup', extensions }] }
  const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
  if (result.canceled) {
    return []
  }
  return Promise.all(result.filePaths.slice(0, 20).map(path => grant(path, 'open')))
}

interface StudioFileGrantResult {
  handle: string
  fileName: string
}

/** Asks before a window with unsaved workspace changes closes. */
function guardUnsavedWorkspaces (win: BrowserWindow): void {
  // Holds for the one close that follows the question; if the page then
  // keeps the window open (its own unsaved changes), the next close asks again.
  let confirmed = false
  win.on('close', event => {
    if (confirmed) {
      confirmed = false
      return
    }
    event.preventDefault()
    // Preventing a close also cancels a running quit, so resume it afterwards.
    const quitting = isQuitting
    void callService<{ unsavedWorkspaces: string[] }>('desktop/state')
      .then(state => state.unsavedWorkspaces)
      .catch(() => [])
      .then(async unsaved => {
        if (unsaved.length > 0) {
          const { response } = await dialog.showMessageBox(win, {
            type: 'warning',
            buttons: ['Cancel', 'Close without saving'],
            defaultId: 0,
            cancelId: 0,
            message: 'Some packages have unsaved changes.',
            detail: unsaved.join('\n'),
          })
          if (response !== 1) {
            isQuitting = false
            return
          }
        }
        confirmed = true
        if (quitting) {
          app.quit()
        } else {
          win.close()
        }
      })
  })
}

/** The deployment's name and icon (ADR 0055); BaSyx Studio's until the Studio Service tells. */
const brand: { name: string, icon: Electron.NativeImage | null } = { name: 'BaSyx Studio', icon: null }

interface BrandingContext {
  product: { name: string }
  branding: { customized: boolean, organisation: string | null, logoCompact: string | null, favicon: string | null }
}

/**
 * Names the About panel and the windows after the deployment's branding
 * (branding file or administrators, ADR 0055), and gives the dock and the
 * windows its icon when that is a PNG: native icons take no SVG. The
 * installer and the app bundle keep BaSyx Studio's.
 */
async function applyBranding (): Promise<void> {
  if (!rendererUrl) {
    return
  }
  try {
    const context = await callService<BrandingContext>('context')
    if (!context.branding.customized) {
      return
    }
    brand.name = context.product.name
    app.setAboutPanelOptions({
      applicationName: context.product.name,
      applicationVersion: app.getVersion(),
      version: '',
      copyright: [context.branding.organisation ? `© ${context.branding.organisation}` : null, `Powered by Eclipse BaSyx · ${packageJson.build.copyright}`].filter(Boolean).join('\n'),
    })
    const iconPath = context.branding.logoCompact ?? context.branding.favicon
    if (iconPath?.startsWith('/')) {
      const response = await fetch(new URL(iconPath.slice(1), rendererUrl), {
        headers: rendererLaunchSecret ? { [launchSecretHeader]: rendererLaunchSecret } : {},
        signal: AbortSignal.timeout(10_000),
      })
      if (response.ok && response.headers.get('content-type') === 'image/png') {
        const image = nativeImage.createFromBuffer(Buffer.from(await response.arrayBuffer()))
        if (!image.isEmpty()) {
          brand.icon = image
          app.dock?.setIcon(image)
          for (const window of BrowserWindow.getAllWindows()) {
            window.setIcon(image)
          }
        }
      }
    }
  } catch (error) {
    console.warn(`[studio] the branding could not be applied: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Studio's icon for the development window, which runs the stock Electron. */
function developmentIcon (): string {
  return join(app.getAppPath(), 'build', 'icon.png')
}

async function start (): Promise<void> {
  registerDesktopBridge()
  // The About panel names Studio, not Electron: in development the app runs
  // inside Electron's own bundle, whose name, version and copyright it shows.
  app.setAboutPanelOptions({
    applicationName: packageJson.productName,
    applicationVersion: app.getVersion(),
    version: '',
    copyright: packageJson.build.copyright,
    ...(app.isPackaged ? {} : { iconPath: developmentIcon() }),
  })
  if (!app.isPackaged && process.platform === 'darwin') {
    app.dock?.setIcon(developmentIcon())
  }

  const devServerUrl = process.env.VITE_DEV_SERVER_URL

  if (!app.isPackaged) {
    if (!devServerUrl) {
      throw new Error('The Electron development server URL is missing.')
    }

    rendererUrl = validateDevServerUrl(devServerUrl)
    await applyBranding()
    await createWindow(rendererUrl)
    return
  }

  const production = await startStudioService()
  rendererUrl = production.url
  rendererLaunchSecret = production.launchSecret
  await applyBranding()
  await createWindow(rendererUrl, rendererLaunchSecret)
}

function handleStartupError (error: unknown): void {
  const message = error instanceof Error ? error.message : 'Unknown startup error.'
  dialog.showErrorBox('BaSyx Studio could not start', message)
  app.quit()
}

// End-to-end tests run the packaged app against a throwaway data directory.
if (process.env.STUDIO_USER_DATA_DIR) {
  app.setPath('userData', process.env.STUDIO_USER_DATA_DIR)
}

// Only one instance may own the local database and its data directory.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (window) {
      if (window.isMinimized()) {
        window.restore()
      }
      window.focus()
    }
  })
  app.whenReady().then(start).catch(handleStartupError)
} else {
  app.quit()
}

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && rendererUrl) {
    void createWindow(rendererUrl, rendererLaunchSecret).catch(handleStartupError)
  }
})

app.on('before-quit', () => {
  isQuitting = true
})

// Windows close first (and may ask about unsaved workspaces), then the service stops.
app.on('will-quit', () => {
  studioService?.kill()
  studioService = undefined
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
