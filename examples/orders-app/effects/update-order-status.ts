import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Moves an order to its next status. */
export default defineEffect({
  title: { zh: '推进订单状态', en: 'Advance Order Status' },
  description: {
    zh: '按履约流转顺序更新订单状态并同步刷新本地订单行。',
    en: 'Advances an order to its next fulfillment status on the server and updates the local row.'
  },
  run: 'updateOrderStatus',
  reads: ['orders'],
  writes: ['orders'],
  resources: ['order-list']
})

/** Next status of each status. */
const NEXT = { new: 'paid', paid: 'shipped', shipped: 'shipped' } as const

/** Returns `items` with the order `id` replaced by `saved`, in one pass. */
function replaceOrder<T extends { readonly id: string }>(
  items: readonly T[],
  id: string,
  saved: T
): T[] {
  /** Next order list. */
  const next: T[] = []
  for (const o of items) next.push(o.id === id ? saved : o)
  return next
}

/** Patches the order on the server, then replaces the row in the store. */
export async function updateOrderStatus(ctx: IEffectContext) {
  const id = typeof ctx.detail === 'string' ? ctx.detail : (ctx.detail as { id: string }).id
  const row = ctx.stores.orders.get().items.find((o: { id: string }) => o.id === id)
  if (row === undefined) return
  const saved = await ctx.resources['order-list'].setStatus({
    id,
    status: NEXT[row.status as keyof typeof NEXT]
  })
  ctx.stores.orders.update((s) => ({ ...s, items: replaceOrder(s.items, id, saved) }))
}
