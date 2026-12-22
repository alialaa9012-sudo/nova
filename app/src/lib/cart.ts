export interface CartLine {
  sizeId: string
  itemId: string
  name: string
  sizeLabel: string
  unitPrice: number
  qty: number
  /** The customer's note on this item (e.g. «من غير شطة»). Same item and size with a different note is a separate line. */
  note?: string
  /** Set on lines saved since sizes got permanent ids; older lines are matched by name too. */
  idv?: 2
  /** The menu changed and this line no longer matches a dish on sale: the customer must remove it. */
  review?: boolean
}

export const MAX_QTY = 50
export const MAX_NOTE = 120

export type CartAction =
  | { type: 'add'; line: Omit<CartLine, 'qty'>; qty: number }
  | { type: 'setQty'; key: string; qty: number }
  | { type: 'remove'; key: string }
  | { type: 'clear' }
  /** The customer accepted what changed: new prices by size id, null for sizes to take out. */
  | { type: 'accept'; prices: Record<string, number | null> }

const clamp = (n: number) => Math.max(0, Math.min(MAX_QTY, Math.floor(n)))

/** Trimmed, single-spaced, at most MAX_NOTE characters; empty becomes undefined. */
export function cleanNote(note: string | undefined): string | undefined {
  const text = (note ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE).trim()
  return text || undefined
}

/** Identity of a cart line: the size plus the note. A line to review never merges with a live one. */
export const lineKey = (l: { sizeId: string; note?: string; review?: boolean; name?: string; sizeLabel?: string }) =>
  `${l.review ? `old:${l.name}:${l.sizeLabel}:` : ''}${l.sizeId}|${l.note ?? ''}`

export function cartReducer(state: CartLine[], action: CartAction): CartLine[] {
  switch (action.type) {
    case 'add': {
      const qty = clamp(action.qty)
      if (qty === 0) return state
      const line = { ...action.line, note: cleanNote(action.line.note) }
      const key = lineKey(line)
      if (state.some((l) => lineKey(l) === key)) {
        return state.map((l) => (lineKey(l) === key ? { ...l, qty: clamp(l.qty + qty) } : l))
      }
      return [...state, { ...line, qty }]
    }
    case 'setQty': {
      const qty = clamp(action.qty)
      if (qty === 0) return state.filter((l) => lineKey(l) !== action.key)
      return state.map((l) => (lineKey(l) === action.key ? { ...l, qty } : l))
    }
    case 'remove':
      return state.filter((l) => lineKey(l) !== action.key)
    case 'clear':
      return []
    case 'accept':
      return state.flatMap((l) => {
        const price = action.prices[l.sizeId]
        if (l.review || price === undefined) return [l]
        return price === null ? [] : [{ ...l, unitPrice: price }]
      })
  }
}

/** The lines that can be ordered. Lines waiting for review are shown, but never counted or sent. */
export const orderable = (lines: CartLine[]) => lines.filter((l) => !l.review)
export const cartCount = (lines: CartLine[]) => orderable(lines).reduce((n, l) => n + l.qty, 0)
export const cartSubtotal = (lines: CartLine[]) => orderable(lines).reduce((n, l) => n + l.unitPrice * l.qty, 0)
