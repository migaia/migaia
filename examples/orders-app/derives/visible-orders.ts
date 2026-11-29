import { defineDerive } from '@migaia/part-host'
import type { IOrder } from '../stores/orders.ts'

/**
 * Orders filtered by the selected status (field-level subscriptions to `orders.items` and
 * `filters.status`).
 */
export default defineDerive({ reads: ['orders.items', 'filters.status'], compute: 'visibleOrders' })

/** Pure: same inputs, same output. */
export const visibleOrders = (s: { orders: { items: IOrder[] }; filters: { status: string } }) =>
  s.filters.status === 'all'
    ? s.orders.items
    : s.orders.items.filter((o) => o.status === s.filters.status)
