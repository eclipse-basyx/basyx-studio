// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Resolved } from '../model/resolve'
import type { Translate } from '@basyx/studio-app-kit/i18n'
import { bindingOf } from '../model/bindings'
import { canDisplayAddress, canParent } from '../model/can'
import { displayValue } from '../model/resolve'

// How the editor shows AID values: icons for the JSON schema types of
// properties.

const typeIcons: Record<string, string> = {
  number: 'mdi-decimal',
  integer: 'mdi-numeric',
  boolean: 'mdi-toggle-switch-outline',
  string: 'mdi-format-text',
  object: 'mdi-code-braces',
  array: 'mdi-code-brackets',
  null: 'mdi-null',
}

/** The icon of a property's type; a neutral one for none or an unknown one. */
export function typeIcon (type: string | null | undefined): string {
  return (type && typeIcons[type]) || 'mdi-tag-outline'
}

/** What the editor shows for a source or sink: from its AID property or its AAS element. */
export interface EndpointText {
  title: string
  subtitle: string
  icon: string
  found: boolean
}

/** The text of a resolved source or sink; `t` translates the app's texts. */
export function describeEndpoint (t: Translate, resolved: Resolved): EndpointText {
  const { found, aid, location, submodelIdShort, element } = resolved
  if (!location) {
    return { title: '—', subtitle: t('aimc.noReference'), icon: 'mdi-link-variant-off', found: false }
  }
  if (!found) {
    return { title: location.idShortPath || '—', subtitle: t('aimc.notFound', { submodel: submodelIdShort ?? location.submodelId }), icon: 'mdi-alert-circle-outline', found: false }
  }
  if (aid) {
    const { item, property } = aid
    const label = t('aimc.interfaceLabel', { interface: item.title || item.idShort, protocol: item.binding ? bindingOf(item.binding).label : '—' })
    const title = property.title || property.idShort
    const frame = item.binding === 'can' ? canParent(item, property) : undefined
    const address = frame && canDisplayAddress(item, property)
    return {
      title: frame && frame.path !== property.path ? `${frame.idShort}.${title}` : title,
      subtitle: address ? `${address} · ${label}` : label,
      icon: item.binding ? bindingOf(item.binding).icon : 'mdi-help-network-outline',
      found: true,
    }
  }
  const value = displayValue(element)
  const submodel = submodelIdShort ?? location.submodelId
  return {
    title: location.idShortPath,
    subtitle: value === undefined || value === '' ? submodel : t('aimc.elementValue', { submodel, value }),
    icon: 'mdi-tag-outline',
    found: true,
  }
}
