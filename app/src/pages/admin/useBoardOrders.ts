import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Order } from '@/lib/api'
import { HISTORY_LIMIT } from '@/lib/api/types'

/** How often the board asks for orders created or changed since its last look. */
export const POLL_MS = 15_000
/** How often it re-reads everything on screen, in case something was missed or removed. */
export const FULL_RELOAD_MS = 5 * 60_000
/** With no successful read for this long the screen says its data may be old. */
export const STALE_MS = 75_000

const stamp = (o: Order) => Date.parse(o.updatedAt ?? o.createdAt) || 0

/** Puts fresh copies of orders into the list, never replacing a copy with an older one. */
function mergeOrders(list: Order[], incoming: Order[]): Order[] {
  const next = list.slice()
  for (const order of incoming) {
    const i = next.findIndex((o) => o.id === order.id)
    if (i < 0) next.unshift(order)
    else if (stamp(order) >= stamp(next[i])) next[i] = order
  }
  return next
}

export interface BoardSync {
  /** When the last successful read finished, or null before the first one. */
  lastOk: number | null
  /** Reads that failed since then. */
  failures: number
}

/**
 * The board's orders: every unfinished order of any day, plus all orders of the chosen day (or the
 * latest ones when no day is chosen). One subscription and one timer for the life of the screen, so
 * changing the day, or midnight, never re-announces an order or stops watching for new ones.
 * A failed read keeps the last good list and is reported in `sync`.
 */
export function useBoardOrders(date: string, onNew: (orders: Order[]) => void) {
  const [orders, setOrders] = useState<Order[]>([])
  /** The day whose orders are on screen; null until the first successful read. */
  const [loadedDate, setLoadedDate] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [sync, setSync] = useState<BoardSync>({ lastOk: null, failures: 0 })

  const dateRef = useRef(date)
  const onNewRef = useRef(onNew)
  const reloadRef = useRef<() => void>(() => undefined)
  const known = useRef<Set<string> | null>(null)
  const upsertRef = useRef<(order: Order) => void>(() => undefined)

  useEffect(() => {
    onNewRef.current = onNew
  }, [onNew])

  useEffect(() => {
    let alive = true
    let cursor = 0 // the newest change seen, in ms
    let turn = 0 // orders the reads and pushes, so a slow answer cannot undo a newer one
    let applied = 0
    let pollingSince = 0
    const touched = new Map<string, number>() // order id → the turn it last arrived in

    const ok = () => setSync({ lastOk: Date.now(), failures: 0 })
    const failed = () => setSync((s) => ({ ...s, failures: s.failures + 1 }))

    /** Announces the orders never seen before and remembers them. */
    const see = (incoming: Order[]) => {
      for (const o of incoming) cursor = Math.max(cursor, stamp(o))
      const seen = known.current
      if (!seen) return
      const fresh = incoming.filter((o) => !seen.has(o.id) && o.status === 'new')
      for (const o of incoming) seen.add(o.id)
      if (fresh.length) onNewRef.current(fresh)
    }
    const add = (incoming: Order[]) => {
      see(incoming)
      const now = ++turn
      for (const o of incoming) touched.set(o.id, now)
      setOrders((list) => mergeOrders(list, incoming))
    }

    const load = async () => {
      const day = dateRef.current
      const started = ++turn
      try {
        const [open, ofDay] = await Promise.all([api.listOrders({ open: true }), api.listOrders(day ? { date: day } : {})])
        if (!alive) return
        ok()
        // A newer read already landed, or the day changed while this one was on its way.
        if (started < applied || day !== dateRef.current) return
        applied = started
        const incoming = [...new Map([...ofDay, ...open].map((o) => [o.id, o])).values()]
        if (!known.current) {
          known.current = new Set(incoming.map((o) => o.id)) // the first read is not news
          for (const o of incoming) cursor = Math.max(cursor, stamp(o))
        } else see(incoming)
        setOrders((list) => {
          const have = new Map(list.map((o) => [o.id, o]))
          const fresh = incoming.map((o) => {
            const mine = have.get(o.id)
            return mine && stamp(mine) > stamp(o) ? mine : o
          })
          const ids = new Set(incoming.map((o) => o.id))
          // Orders that arrived after this read was asked for are not in its answer: keep them.
          const late = list.filter((o) => !ids.has(o.id) && (touched.get(o.id) ?? 0) > started)
          return [...late, ...fresh]
        })
        setTruncated(!day && ofDay.length >= HISTORY_LIMIT)
        setLoadedDate(day)
      } catch {
        if (alive) failed() // the last good list stays; the next tick tries again
      }
    }

    const poll = async () => {
      if (!cursor || !known.current) return load()
      if (pollingSince && Date.now() - pollingSince < 2 * POLL_MS) return // the last one is still out
      pollingSince = Date.now()
      try {
        // A little overlap: a change saved during the last look can carry a slightly older time.
        const list = await api.listOrders({ since: new Date(cursor - 15_000).toISOString() })
        if (!alive) return
        ok()
        if (list.length) add(list)
      } catch {
        if (alive) failed()
      } finally {
        pollingSince = 0
      }
    }

    const refreshOne = async (orderId: string) => {
      if (!known.current) return load()
      try {
        const order = await api.getOrder(orderId)
        if (!alive) return
        ok()
        if (order) add([order])
        else setOrders((list) => list.filter((o) => o.id !== orderId))
      } catch {
        void poll()
      }
    }

    const onBack = () => {
      if (!document.hidden) void poll()
    }

    reloadRef.current = () => void load()
    upsertRef.current = (order) => {
      known.current?.add(order.id)
      touched.set(order.id, ++turn)
      setOrders((list) => mergeOrders(list, [order]))
    }

    void load()
    const stop = api.subscribe((change) => void (change?.orderId ? refreshOne(change.orderId) : load()), { pollMs: FULL_RELOAD_MS })
    const timer = setInterval(() => void poll(), POLL_MS)
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('online', onBack)
    return () => {
      alive = false
      known.current = null
      stop()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('online', onBack)
    }
  }, [])

  // Another day chosen (or midnight): read it, without touching the subscription or the timer.
  useEffect(() => {
    if (dateRef.current === date) return
    dateRef.current = date
    reloadRef.current()
  }, [date])

  const reload = useCallback(() => reloadRef.current(), [])
  const upsert = useCallback((order: Order) => upsertRef.current(order), [])
  return { orders, loadedDate, truncated, sync, reload, upsert }
}
