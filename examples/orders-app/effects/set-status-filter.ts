import { defineEffect } from '@migaia/part-host'

/** Updates the active status filter and refreshes the orders list. */
export async function setStatusFilter(ctx: {
  readonly detail: { readonly status?: string }
  readonly stores: { readonly filters: { get(): { status: string; search: string }; set(v: unknown): void }; readonly orders: { set(v: unknown): void } }
  readonly resources: { readonly 'orders-api': { list(q: unknown): Promise<unknown> } }
}) {
  const nextStatus = typeof ctx.detail?.status === 'string' ? ctx.detail.status : 'all'
  const prev = ctx.stores.filters.get()
  ctx.stores.filters.set({ ...prev, status: nextStatus })
  const data = await ctx.resources['orders-api'].list({ status: nextStatus, search: prev.search })
  ctx.stores.orders.set(data)
  return data
}

export default defineEffect({
  run: 'setStatusFilter',
  input: 'order-query',
  result: 'order-list',
  reads: ['filters'],
  writes: ['filters', 'orders'],
  resources: ['orders-api']
})
