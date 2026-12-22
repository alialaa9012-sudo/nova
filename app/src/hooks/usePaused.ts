import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { BranchId } from '@/lib/catalog'

export const PAUSED_MESSAGE = 'الفرع أوقف استقبال الطلبات أونلاين مؤقتاً. اتصل بالفرع أو جرّب بعد قليل.'
const EVERY_MS = 60_000

/**
 * The branches that have paused online orders, re-read every minute. The first read waits for the
 * page to be idle so it never delays what the customer came to see. Unknown counts as not paused:
 * the database still refuses the order.
 */
export function usePaused(): BranchId[] {
  const [paused, setPaused] = useState<BranchId[]>([])
  useEffect(() => {
    let alive = true
    const load = () =>
      void api
        .pausedBranches()
        .then((list) => {
          if (alive) setPaused(list)
        })
        .catch(() => undefined)
    const idle = 'requestIdleCallback' in window ? window.requestIdleCallback(load, { timeout: 3000 }) : undefined
    const later = idle === undefined ? setTimeout(load, 1000) : undefined
    const timer = setInterval(load, EVERY_MS)
    return () => {
      alive = false
      if (idle !== undefined) window.cancelIdleCallback(idle)
      clearTimeout(later)
      clearInterval(timer)
    }
  }, [])
  return paused
}
