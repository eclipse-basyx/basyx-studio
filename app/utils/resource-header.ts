import type { ComputedRef, InjectionKey, Ref } from 'vue'

/** A part of the muted line under a resource's title (`ResourceHeader`). */
export interface HeaderMeta {
  text: string
  icon: string
  class?: string
}

/** An identifier row of the header: label, value and a copy button. */
export interface HeaderIdentifier {
  label: string
  value: string
  icon: string
}

/** A link of an action's menu, e.g. one export format. */
export interface HeaderActionItem {
  title: string
  subtitle?: string
  icon: string
  href: string
}

/**
 * An action of the header (package editing plan, H3). The header shows as
 * many inline as its width allows, the lowest `rank` first, and puts the
 * others into its ⋮ menu.
 */
export interface HeaderAction {
  id: string
  title: string
  icon: string
  rank: number
  onClick?: () => void
  /** A menu of links (the export formats): inline a button with a menu, in ⋮ a section. */
  items?: HeaderActionItem[]
  /** Only in the ⋮ menu, e.g. a second way to an action of the page. */
  menuOnly?: boolean
  /** In the ⋮ menu of the narrow layout only, where the header hides what offers it otherwise (the QR code). */
  narrowOnly?: boolean
  /** Only in the ⋮ menu, after a divider, in the error color (UX-003). */
  danger?: boolean
}

/** The header's layouts by the width of the content area (H2). */
export type HeaderLayout = 'wide' | 'medium' | 'narrow'

/**
 * Widths of the content area, in px, from which the header is medium or
 * wide, and from which the collapsed header's row keeps the actions' labels.
 */
export const headerBreakpoints = { medium: 600, wide: 1000, slimLabels: 1400 } as const

/** How many actions stay inline in each layout. */
export const inlineActions: Record<HeaderLayout, number> = { wide: 3, medium: 2, narrow: 0 }

export function headerLayout (contentWidth: number): HeaderLayout {
  if (contentWidth >= headerBreakpoints.wide) {
    return 'wide'
  }
  return contentWidth >= headerBreakpoints.medium ? 'medium' : 'narrow'
}

/**
 * Splits the actions into those shown inline and those in the menu: as
 * many of the lowest ranks inline as the layout allows, in their given
 * order; `menuOnly`, `narrowOnly` and `danger` actions always in the menu.
 */
export function splitActions (actions: readonly HeaderAction[], layout: HeaderLayout): { inline: HeaderAction[], menu: HeaderAction[] } {
  const available = actions.filter(action => !action.narrowOnly || layout === 'narrow')
  const candidates = available.filter(action => !action.menuOnly && !action.danger && !action.narrowOnly)
  const shown = new Set(candidates.toSorted((a, b) => a.rank - b.rank).slice(0, inlineActions[layout]).map(action => action.id))
  return {
    inline: available.filter(action => shown.has(action.id)),
    menu: available.filter(action => !shown.has(action.id)),
  }
}

/**
 * The tabs of a page's tab bar that fit into `room` px (ADR 0060), as the
 * rail folds its items: the last ones go into the "More" menu first, the
 * open tab always stays. The More tab takes `more.width` where it shows:
 * always, or once a tab is folded.
 */
export function fitTabs (
  tabs: readonly string[],
  widths: ReadonlyMap<string, number>,
  room: number,
  open: string,
  more: { width: number, always: boolean },
): Set<string> {
  for (let count = tabs.length; count > 0; count--) {
    const shown = tabs.slice(0, count)
    if (tabs.includes(open) && !shown.includes(open)) {
      shown[count - 1] = open
    }
    const width = shown.reduce((sum, tab) => sum + (widths.get(tab) ?? 0), 0)
    if (width + (more.always || count < tabs.length ? more.width : 0) <= room) {
      return new Set(shown)
    }
  }
  return new Set(tabs.includes(open) ? [open] : [])
}

/** What the header (ResourceHeader) and its tabs (PageViewTabs) tell each other. */
export interface HeaderTabs {
  /** The tabs show only their icons, as the row has no room for their labels. */
  icons: ComputedRef<boolean>
  /** The width, in px, the tabs need for all of them, and for the first, the open one and More. */
  widths: Ref<{ all: number, essential: number }>
  /** The tab bar's element, set by the bar: what is beside it in the row keeps its width. */
  bar: Ref<HTMLElement | undefined>
}
export const headerTabsKey: InjectionKey<HeaderTabs> = Symbol('header-tabs')

/** What the collapsed header's title keeps against folding tabs, in px. */
export const titleKeeps = 240

/**
 * How wide the collapsed header's title may be, in px: it keeps `title` px
 * (or what it has) against folding tabs, and gives way down to nothing for
 * the first tab, the open one and More. `room` is what title and tabs share.
 */
export function titleRoom (room: number, widths: { all: number, essential: number }, title = titleKeeps): number {
  return Math.max(room - widths.all, Math.min(title, room - widths.essential), 0)
}
