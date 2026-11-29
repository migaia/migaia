import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Loads the order list when the page mounts. */
export default defineEffect({ run: 'loadOrders', writes: ['orders'], resources: ['order-list'] })

/** Fetches orders and stores them. */
export async function loadOrders(ctx: IEffectContext) {
  ctx.stores.orders.update((s) => ({ ...s, loading: true }))
  const items = await ctx.resources['order-list'].list()
  ctx.stores.orders.set({ items, loading: false })
}
