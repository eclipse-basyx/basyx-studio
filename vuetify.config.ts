// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { badgeDefaults, buttonGroupDefaults, fieldDefaults, fullscreenDefaults, layoutDefaults, menuDefaults } from '@basyx/studio-app-kit/vuetify-defaults'
import { defineVuetifyConfiguration } from 'vuetify-nuxt-module/custom-configuration'
import { themeColors, withOnColors } from './shared/appearance.ts'

// The single place for Studio's look and feel. Components rely on these
// defaults instead of repeating props, and on Vuetify utility classes instead
// of custom CSS (see AGENTS.md and the Vue rules in eslint.config.js).
//
// A calm, bordered look (MVP-4 plan, L2): Vuetify's own palette with the BaSyx
// brand colours, small radii, outlined fields, borders instead of shadows.

// Vuetify's status colours, listed so they get on-colours below.
// The height of the headers above the list and the details pane: that of
// the page's expanded header beside them (96 px, the tabs' 44 px and its
// border), so that their lower borders line up (ADR 0060).
const paneHeaderHeight = 141

const status = {
  light: { error: '#B00020', info: '#2196F3', success: '#4CAF50', warning: '#FB8C00' },
  dark: { error: '#CF6679', info: '#2196F3', success: '#4CAF50', warning: '#FB8C00' },
}

// Studio's light and dark themes: the BaSyx accent on Vuetify's own
// surfaces, with the status colours. The accent and background chosen in
// Settings (shared/appearance.ts) are laid over them in app.vue.
// The targets page design's states (Claude Design, "AAS Targets redesign"):
// a dot, text and tinted surfaces for answering, waiting for the user's
// sign-in and not answering, the orange tint of packages, and its greys.
const tones = {
  light: {
    'online': '#2E9D4E',
    'online-text': '#1E7A3C',
    'online-tint': '#E9F5EC',
    'waiting': '#F29A1F',
    'waiting-text': '#8A4B00',
    'waiting-tint': '#FFF8EF',
    'waiting-border': '#F6DDB8',
    'waiting-title': '#6E3A00',
    'waiting-body': '#5C4A33',
    'problem': '#B00020',
    'problem-text': '#8C0019',
    'problem-tint': '#FDEDEF',
    'problem-border': '#F1C9D0',
    'problem-border-strong': '#E3A9B3',
    'secondary-tint': '#FFF4E8',
    'secondary-border': '#F6C08A',
    'neutral-tint': '#F1F3F4',
    'pill': '#F4F5F6',
    'surface-muted': '#FAFBFB',
    'ink-muted': '#3C4248',
    'ink-soft': '#5F6368',
    'outline': '#D0D4D9',
    'outline-strong': '#C9D3DA',
    'outline-bold': '#A9B1B8',
    'outline-faint': '#DDE2E6',
    'diagram-line': '#7D8790',
    'diagram-fill': '#C5CBD0',
    'line': '#E3E5E8',
    'line-soft': '#EDEFF1',
  },
  dark: {
    'online': '#4CC46F',
    'online-text': '#7FD99A',
    'online-tint': '#17301F',
    'waiting': '#F5A742',
    'waiting-text': '#F6C27A',
    'waiting-tint': '#2E2214',
    'waiting-border': '#5A4122',
    'waiting-title': '#F8D29E',
    'waiting-body': '#D9C3A5',
    'problem': '#F2697F',
    'problem-text': '#F59AA9',
    'problem-tint': '#351A1F',
    'problem-border': '#5C2A33',
    'problem-border-strong': '#7A3542',
    'secondary-tint': '#2E2114',
    'secondary-border': '#7A5530',
    'neutral-tint': '#2A2A2A',
    'pill': '#2C2C2C',
    'surface-muted': '#222222',
    'ink-muted': '#C8CCD0',
    'ink-soft': '#A0A6AC',
    'outline': '#4A4A4A',
    'outline-strong': '#555555',
    'outline-bold': '#6A7076',
    'outline-faint': '#3E3E3E',
    'diagram-line': '#8A939B',
    'diagram-fill': '#4A5056',
    'line': '#333333',
    'line-soft': '#2C2C2C',
  },
}

