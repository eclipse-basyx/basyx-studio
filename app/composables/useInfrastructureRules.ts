// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { EndpointType, InfrastructureTemplate } from '#shared/contract'
import { templateRules } from '#shared/contract'

export function useInfrastructureRules () {
  const { t } = useI18n()
  const required = (value: string) => !!value.trim() || t('targets.add.required')
  const httpUrl = (value: string) => /^https?:\/\/\S+$/.test(value.trim()) || t('targets.add.httpUrl')
  const optionalHttpUrl = (value: string) => !value.trim() || httpUrl(value)

  function endpointRules (template: InfrastructureTemplate, urls: Record<EndpointType, string>, type: EndpointType) {
    const group = templateRules[template].required.find(entry => entry.includes(type))
    if (!group) {
      return [optionalHttpUrl]
    }
    const oneOf = () => group.some(other => urls[other].trim()) || t('admin.oneOf', { types: group.map(other => t(`admin.endpointTypes.${other}`)).join(' / ') })
    return [group.length === 1 ? required : oneOf, optionalHttpUrl]
  }

  return { required, httpUrl, endpointRules }
}
