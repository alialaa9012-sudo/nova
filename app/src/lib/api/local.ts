// Demo backend: keeps orders in this browser only and applies the same rules as the
// database function place_order. Replaced by the Supabase backend in production.
import { cleanNote } from '../cart'
import { branches, findSize, getBranch, getMenu, getZones, type BranchId, type DeliveryZone } from '../catalog'
import { cairoDate } from '../format'
import { getOpenStatus } from '../hours'
import { canTransition, isOpenStatus, PREP_MINUTES, type OrderStatus } from '../orderStatus'
import { cleanOrderNumber } from '../orderNumber'
import { normalizeEgyptianMobile, toAsciiDigits } from '../phone'
import { computeTotals, round2 } from '../pricing'
import { cleanZoneName, DEFAULT_ZONE_TYPE, MAX_ZONE_FEE, MAX_ZONE_NAME, zoneKey, zoneLabel } from '../zones'
import { ApiError, HISTORY_LIMIT, VISIT_STEPS, type NewZoneInput, type Order, type OrdersApi, type PlaceOrderInput, type VisitFunnel, type VisitStep } from './types'

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const ORDERS_KEY = 'km.demo.orders.v1'
export const ZONES_KEY = 'km.demo.zones.v1'
export const VISITS_KEY = 'km.demo.visits.v1'
// Test switches for the demo only (the live backend never reads them):
/** '1' makes every call fail, like a dropped connection. */
export const OFFLINE_KEY = 'km.demo.offline.v1'
/** What the restaurant changed since the menu files were built: see DemoCatalog. */
export const CATALOG_KEY = 'km.demo.catalog.v1'
export interface DemoCatalog {
  paused?: string[]
  prices?: Record<string, number>
  unavailable?: string[]
  zoneFees?: Record<string, number>
}
type StoredVisit = { visitId: string; step: VisitStep; branchId?: BranchId; date: string }

/** A zone added from the admin screen, as kept in the store. */
interface StoredZone {
  id: string
  branchId: BranchId
  type: string
  name: string
  fee: number
  createdAt: string
}
const CHANGE_EVENT = 'km:orders-changed'

