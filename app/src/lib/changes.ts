// What the restaurant changed since the customer's page was loaded, compared with the cart on screen.
import type { BranchState } from './api/types'
import { orderable, type CartLine } from './cart'

export interface CartChange {
  sizeId: string
  name: string
  sizeLabel: string
  from: number
  /** null: no longer on sale. */
  to: number | null
}

export function cartChanges(lines: CartLine[], state: BranchState | null): CartChange[] {
  if (!state) return []
  // Nothing at all on sale means the answer is not to be trusted; the database still checks the order.
  if (Object.values(state.prices).every((p) => p === null)) return []
  const seen = new Set<string>()
  return orderable(lines).flatMap((l) => {
    const to = state.prices[l.sizeId]
    if (to === undefined || to === l.unitPrice || seen.has(l.sizeId)) return []
    seen.add(l.sizeId)
    return [{ sizeId: l.sizeId, name: l.name, sizeLabel: l.sizeLabel, from: l.unitPrice, to }]
  })
}
