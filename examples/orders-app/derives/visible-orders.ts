import { defineDerive } from '@migaia/part-host'
import type { IOrder } from '../stores/orders.ts'

/**
 * Orders filtered by the selected status (field-level subscriptions to `orders.items` and
 * `filters.status`).
 */
export default defineDerive({
  title: { zh: '筛选后订单列表', en: 'Filtered Orders' },
  description: {
    zh: '按当前履约状态筛选条件过滤后的可见订单列表。',
    en: 'Projects orders matching the currently selected fulfillment status filter.'
  },
  reads: ['orders.items', 'filters.status'],
  compute: 'visibleOrders'
})

/** Pure: same inputs, same output. */
export const visibleOrders = (s: { orders: { items: IOrder[] }; filters: { status: string } }) =>
  s.filters.status === 'all'
    ? s.orders.items
    : s.orders.items.filter((o) => o.status === s.filters.status)
