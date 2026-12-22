import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { createSupabaseApi } from './supabase'
import { HISTORY_LIMIT } from './types'

type Row = { id: string; created_at: string; status: string; order_date: string }

/** A stand-in for the query builder: keyed on (created_at, id) newest first, capped like the server. */
function fakeClient(rows: Row[], serverCap = 1000) {
  const sorted = rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
  let requests = 0
  const client = {
    from: () => {
      let list = sorted
      let limit = Infinity
      const q = {
        select: () => q,
        eq: (column: keyof Row, value: string) => ((list = list.filter((r) => r[column] === value)), q),
        gt: () => q,
        in: (column: keyof Row, values: string[]) => ((list = list.filter((r) => values.includes(r[column]))), q),
        or: (filter: string) => {
          const [, at, id] = /created_at\.lt\."([^"]+)",and\(created_at\.eq\."[^"]+",id\.lt\.([^)]+)\)/.exec(filter)!
          list = list.filter((r) => r.created_at < at || (r.created_at === at && r.id < id))
          return q
        },
        order: () => q,
        limit: (n: number) => ((limit = n), q),
        then: (resolve: (v: { data: Row[]; error: null }) => void) => {
          requests++
          resolve({ data: list.slice(0, Math.min(limit, serverCap)), error: null })
        },
      }
      return q
    },
  }
  return { api: createSupabaseApi(client as unknown as SupabaseClient), requests: () => requests }
}

// 2300 orders, many sharing the same instant so the id has to break the tie.
const rows: Row[] = Array.from({ length: 2300 }, (_, i) => ({
  id: String(i).padStart(5, '0'),
  created_at: `2027-01-04T10:${String(Math.floor(i / 100)).padStart(2, '0')}:00+00:00`,
  status: i % 10 === 0 ? 'new' : 'delivered',
  order_date: '2027-01-04',
}))

describe('staff order lists against the server cap', () => {
  it('returns every order of a day, once each', async () => {
    const { api, requests } = fakeClient(rows)
    const list = await api.listOrders({ date: '2027-01-04' })
    expect(list).toHaveLength(2300)
    expect(new Set(list.map((o) => o.id)).size).toBe(2300)
    expect(requests()).toBe(5)
  })

  it('never hides an unfinished order, however old', async () => {
    const { api } = fakeClient(rows)
    const open = await api.listOrders({ open: true })
    expect(open).toHaveLength(230)
    expect(open.some((o) => o.id === '00000')).toBe(true)
  })

  it('stops the all-history view at the latest thousand', async () => {
    const { api, requests } = fakeClient(rows)
    expect(await api.listOrders()).toHaveLength(HISTORY_LIMIT)
    expect(requests()).toBe(2)
  })
})
