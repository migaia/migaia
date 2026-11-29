import { defineDerive } from '@migaia/part-host'
import type { IOrder } from '../stores/orders.ts'

/** Count and total of all orders (field-level subscription to `orders.items`). */
export default defineDerive({ reads: ['orders.items'], compute: 'orderStats' })

/** Pure summary of the order list. */
export const orderStats = (s: { orders: { items: IOrder[] } }) => ({
  count: s.orders.items.length,
  total: s.orders.items.reduce((sum, o) => sum + o.amount, 0)
})
