// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { InjectionKey, Ref } from 'vue'

// A page and its cards and drawers share one timer.
const clockKey: InjectionKey<Ref<number>> = Symbol('relative time')

function useClock () {
  const parent = inject(clockKey, null)
  if (parent) {
    return parent
  }
  const now = ref(Date.now())
  provide(clockKey, now)
  let timer: ReturnType<typeof setInterval>
  onMounted(() => {
    timer = setInterval(() => {
      now.value = Date.now()
    }, 60_000)
  })
  onUnmounted(() => clearInterval(timer))
  return now
}

/** "just now", "5 min ago", "3 h ago", "2 d ago" for an ISO timestamp. */
export function useTimeAgo () {
  const { t } = useI18n()
  const now = useClock()
  return (iso: string) => {
    const minutes = Math.round((now.value - new Date(iso).getTime()) / 60_000)
    if (minutes < 1) {
      return t('time.now')
    }
    if (minutes < 60) {
      return t('time.minutes', { count: minutes })
    }
    if (minutes < 1440) {
      return t('time.hours', { count: Math.round(minutes / 60) })
    }
    return t('time.days', { count: Math.round(minutes / 1440) })
  }
}
