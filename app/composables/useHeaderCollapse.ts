/**
 * Whether a page's header is slim, one line with its tabs (ADR 0060): once
 * the content below it scrolls down, and where the page asks for it (a
 * view that fills the height). Collapsing gives the content the header's
 * height, so it collapses only where the content stays scrollable without
 * it; it would expand again at once otherwise.
 */
export function useHeaderCollapse (forced: () => boolean) {
  const scrolled = ref(false)

  /** For the scroll event of the content below the header. */
  function onScroll (event: Event) {
    const content = event.target as HTMLElement
    if (content.scrollTop <= 0) {
      scrolled.value = false
    } else if (content.scrollTop > 24 && content.scrollHeight - content.clientHeight > collapseRoom) {
      scrolled.value = true
    }
  }

  const collapsed = computed(() => forced() || scrolled.value)

  return { collapsed, onScroll }
}

/** More than the height the header gives back when it collapses (144 px to 48 px). */
const collapseRoom = 120
