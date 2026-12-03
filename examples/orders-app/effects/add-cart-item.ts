import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { ICartItem, ICartState } from '../stores/cart.ts'

/** Default demo item added to the external `source` cart store. */
const DEMO_CART_ITEM: Readonly<Omit<ICartItem, 'qty'>> = {
  sku: 'SKU-101',
  title: 'Thermal Label Pack',
  price: 25
}

/** Adds one item to the external `source` cart store through a declared write edge. */
export default defineEffect({
  title: { zh: '加入购物车', en: 'Add Cart Item' },
  description: {
    zh: '向购物车外部状态追加商品并更新数量与小计。',
    en: 'Appends an item to the external cart store and recalculates item count and total.'
  },
  run: 'addCartItem',
  reads: ['cart'],
  writes: ['cart']
})

/** Purely produces the next cart state after adding one unit of `item`. */
function appendCartItem(state: ICartState, item: Readonly<Omit<ICartItem, 'qty'>>): ICartState {
  /** Whether the SKU already exists in the current cart. */
  let found = false
  /** Updated cart line items preserving existing order. */
  const nextItems: ICartItem[] = []
  for (const existing of state.items) {
    if (existing.sku === item.sku) {
      found = true
      nextItems.push({ ...existing, qty: existing.qty + 1 })
    } else {
      nextItems.push(existing)
    }
  }
  if (!found) nextItems.push({ ...item, qty: 1 })
  /** Total item unit count after addition. */
  const itemCount = state.itemCount + 1
  /** Total cart price after addition. */
  const total = state.total + item.price
  return {
    items: nextItems,
    itemCount,
    total,
    summary: `${itemCount} ${itemCount === 1 ? 'item' : 'items'} ($${total})`
  }
}

/** Reads and updates the external `cart` store with a demo item or custom detail payload. */
export function addCartItem(ctx: IEffectContext): void {
  /** Current cart state read from the external `source` store handle. */
  const current = ctx.stores.cart.get() as ICartState
  /** Optional custom item descriptor passed via event detail. */
  const detail = ctx.detail as Partial<Omit<ICartItem, 'qty'>> | undefined
  /** Item to append to the cart. */
  const target: Readonly<Omit<ICartItem, 'qty'>> =
    detail &&
    typeof detail.sku === 'string' &&
    typeof detail.title === 'string' &&
    typeof detail.price === 'number'
      ? { sku: detail.sku, title: detail.title, price: detail.price }
      : DEMO_CART_ITEM
  ctx.stores.cart.set(appendCartItem(current, target))
}
