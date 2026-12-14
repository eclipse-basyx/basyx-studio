// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Resolved } from '../model/resolve'
import type { Translate } from '@basyx/studio-app-kit/i18n'
import { bindingOf } from '../model/bindings'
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
    return {
      title: aid.property.title || aid.property.idShort,
      subtitle: t('aimc.interfaceLabel', { interface: aid.item.title || aid.item.idShort, protocol: aid.item.binding ? bindingOf(aid.item.binding).label : '—' }),
      icon: aid.item.binding ? bindingOf(aid.item.binding).icon : 'mdi-help-network-outline',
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
