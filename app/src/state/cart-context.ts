import { createContext, useContext, type Dispatch } from 'react'
import type { CartAction, CartLine } from '@/lib/cart'
import { findSize, getMenu } from '@/lib/catalog'

export interface CartState {
  branchId: string
  lines: CartLine[]
  dispatch: Dispatch<CartAction>
}

export const CartContext = createContext<CartState | null>(null)

export function useCart(): CartState {
  const cart = useContext(CartContext)
  if (!cart) throw new Error('useCart must be used inside CartProvider')
  return cart
}

const key = (branchId: string) => `km.cart.v1.${branchId}`

/**
 * Loads a saved cart and refreshes names and prices from today's menu. A line that no longer matches
 * a dish on sale is kept and marked for review: never dropped silently, never turned into another dish.
 */
export function loadCart(branchId: string): CartLine[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key(branchId)) ?? '[]') as CartLine[]
    if (!Array.isArray(saved)) return []
    return saved.map((line) => restoreLine(branchId, line))
  } catch {
    return []
  }
}

function restoreLine(branchId: string, line: CartLine): CartLine {
  let found = findSize(branchId, line.sizeId)
  // Lines saved before permanent ids: trust the id only if the dish and size still have these names,
  // otherwise look for exactly one dish with them.
  if (line.idv !== 2 && (!found || found.item.name !== line.name || found.size.label !== line.sizeLabel)) {
    const matches = getMenu(branchId)
      .flatMap((c) => c.items)
      .filter((item) => item.name === line.name)
      .flatMap((item) => item.sizes.filter((size) => size.label === line.sizeLabel).map((size) => ({ item, size })))
    found = matches.length === 1 ? matches[0] : undefined
  }
  if (!found || found.item.advanceNoticeHours) return { ...line, review: true }
  const { item, size } = found
  return { ...line, sizeId: size.id, itemId: item.id, name: item.name, sizeLabel: size.label, unitPrice: size.price, idv: 2, review: undefined }
}

export function saveCart(branchId: string, lines: CartLine[]): void {
  try {
    localStorage.setItem(key(branchId), JSON.stringify(lines))
  } catch {
    /* storage unavailable (private mode): the cart lives in memory only */
  }
}