export function memoryStore(): KeyValueStore {
  const data = new Map<string, string>()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

export function browserStore(): KeyValueStore {
  try {
    const probe = '__km_probe__'
    window.localStorage.setItem(probe, probe)
    window.localStorage.removeItem(probe)
    return window.localStorage
  } catch {
    return memoryStore()
  }
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`

const clean = (value: string | undefined, max: number) => {
  const v = (value ?? '').trim().slice(0, max)
  return v === '' ? undefined : v
}

export function createLocalApi(options: { store: KeyValueStore; now?: () => Date; events?: EventTarget }): OrdersApi {
  const { store } = options
  const now = options.now ?? (() => new Date())
  const events = options.events ?? new EventTarget()

  const read = (): Order[] => {
    try {
      return JSON.parse(store.getItem(ORDERS_KEY) ?? '[]') as Order[]
    } catch {
      return []
    }
  }
  const write = (orders: Order[]) => {
    store.setItem(ORDERS_KEY, JSON.stringify(orders))
    events.dispatchEvent(new Event(CHANGE_EVENT))
  }
  const readZones = (): StoredZone[] => {
    try {
      return JSON.parse(store.getItem(ZONES_KEY) ?? '[]') as StoredZone[]
    } catch {
      return []
    }
  }
  const writeZones = (zones: StoredZone[]) => {
    store.setItem(ZONES_KEY, JSON.stringify(zones))
    events.dispatchEvent(new Event(CHANGE_EVENT))
  }
  const readVisits = (): StoredVisit[] => {
    try {
      return JSON.parse(store.getItem(VISITS_KEY) ?? '[]') as StoredVisit[]
    } catch {
      return []
    }
  }
  const writeVisits = (visits: StoredVisit[]) => store.setItem(VISITS_KEY, JSON.stringify(visits))
  const changes = (): DemoCatalog => {
    try {
      return (JSON.parse(store.getItem(CATALOG_KEY) ?? 'null') as DemoCatalog | null) ?? {}
    } catch {
      return {}
    }
  }
  /** A size as it is sold now: the menu file plus the demo changes, or null when not on sale. */
  const sold = (branchId: string, sizeId: string) => {
    const found = findSize(branchId, sizeId)
    const c = changes()
    if (!found || c.unavailable?.includes(sizeId)) return null
    return { ...found, price: c.prices?.[sizeId] ?? found.size.price }
  }
  const toZone = (z: StoredZone): DeliveryZone => ({
    id: z.id,
    type: z.type,
    name: z.name,
    label: zoneLabel(z.type, z.name),
    fee: z.fee,
    needsReview: false,
    custom: true,
  })
  /** The branch's own list followed by the zones added from the admin screen. */
  const zonesOf = (branchId: string): DeliveryZone[] => {
    const fees = changes().zoneFees ?? {}
    return [
      ...getZones(branchId),
      ...readZones()
        .filter((z) => z.branchId === branchId)
        .map(toZone),
    ].map((z) => (z.id in fees ? { ...z, fee: fees[z.id] } : z))
  }
  const update = (orderId: string, change: (o: Order) => Order): Order => {
    const orders = read()
    const i = orders.findIndex((o) => o.id === orderId)
    if (i < 0) throw new ApiError('ORDER_NOT_FOUND')
    orders[i] = { ...change(orders[i]), updatedAt: now().toISOString() }
    write(orders)
    return orders[i]
  }

  // Same rule as advance_due_orders() in the database: when the preparation time is up the order
  // moves on by itself. The demo has no clock job, so every read applies it first.
  const advanceDue = () => {
    const at = now()
    let changed = false
    const orders = read().map((o) => {
      if (o.status !== 'preparing' || !o.readyBy || Date.parse(o.readyBy) > at.getTime()) return o
      changed = true
      const when = at.toISOString()
      return {
        ...o,
        status: 'out_for_delivery' as const,
        updatedAt: when,
        history: [...o.history, { from: o.status, to: 'out_for_delivery' as const, at: when, note: 'تلقائياً بعد انتهاء وقت التجهيز' }],
      }
    })
    if (changed) write(orders)
  }

  const api: OrdersApi = {
    mode: 'local',

    async placeOrder(input: PlaceOrderInput) {
      const at = now()
      // A repeated checkout returns its order first, even if the branch has closed since (as in SQL).
      if (input.clientRef) {
        const placed = read().find((o) => o.clientRef === input.clientRef)
        if (placed) {
          if (placed.phone !== normalizeEgyptianMobile(input.phone)) throw new ApiError('INVALID_CLIENT_REF')
          return placed
        }
      }
      const branch = getBranch(input.branchId)
      if (!branch) throw new ApiError('BRANCH_NOT_FOUND')
      if (changes().paused?.includes(branch.id)) throw new ApiError('BRANCH_PAUSED')
      if (!getOpenStatus(branch.hours, at, branch.timezone).isOpen) throw new ApiError('BRANCH_CLOSED')
      if (input.orderType !== 'delivery' && input.orderType !== 'pickup') throw new ApiError('INVALID_ORDER_TYPE')
      const name = input.customerName.trim()
      if (name.length < 2 || name.length > 80) throw new ApiError('INVALID_NAME')
      const phone = normalizeEgyptianMobile(input.phone)
      if (!phone) throw new ApiError('INVALID_PHONE')

      const orders = read()
      const recent = orders.filter((o) => o.phone === phone && at.getTime() - Date.parse(o.createdAt) < 10 * 60_000)
      if (recent.length >= 3) throw new ApiError('TOO_MANY_ORDERS')

      let deliveryFee = 0
      let zoneLabel: string | undefined
      if (input.orderType === 'delivery') {
        const zone = input.zoneId ? zonesOf(branch.id).find((z) => z.id === input.zoneId) : undefined
        if (!zone) throw new ApiError('INVALID_ZONE')
        if (!clean(input.street, 200) || !clean(input.building, 50)) throw new ApiError('ADDRESS_REQUIRED')
        deliveryFee = zone.fee
        zoneLabel = zone.label
      }

      if (input.lines.length === 0) throw new ApiError('EMPTY_CART')
      if (input.lines.length > 40) throw new ApiError('TOO_MANY_LINES')
      const lines = input.lines.map((line) => {
        if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > 50) throw new ApiError('INVALID_QTY')
        const found = sold(branch.id, line.sizeId)
        if (!found) throw new ApiError('ITEM_UNAVAILABLE')
        if (found.item.advanceNoticeHours) throw new ApiError('ADVANCE_BOOKING_REQUIRED')
        if (line.price !== undefined && line.price !== found.price) throw new ApiError('PRICE_CHANGED')
        return {
          name: found.item.name,
          sizeLabel: found.size.label,
          unitPrice: found.price,
          qty: line.qty,
          lineTotal: round2(found.price * line.qty),
          note: cleanNote(line.note),
        }
      })

      const totals = computeTotals(lines, input.orderType, deliveryFee, branch.charges)
      if (input.expectedTotal !== undefined && input.expectedTotal !== totals.total) throw new ApiError('PRICE_CHANGED')

      const date = cairoDate(at)
      const seq = 1 + orders.filter((o) => o.date === date).length // one sequence for all branches
      const createdAt = at.toISOString()
      const order: Order = {
        id: newId(),
        number: String(seq).padStart(2, '0'),
        date,
        branchId: branch.id,
        orderType: input.orderType,
        status: 'new',
        customerName: name,
        phone,
        zoneLabel,
        street: input.orderType === 'delivery' ? clean(input.street, 200) : undefined,
        building: input.orderType === 'delivery' ? clean(input.building, 50) : undefined,
        apartment: input.orderType === 'delivery' ? clean(input.apartment, 50) : undefined,
        landmark: input.orderType === 'delivery' ? clean(input.landmark, 200) : undefined,
        notes: clean(input.notes, 500),
        lines,
        totals,
        clientRef: input.clientRef,
        createdAt,
        updatedAt: createdAt,
        history: [{ from: null, to: 'new', at: createdAt }],
      }
      write([...orders, order])
      return order
    },

    async trackOrder(number, phone) {
      advanceDue()
      // Same rules as track_order() in the database.
      const wanted = number ? cleanOrderNumber(toAsciiDigits(number)) : null
      const normalized = phone ? normalizeEgyptianMobile(phone) : null
      if ((phone && !normalized) || (!normalized && !wanted)) return null
      const cutoff = now().getTime() - 3 * 24 * 60 * 60_000
      const today = cairoDate(now())
      const matches = read()
        .filter(
          (o) =>
            Date.parse(o.createdAt) > cutoff &&
            (!normalized || o.phone === normalized) &&
            (!wanted || o.number === wanted) &&
            (normalized || o.date === today),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return matches[0] ?? null
    },

    async listOrders(options) {
      advanceDue()
      const found = read()
        .filter((o) => !options?.date || o.date === options.date)
        .filter((o) => !options?.since || (o.updatedAt ?? o.createdAt) > options.since)
        .filter((o) => !options?.open || isOpenStatus(o.status))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return options?.date || options?.since || options?.open ? found : found.slice(0, HISTORY_LIMIT)
    },

    async getOrder(orderId) {
      advanceDue()
      return read().find((o) => o.id === orderId) ?? null
    },

    async setStatus(orderId: string, status: OrderStatus, note?: string) {
      const reason = note?.trim() || undefined
      return update(orderId, (o) => {
        if (!canTransition(o.status, status)) throw new ApiError('INVALID_TRANSITION')
        if (status === 'cancelled' && !reason) throw new ApiError('CANCEL_REASON_REQUIRED')
        const at = now()
        const [from, by] = PREP_MINUTES[o.orderType]
        return {
          ...o,
          status,
          cancelReason: status === 'cancelled' ? reason : o.cancelReason,
          readyFrom: status === 'preparing' ? new Date(at.getTime() + from * 60_000).toISOString() : o.readyFrom,
          readyBy: status === 'preparing' ? new Date(at.getTime() + by * 60_000).toISOString() : o.readyBy,
          history: [...o.history, { from: o.status, to: status, at: now().toISOString(), note: reason }],
        }
      })
    },

    // Same rules as log_visit() and visit_funnel() in the database.
    async logVisit(visitId, step, branchId) {
      const date = cairoDate(now())
      const all = readVisits()
      const mine = all.filter((v) => v.date === date && v.visitId === visitId)
      if (mine.length >= 20 || mine.some((v) => v.step === step && v.branchId === branchId)) return
      writeVisits([...all, { visitId, step, branchId, date }])
    },

    async visitFunnel({ date, branchId }) {
      const day = readVisits().filter((v) => v.date === date)
      const inBranch = new Set(day.filter((v) => !branchId || v.branchId === branchId).map((v) => v.visitId))
      const top = new Map<string, number>()
      for (const v of day) if (inBranch.has(v.visitId)) top.set(v.visitId, Math.max(top.get(v.visitId) ?? 0, VISIT_STEPS.indexOf(v.step)))
      const funnel: VisitFunnel = { visitors: top.size, home: 0, menu: 0, cart: 0, checkout: 0, ordered: 0 }
      for (const t of top.values()) funnel[VISIT_STEPS[t]] += 1
      return funnel
    },

    async advanceDueOrders() {
      advanceDue()
    },

    async setPosInvoice(orderId, value) {
      return update(orderId, (o) => ({ ...o, posInvoiceNo: clean(value, 40) }))
    },

    async branchState(branchId) {
      const prices: Record<string, number | null> = {}
      for (const category of getMenu(branchId)) {
        for (const item of category.items) {
          for (const size of item.sizes) prices[size.id] = sold(branchId, size.id)?.price ?? null
        }
      }
      return { acceptingOrders: !changes().paused?.includes(branchId), prices }
    },

    async pausedBranches() {
      return branches.filter((b) => changes().paused?.includes(b.id)).map((b) => b.id)
    },

    async listZones(branchId) {
      return zonesOf(branchId)
    },

    async addZone(branchId, input: NewZoneInput) {
      const branch = getBranch(branchId)
      if (!branch) throw new ApiError('BRANCH_NOT_FOUND')
      const existing = zonesOf(branch.id)
      const type = input.type ?? DEFAULT_ZONE_TYPE
      if (type !== DEFAULT_ZONE_TYPE && !existing.some((z) => z.type === type)) throw new ApiError('INVALID_ZONE_TYPE')
      const name = cleanZoneName(input.name)
      const label = zoneLabel(type, name)
      if (name === '' || label.length < 2 || name.length > MAX_ZONE_NAME) throw new ApiError('INVALID_ZONE_NAME')
      if (!Number.isInteger(input.fee) || input.fee < 0 || input.fee > MAX_ZONE_FEE) throw new ApiError('INVALID_ZONE_FEE')
      const key = zoneKey(label)
      if (existing.some((z) => zoneKey(z.label) === key)) throw new ApiError('ZONE_EXISTS')

      const stored: StoredZone = {
        id: `${branch.id}-n-${newId()}`,
        branchId: branch.id,
        type,
        name,
        fee: input.fee,
        createdAt: now().toISOString(),
      }
      writeZones([...readZones(), stored])
      return toZone(stored)
    },

    async removeZone(zoneId) {
      const zones = readZones()
      if (!zones.some((z) => z.id === zoneId)) {
        const original = branches.some((b) => getZones(b.id).some((z) => z.id === zoneId))
        throw new ApiError(original ? 'ZONE_NOT_REMOVABLE' : 'ZONE_NOT_FOUND')
      }
      writeZones(zones.filter((z) => z.id !== zoneId))
    },

    subscribe(onChange) {
      const onStorage = (e: StorageEvent) => {
        if (e.key === ORDERS_KEY || e.key === ZONES_KEY) onChange()
      }
      const onEvent = () => onChange()
      events.addEventListener(CHANGE_EVENT, onEvent)
      if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
      return () => {
        events.removeEventListener(CHANGE_EVENT, onEvent)
        if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
      }
    },
  }

  // The outage switch applies to every call that would cross the network on the live backend.
  for (const name of Object.keys(api) as (keyof OrdersApi)[]) {
    const method = api[name] as unknown
    if (typeof method !== 'function' || name === 'subscribe') continue
    ;(api as unknown as Record<string, unknown>)[name] = async (...args: unknown[]) => {
      if (store.getItem(OFFLINE_KEY) === '1') throw new ApiError('NETWORK')
      return (method as (...a: unknown[]) => unknown)(...args)
    }
  }
  return api
}
