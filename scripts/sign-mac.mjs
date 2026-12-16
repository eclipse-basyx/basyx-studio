// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// electron-builder's mac.sign hook (package.json). It signs the app as
// electron-builder would, with @electron/osx-sign: every nested binary from
// the inside out, with the hardened runtime, a secure timestamp and the
// entitlements electron-builder chose for it.
//
// The release workflow signs with the Eclipse Foundation's Developer ID
// through the SignPath CryptoTokenKit. Its certificate lives on a smart-card
// token, which `security find-identity` does not list, so electron-builder
// finds no identity. STUDIO_MAC_SIGN_IDENTITY names it instead, and codesign
// finds it by that name. Without it, the identity electron-builder found is
// used, and without one the app stays unsigned, as before.
import { createRequire } from 'node:module'
import process from 'node:process'

const require = createRequire(import.meta.url)

/** @param {{ identity?: string }} options The options electron-builder made for @electron/osx-sign. */
export default async function sign (options) {
  const identity = process.env.STUDIO_MAC_SIGN_IDENTITY || options.identity
  if (!identity) {
    console.log('  • skipped macOS code signing  reason=no identity')
    return
  }
  // @electron/osx-sign is a dependency of app-builder-lib, the library of
  // electron-builder, so it is resolved from there.
  const appBuilderLib = createRequire(require.resolve('electron-builder')).resolve('app-builder-lib')
  const { signAsync } = createRequire(appBuilderLib)('@electron/osx-sign')
  await signAsync({ ...options, identity, identityValidation: false })
}
