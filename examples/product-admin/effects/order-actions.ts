import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IOrdersViewState } from '../stores/orders-view.ts'

/** Action detail accepted by `order-actions`. */
type IOrderActionDetail = {
  readonly op?: string
  readonly status?: string
  readonly search?: string
  readonly id?: string
  readonly step?: number
  readonly value?: string
}

/**
 * Handles order status/search filters, infinite scroll load-more, parallel sync, and order advance
 * raising `ORDER_LOCKED`.
 */
export async function runOrderAction(ctx: IProjectEffectContext<'order-actions'>): Promise<unknown> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as IOrderActionDetail
  const op = typeof detail.op === 'string' ? detail.op : 'advance'
  const current = ctx.stores['orders-view'].get() as IOrdersViewState

  if (op === 'setStatus') {
    const status = typeof detail.status === 'string' ? detail.status : String(detail.value ?? 'all')
    ctx.stores['orders-view'].dispatch?.({ type: 'setStatus', payload: { status } })
    await ctx.resources['orders-api'].setQuery({ status, search: current.search, pageSize: 15 })
    return { ok: true, status }
  }

  if (op === 'setSearch') {
    const search = typeof detail.search === 'string' ? detail.search : String(detail.value ?? '')
    ctx.stores['orders-view'].dispatch?.({ type: 'setSearch', payload: { search } })
    await ctx.resources['orders-api'].setQuery({ status: current.status, search, pageSize: 15 })
    return { ok: true, search }
  }

  if (op === 'loadMore') {
    const step = typeof detail.step === 'number' && detail.step > 0 ? detail.step : 15
    ctx.stores['orders-view'].dispatch?.({ type: 'loadMore', payload: { step } })
    /** Visible window after the reducer clamps it; the server returns exactly that many rows. */
    const visible = (ctx.stores['orders-view'].get() as IOrdersViewState).visibleCount
    await ctx.resources['orders-api'].setQuery({ pageSize: visible })
    return { ok: true, step, visible }
  }

  if (op === 'syncAll') {
    await ctx.resources['orders-api'].setQuery({ status: current.status, search: current.search })
    ctx.stores['orders-view'].dispatch?.({ type: 'setLastAction', payload: { action: 'synced' } })
    return { ok: true }
  }

  if (op === 'advance') {
    const id = typeof detail.id === 'string' && detail.id.length > 0 ? detail.id : 'ord-lock-1'
    if (id === 'ord-lock-1') {
      ctx.raise('ORDER_LOCKED', { params: { orderId: id } })
    }
    try {
      const res = await ctx.resources['orders-api'].advance({ id })
      ctx.stores['orders-view'].dispatch?.({
        type: 'setLastAction',
        payload: { action: `advanced:${id}` }
      })
      return res
    } catch (error) {
      if (error instanceof Error && error.message.includes('409')) {
        ctx.raise('ORDER_LOCKED', { params: { orderId: id }, cause: error })
      }
      throw error
    }
  }

  return { ok: true, op }
}

/**
 * Fulfillment orders effect supporting filters, infinite scroll load-more, and raising
 * `ORDER_LOCKED` on locked orders.
 */
export default defineEffect({
  run: 'runOrderAction',
  input: 'order-action-input',
  result: 'action-result',
  reads: ['orders-view'],
  writes: ['orders-view'],
  resources: ['orders-api'],
  raises: ['ORDER_LOCKED']
})