const modeThemes = Object.fromEntries([false, true].map(dark => [dark ? 'dark' : 'light', {
  dark,
  colors: { ...themeColors('basyx', 'neutral', dark), ...withOnColors(status[dark ? 'dark' : 'light']), ...tones[dark ? 'dark' : 'light'] },
}]))

// The App Builder's own look (ADR 0054), after the apps of the coding agents it
// drives: a warm ivory page, a darker sidebar and white raised surfaces. The
// accent is Studio's: the page wraps itself in these themes
// (<v-theme-provider>) and copies the primary colour that the user chose in
// Settings into them (app-builder/App.vue); the BaSyx accent is the fallback.
const claudeColors = {
  light: {
    'background': '#FAF9F5',
    'surface': '#FFFFFF',
    'surface-light': '#F0EEE6',
    'card-header': '#F5F4ED',
    'sidebar': '#F0EEE6',
    'secondary': '#6B6A63',
  },
  dark: {
    'background': '#262624',
    'surface': '#30302E',
    'surface-light': '#3A3A37',
    'card-header': '#30302E',
    'sidebar': '#1F1E1D',
    'secondary': '#B0AEA5',
  },
} as const
const claudeThemes = Object.fromEntries([false, true].map(dark => [dark ? 'claude-dark' : 'claude-light', {
  dark,
  colors: {
    ...modeThemes[dark ? 'dark' : 'light']!.colors,
    ...withOnColors(claudeColors[dark ? 'dark' : 'light']),
    'on-background': dark ? '#FAF9F5' : '#141413',
    'on-surface': dark ? '#FAF9F5' : '#141413',
  },
}]))

