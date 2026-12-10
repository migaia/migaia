import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Loads the order list when the page mounts. */
export default defineEffect({
  title: { zh: '加载订单列表', en: 'Load Orders' },
  description: {
    zh: '请求订单服务拉取最新订单记录并刷新订单状态。',
    en: 'Fetches the latest orders from the order API and updates the orders store.'
  },
  run: 'loadOrders',
  writes: ['orders'],
  resources: ['order-list']
})

/** Fetches orders and stores them. */
export async function loadOrders(ctx: IEffectContext) {
  ctx.stores.orders.update((s) => ({ ...s, loading: true }))
  const items = await ctx.resources['order-list'].list()
  ctx.stores.orders.set({ items, loading: false, loaded: true })
}
