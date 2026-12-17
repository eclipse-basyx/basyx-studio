// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { StudioClient } from '@basyx/studio-sdk'
import { mountApp } from '@basyx/studio-app-kit'
import { connect } from '@basyx/studio-sdk'
import { VAlert } from 'vuetify/components/VAlert'
import { VApp } from 'vuetify/components/VApp'
import { VAppBar, VAppBarTitle } from 'vuetify/components/VAppBar'
import { VAutocomplete } from 'vuetify/components/VAutocomplete'
import { VAvatar } from 'vuetify/components/VAvatar'
import { VBtn } from 'vuetify/components/VBtn'
import { VCard, VCardActions, VCardItem, VCardSubtitle, VCardText, VCardTitle } from 'vuetify/components/VCard'
import { VCheckboxBtn } from 'vuetify/components/VCheckbox'
import { VChip } from 'vuetify/components/VChip'
import { VCombobox } from 'vuetify/components/VCombobox'
import { VDialog } from 'vuetify/components/VDialog'
import { VDivider } from 'vuetify/components/VDivider'
import { VEmptyState } from 'vuetify/components/VEmptyState'
import { VExpansionPanel, VExpansionPanels, VExpansionPanelText, VExpansionPanelTitle } from 'vuetify/components/VExpansionPanel'
import { VFileInput } from 'vuetify/components/VFileInput'
import { VCol, VRow, VSpacer } from 'vuetify/components/VGrid'
import { VIcon } from 'vuetify/components/VIcon'
import { VLayout } from 'vuetify/components/VLayout'
import { VList, VListItem, VListSubheader } from 'vuetify/components/VList'
import { VMain } from 'vuetify/components/VMain'
import { VMenu } from 'vuetify/components/VMenu'
import { VNavigationDrawer } from 'vuetify/components/VNavigationDrawer'
import { VNumberInput } from 'vuetify/components/VNumberInput'
import { VProgressLinear } from 'vuetify/components/VProgressLinear'
import { VSelect } from 'vuetify/components/VSelect'
import { VSheet } from 'vuetify/components/VSheet'
import { VStepper } from 'vuetify/components/VStepper'
import { VSwitch } from 'vuetify/components/VSwitch'
import { VTab, VTabs, VTabsWindow, VTabsWindowItem } from 'vuetify/components/VTabs'
import { VTextarea } from 'vuetify/components/VTextarea'
import { VTextField } from 'vuetify/components/VTextField'
import { VToolbar, VToolbarTitle } from 'vuetify/components/VToolbar'
import App from './App.vue'

// In Studio, the app connects to its frame. In `pnpm dev`, outside Studio,
// it runs on the test Studio of ./dev.ts; `?view=editor&edit&locale=de&dark&datalink`
// picks a view, edit mode, a locale, the dark theme and a bound DataLink. Production builds leave ./dev.ts out.
async function client (): Promise<StudioClient> {
  if (import.meta.env.DEV && window.parent === window) {
    const [{ createDevStudio }, { testTheme }] = await Promise.all([import('./dev'), import('@basyx/studio-sdk/testing')])
    const query = new URLSearchParams(location.search)
    return createDevStudio(query.get('view') ?? 'aid', query.has('edit'), { locale: query.get('locale') ?? 'en', theme: testTheme(query.has('dark')) }, query.has('datalink')).client
  }
  return connect()
}

await mountApp(App, {
  VAlert,
  VApp,
  VAppBar,
  VAppBarTitle,
  VAutocomplete,
  VAvatar,
  VBtn,
  VCard,
  VCardActions,
  VCardItem,
  VCardSubtitle,
  VCardText,
  VCardTitle,
  VCheckboxBtn,
  VChip,
  VCol,
  VCombobox,
  VDialog,
  VDivider,
  VEmptyState,
  VExpansionPanel,
  VExpansionPanels,
  VExpansionPanelText,
  VExpansionPanelTitle,
  VFileInput,
  VIcon,
  VLayout,
  VList,
  VListItem,
  VListSubheader,
  VMain,
  VMenu,
  VNavigationDrawer,
  VNumberInput,
  VProgressLinear,
  VRow,
  VSelect,
  VSheet,
  VStepper,
  VSpacer,
  VSwitch,
  VTab,
  VTabs,
  VTabsWindow,
  VTabsWindowItem,
  VTextarea,
  VTextField,
  VToolbar,
  VToolbarTitle,
}, { client: client() })
