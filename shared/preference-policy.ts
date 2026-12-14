// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// How a deployment's branding shapes users' preferences (ADR 0055): defaults
// for users who keep them, and locked values. The server applies it to
// stored preferences, the browser to those of anonymous visitors (ADR 0058).

import type { BrandingSettings, LockableSetting } from './branding'
import type { Preferences } from './contract'
import { lockableSettings } from './branding'
import { defaultPreferences, preferencesSchema } from './contract'

/** The values a deployment gives preferences: defaults for users who keep them, and the locked ones. */
export interface PreferencePolicy {
  defaults: Partial<Pick<Preferences, LockableSetting>>
  locked: LockableSetting[]
  /** The UI languages users may pick; all when `null`. */
  languages: string[] | null
}

/** No defaults, no locks: Studio's own defaults apply. */
export const noPolicy: PreferencePolicy = { defaults: {}, locked: [], languages: null }

export type StoredPreferences = Partial<Record<keyof Preferences, unknown>>

/** The branding settings a policy reads; the context's branding has them too, as `null` when unset. */
type PolicySettings = { [K in 'theme' | 'background' | 'shape' | 'uiLanguage' | 'valueLanguage' | 'languages' | 'locked']?: BrandingSettings[K] | null }

/** The preference policy of a branding. */
export function preferencePolicy (settings: PolicySettings): PreferencePolicy {
  const defaults: PreferencePolicy['defaults'] = {}
  if (settings.theme) {
    defaults.theme = settings.theme
  }
  if (settings.background) {
    defaults.background = settings.background
  }
  if (settings.shape) {
    defaults.shape = settings.shape
  }
  if (settings.uiLanguage) {
    defaults.uiLanguage = settings.uiLanguage
  }
  if (settings.valueLanguage) {
    defaults.valueLanguage = settings.valueLanguage
  }
  // The accent's default is `basyx`, which stands for the deployment's accent.
  defaults.accent = 'basyx'
  return { defaults, locked: settings.locked ?? [], languages: settings.languages ?? null }
}

/** The deployment's value of a setting, else Studio's default. */
export function defaultOf (policy: PreferencePolicy, key: LockableSetting): unknown {
  return policy.defaults[key] ?? defaultPreferences[key]
}

/**
 * The preferences in effect (ADR 0055): what the user chose, the
 * deployment's defaults where they did not choose, and the deployment's
 * values for locked settings. Stored values that no longer validate fall
 * back to the defaults.
 */
export function effectivePreferences (stored: StoredPreferences, policy: PreferencePolicy = noPolicy): Preferences {
  const merged: StoredPreferences = { ...stored }
  for (const key of lockableSettings) {
    if (policy.locked.includes(key) || merged[key] === undefined) {
      merged[key] = defaultOf(policy, key)
    }
  }
  const parsed = preferencesSchema.safeParse(merged)
  const preferences = parsed.success ? parsed.data : preferencesSchema.parse(Object.fromEntries(lockableSettings.map(key => [key, defaultOf(policy, key)])))
  if (policy.languages && preferences.uiLanguage && !policy.languages.includes(preferences.uiLanguage)) {
    preferences.uiLanguage = (policy.defaults.uiLanguage as Preferences['uiLanguage']) ?? null
  }
  return preferences
}

/**
 * What to store of changed preferences, as `savePreferences` does on the
 * server: locked settings keep what was stored before, so lifting a lock
 * brings the user's own choice back, and a setting equal to the deployment's
 * default is not stored, so the user follows the deployment when it changes.
 */
export function preferencesToStore (next: Preferences, stored: StoredPreferences, policy: PreferencePolicy): StoredPreferences {
  const result: StoredPreferences = { ...next }
  for (const key of lockableSettings) {
    if (policy.locked.includes(key)) {
      result[key] = stored[key]
    } else if (next[key] === defaultOf(policy, key)) {
      result[key] = undefined
    }
  }
  return result
}