export default defineVuetifyConfiguration({
  theme: {
    // An explicit theme, so server rendering and hydration agree: the module
    // picks light or dark from the color-scheme cookie or the
    // Sec-CH-Prefers-Color-Scheme client hint (nuxt.config.ts:
    // vuetify.moduleOptions.ssrClientHints). The user's choice in Settings
    // (including "system") is applied in app.vue after hydration.
    defaultTheme: 'light',
    themes: {
      ...modeThemes,
      ...claudeThemes,
      // Easter egg: the Konami code (default layout) applies it to the app for
      // the session, scoped through <v-app :theme>, so the color-scheme cookie
      // and the stored theme stay as they are.
      arcade: {
        dark: true,
        colors: {
          ...withOnColors({
            background: '#0B0B1A',
            surface: '#14142B',
            frame: '#14142B',
            primary: '#39FF14',
            secondary: '#FF2BD6',
            error: '#FF3B3B',
            info: '#00E5FF',
            success: '#39FF14',
            warning: '#FFE600',
          }),
          'dialog-header': '#1E1E3A',
        },
      },
    },
  },

  // Below 960 px (md) drawers become temporary and the layout switches to the
  // phone navigation; Vuetify's default would do this up to 1280 px.
  display: { mobileBreakpoint: 'md' },

  // Virtual components for recurring roles; use them instead of restating props.
  aliases: {
    // The main action of a view or dialog (save, sign in, add, delete).
    VBtnPrimary: 'VBtn',
    // A further action beside the main one, e.g. on the left of a dialog's
    // actions: bordered and filled, as in the BaSyx AAS Web UI and shadcn.
    VBtnSecondary: 'VBtn',
    // An icon-only choice in a v-btn-toggle; its defaults are shared with
    // the apps (@basyx/studio-app-kit/vuetify-defaults).
    VBtnToggleIcon: 'VBtn',
    // An icon-only action in a v-btn-group, the same size as VBtnToggleIcon.
    VBtnGroupIcon: 'VBtn',
    // A small icon action in a compact header, e.g. of an Overview widget or
    // a value tile: comfortable density keeps the header one line high.
    VBtnWidgetIcon: 'VBtn',
    // Text-sized settings under the App Builder's prompt box.
    VBtnChatSetting: 'VBtn',
    // Back, forward and the list toggle in the desktop title bar: plain and
    // narrow; back and forward sit closer together than the bar's controls.
    VBtnHistory: 'VBtn',
    // Pane container of a full-height page area: fixed height, scrolling body.
    VCardPane: 'VCard',
    // The card of a full-screen dialog: edge to edge, without radius or border.
    VCardFullscreen: 'VCard',
    // The page in the desktop window: a panel inset in the frame of the
    // title bar, the rail, the side list and the bottom edge, with rounded
    // corners and a thin border.
    VSheetWindowContent: 'VSheet',
    // The header of a container card (dialogs, Overview widgets, panes): a
    // tinted band that sets the title apart from the content. Value cards
    // and list rows keep their plain surface.
    VCardHeader: 'VCardItem',
    // Records in a bordered card (infrastructures, targets, apps), divided by
    // v-divider: slim, square rows, and the row icon (RecordListItem) as far
    // from the left edge as from the top and bottom.
    VListRecords: 'VList',
    // The fields of a resource form (shell, submodel, element): the same
    // comfortable inputs in the drawer and in dialogs, which default to compact.
    VFormFields: 'VSheet',
    // The whole of v-main, below the app bar and beside the rail, for a page
    // that is one frame: a full-page app module (ADR 0045).
    VSheetFullPage: 'VSheet',
    // The targets page (Claude Design, "AAS Targets redesign"):
    // the header band tinted with the accent, the infrastructure cards, the
    // tiles of recent items and local packages, the state filter chips, the
    // white bordered buttons beside the main action, the service pills, the
    // feature tags and the Managed badge, and the state dots.
    VSheetHero: 'VSheet',
    VCardInfrastructure: 'VCard',
    VCardTile: 'VCard',
    VChipFilter: 'VChip',
    VBtnOutline: 'VBtn',
    VSheetPill: 'VSheet',
    VSheetFeature: 'VSheet',
    VSheetBadge: 'VSheet',
    VSheetDot: 'VSheet',
    // A text link beside a heading (Show history, Change, Edit).
    VBtnLink: 'VBtn',
    // The drawer that manages an infrastructure, from its card.
    VNavigationDrawerInfrastructure: 'VNavigationDrawer',
    // Its Delete button: white, with a red outline and text.
    VBtnRemove: 'VBtn',
    // The dialog that adds an infrastructure, and its address field.
    VDialogInfrastructure: 'VDialog',
    VTextFieldAddress: 'VTextField',
    // The App Builder's prompt box: a large rounded surface that holds the
    // text, the model and the send button, with no field outline of its own.
    VSheetComposer: 'VSheet',
    // The App Builder's page (ADR 0054): a full page with dense defaults.
    VSheetAppBuilder: 'VSheet',
    // The inline and detached App Builder preview headers.
    VSheetPreviewToolbar: 'VSheet',
    // A page's header above its content, in the drawers' colour, with the
    // page's tabs on its lower edge (shells and submodels, ADR 0060).
    VSheetPageHeader: 'VSheet',
    // The header of a drawer (the shell list's search, the details' title and
    // tabs), as high as the page's header beside it.
    VSheetPaneHeader: 'VSheet',
    // The divider between groups of tabs (a page's views and its apps),
    // shared with the apps (@basyx/studio-app-kit/vuetify-defaults).
    VDividerTabs: 'VDivider',
    // The dot that marks unsaved changes, shared with the apps
    // (@basyx/studio-app-kit/vuetify-defaults).
    VBadgeUnsaved: 'VBadge',
  },

  defaults: {
    // The app bar, drawers, toolbars and tabs, shared with the apps
    // (@basyx/studio-app-kit/vuetify-defaults).
    ...layoutDefaults,
    // The app bar's icons are smaller than the page's, as in a title bar.
    VAppBar: { ...layoutDefaults.VAppBar, VIcon: { size: 'small' } },
    VAvatar: { rounded: 'lg' },
    // A dot (a tab's unsaved changes) small beside the text, not a bullet.
    VBadge: { dotSize: 6 },
    ...badgeDefaults,
    VBtn: { variant: 'text', rounded: 'lg', class: 'text-none' },
    VBtnPrimary: { color: 'primary', variant: 'flat', rounded: 'lg', class: 'text-none' },
    VBtnSecondary: { color: 'surface-light', variant: 'flat', border: true, rounded: 'lg', class: 'text-none' },
    // One bordered group, divided between its buttons. Only the group is
    // rounded: the buttons' own rounding (VBtn above) would show at the dividers.
    // VBtnToggle, VBtnGroup, VBtnToggleIcon and VBtnGroupIcon, shared with the bundled apps.
    ...buttonGroupDefaults,
    VBtnWidgetIcon: { variant: 'text', rounded: 'lg', density: 'comfortable', size: 'small' },
    VBtnHistory: { variant: 'plain', rounded: 'lg', density: 'compact' },
    VBtnChatSetting: { variant: 'text', rounded: 'lg', density: 'compact', size: 'small', minWidth: 0, class: 'text-none px-2' },
    VCard: { flat: true, border: true, rounded: 'lg' },
    // Full-screen surfaces, as in the apps: no border, no radius.
    ...fullscreenDefaults,
    VCardHeader: { class: 'bg-card-header' },
    VCardPane: {
      flat: true,
      border: true,
      rounded: 'lg',
      height: 'calc(100vh - 190px)',
      minHeight: 320,
      class: 'd-flex flex-column',
    },
    // Overlays keep a shadow so they stand out from the page.
    // Dialogs use compact fields: forms in dialogs stay short.
    VDialog: {
      // The dialog's own card has a shadow; cards inside it (sections, lists) are bordered only.
      VCard: { flat: false, VCard: { flat: true } },
      VTextField: { density: 'compact' },
      VSelect: { density: 'compact' },
      VAutocomplete: { density: 'compact' },
      VFileInput: { density: 'compact' },
      VTextarea: { density: 'compact' },
      VNumberInput: { density: 'compact' },
    },
    // Menus as in the apps (@basyx/studio-app-kit/vuetify-defaults).
    ...menuDefaults,
    // Compact lists throughout: more rows on screen, as in the BaSyx Web UI and shadcn.
    VList: { color: 'primary', density: 'compact', bgColor: 'transparent' },
    VListItem: { rounded: 'lg', VBtn: { size: 'small' } },
    // Its corners and border follow the window's (useWindowPanel).
    VSheetWindowContent: {
      color: 'background',
      // The window between the title bar and the bottom edge; the page
      // scrolls inside it, so the scrollbar stays in the panel.
      height: 'calc(100dvh - var(--v-layout-top) - var(--v-layout-bottom))',
      class: 'overflow-y-auto',
    },
    VSheetFullPage: {
      color: 'transparent',
      rounded: 0,
      // The page panel (VSheetWindowContent) around it already fills the
      // window and may have a border: the window's height would be its border
      // too much, and the panel would scroll by it.
      height: '100%',
      class: 'd-flex flex-column',
      // A page wizard uses the stepper as a flat progress header above its form.
      VStepper: {
        flat: true,
        rounded: 0,
        VStepperHeader: { class: 'elevation-0' },
        VStepperItem: { color: 'primary' },
      },
      VCheckbox: { VLabel: { class: 'text-body-medium text-wrap' } },
      // Small actions next to table values have no surrounding frame.
      VTable: {
        VBtnGroup: { border: false, divided: false, size: 'small', density: 'comfortable', VIcon: { size: 18 } },
      },
    },
    // The App Builder's page: a full page as VSheetFullPage, dense throughout
    // like the coding agents' own apps (small buttons, 32 px rows, compact
    // cards, fields and tool-call rows).
    VSheetAppBuilder: {
      color: 'transparent',
      rounded: 0,
      height: 'calc(100dvh - var(--v-layout-top) - var(--v-layout-bottom))',
      class: 'd-flex flex-column',
      VBtn: { density: 'compact' },
      VListItem: { minHeight: 32 },
      VCardItem: { density: 'compact' },
      VCardActions: { class: 'py-1 px-3' },
      VCardText: { class: 'pt-0 pb-2 px-3' },
      VExpansionPanelTitle: { minHeight: 36, static: true, class: 'py-1 px-3' },
      // Alerts read like the chat's text: 14 px instead of the body's 16 px,
      // a 20 px icon instead of 28 px, and their own height (flex: 0 0 auto
      // instead of Vuetify's flex: 1 1, which in the preview's column
      // stretched a hint over the whole pane).
      VAlert: { density: 'compact', iconSize: 20, class: 'text-body-medium flex-0-0' },
      VChip: { size: 'x-small' },
      VTextField: { density: 'compact' },
      VSelect: { density: 'compact' },
      VAutocomplete: { density: 'compact' },
      VTextarea: { density: 'compact' },
      VRadioGroup: { density: 'compact' },
      VRadio: { density: 'compact' },
    },
    VSheetPageHeader: {
      color: 'surface',
      rounded: 0,
      class: 'd-flex flex-column flex-shrink-0 border-b px-4',
      // Its actions are a size smaller than the page's, as in a toolbar,
      // and slim, so that a row of them keeps room for the title.
      VBtn: { density: 'comfortable' },
      VBtnPrimary: { density: 'comfortable', slim: true },
      VBtnSecondary: { density: 'comfortable', slim: true },
    },
    VSheetPaneHeader: {
      color: 'transparent',
      rounded: 0,
      minHeight: paneHeaderHeight,
      class: 'd-flex flex-column flex-shrink-0 border-b',
    },
    VSheetPreviewToolbar: {
      color: 'transparent',
      class: 'd-flex align-center ga-2 ps-4 pe-2 py-1 border-b',
      VBtn: { VIcon: { size: 'small' } },
    },
    VSheetComposer: {
      color: 'surface',
      rounded: 'lg',
      border: true,
      elevation: 2,
      // One line that grows with the text, the send button beside it at the bottom.
      class: 'd-flex align-end ga-1 pe-2',
      // Solo, flat and transparent instead of plain: it pads above and below the text alike, so the text is centred.
      VTextarea: { variant: 'solo', flat: true, bgColor: 'transparent', rows: 1, autoGrow: true, maxRows: 10, density: 'compact', class: 'flex-grow-1' },
      // Send and stop: an icon in the accent colour, without a background of its own.
      VBtn: { color: 'primary', density: 'compact', class: 'mb-1' },
    },
    VFormFields: {
      color: 'transparent',
      VTextField: { density: 'comfortable' },
      VSelect: { density: 'comfortable' },
      VCombobox: { density: 'comfortable' },
      VAutocomplete: { density: 'comfortable' },
      VTextarea: { density: 'comfortable' },
      VFileInput: { density: 'comfortable' },
    },
    VListRecords: { slim: true, lines: 'two', class: 'py-0', VListItem: { rounded: false, class: 'ps-3' } },
    VChip: { label: true, size: 'small', variant: 'tonal' },
    // The targets page, as its design draws it (see the aliases).
    VSheetHero: {
      color: 'surface-accent',
      rounded: 'panel',
      border: true,
      class: 'border-accent-border border-opacity-100 d-flex flex-wrap align-center justify-space-between gc-6 gr-4 px-6 py-5',
      VBtnPrimary: { height: 40, class: 'text-none px-4' },
      VBtnOutline: { height: 40, class: 'text-none px-4 border-outline-strong border-opacity-100' },
      VBtnGroupIcon: { variant: 'flat', color: 'surface' },
      VBtnGroup: { density: 'comfortable', variant: 'flat', color: 'surface', class: 'border-outline-strong border-opacity-100', VBtn: { rounded: false } },
    },
    VCardInfrastructure: {
      flat: true,
      border: true,
      rounded: 'panel',
      class: 'border-line border-opacity-100 d-flex flex-column h-100',
      // The menu's button: 40 px, in the secondary text colour.
      VBtn: { height: 40, width: 40, class: 'text-none text-medium-emphasis', VIcon: { size: 18 } },
      VBtnPrimary: { height: 40, class: 'text-none px-4' },
      VBtnOutline: { height: 40, class: 'text-none px-3-5 border-outline-strong border-opacity-100' },
    },
    VCardTile: { flat: true, border: true, rounded: 'tile', class: 'border-line border-opacity-100' },
    VChipFilter: { label: false, variant: 'text', border: true, rounded: 'pill', size: 'default', class: 'text-body-compact px-3 border-opacity-100' },
    VBtnOutline: { color: 'surface', variant: 'flat', border: true, rounded: 'lg', class: 'text-none border-outline-strong border-opacity-100' },
    VSheetPill: { color: 'pill', height: 26, rounded: 'pill', class: 'd-inline-flex align-center ga-1-5 px-2-5 text-body-small' },
    VSheetFeature: { height: 26, rounded: 'tag', border: true, class: 'border-accent-border border-opacity-100 text-primary-strong d-inline-flex align-center ga-1-5 px-2-5 text-body-small' },
    VSheetBadge: { color: 'neutral-tint', height: 22, rounded: 'pill', class: 'text-ink-muted d-inline-flex align-center ga-1 px-2 text-body-small' },
    VSheetDot: { height: 8, width: 8, rounded: 'circle', class: 'flex-0-0' },
    VBtnLink: { variant: 'text', color: 'primary', height: 'auto', minWidth: 0, ripple: false, class: 'text-none text-body-compact font-weight-medium px-0' },
    VNavigationDrawerInfrastructure: {
      location: 'end',
      temporary: true,
      width: 600,
      class: 'text-body-page',
      VTabs: { color: 'primary-strong', baseColor: 'ink-soft', sliderColor: 'primary', height: 42, VTab: { minWidth: 0, class: 'text-none px-3 font-weight-regular', selectedClass: 'v-tab--selected font-weight-medium' } },
      VBtnPrimary: { class: 'text-none px-3-5' },
      VBtnOutline: { class: 'text-none px-3 border-outline-strong border-opacity-100' },
    },
    VBtnRemove: { color: 'surface', variant: 'flat', border: true, rounded: 'lg', height: 36, class: 'text-none px-3-5 border-problem-border-strong border-opacity-100 text-problem-text' },
    // The design's width, radius, header, body and footer. A dialog's content
    // takes the root defaults and those under `VDialog` (VDialog's own
    // defaults provider), so its contextual defaults are under `VDialog`
    // here, merged with Studio's below.
    VDialogInfrastructure: {
      persistent: true,
      scrollable: true,
      width: 760,
      VDialog: {
        VCard: { rounded: 'dialog', border: false, VCard: { rounded: 'lg', border: true } },
        VCardHeader: { class: 'bg-card-header pt-4-5 pb-4-5 pe-4 ps-6' },
        VCardTitle: { class: 'text-title-dialog pa-0' },
        VCardActions: { class: 'flex-wrap ga-2 py-3-5 pe-4 ps-6' },
        VDivider: { color: 'line', opacity: 1 },
        VBtnPrimary: { height: 40, class: 'text-none px-4' },
        VBtnOutline: { height: 40, class: 'text-none px-4 border-outline-strong border-opacity-100' },
      },
    },
    VTextFieldAddress: {
      ...fieldDefaults.VTextField,
      color: 'primary',
      rounded: 'box',
      hideDetails: 'auto',
      VField: { class: 'text-body-address text-mono ps-3-5 pe-2' },
    },
    VAlert: { border: 'start', variant: 'tonal', VBtn: { size: 'small' } },
    // Fields, checkboxes and switches, shared with the bundled apps.
    ...fieldDefaults,
    VProgressLinear: { indeterminate: true, color: 'primary' },
    VBreadcrumbs: { class: 'pa-0' },
    // Items register from props, so closed groups are not rendered: large lists stay fast (MVP-4 plan, T1).
    VTreeview: { density: 'compact', activatable: true, color: 'primary', itemsRegistration: 'props' },
    VTooltip: { location: 'bottom', openDelay: 400 },
    VExpansionPanels: { variant: 'accordion', flat: true },
    VDataTable: { hover: true, density: 'comfortable' },
    VContainer: { fluid: true, maxWidth: 1280, class: 'pa-2 pa-sm-3 pa-md-4' },
  },
})
