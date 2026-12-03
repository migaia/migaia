import { defineDerive } from '@migaia/part-host'
import type { IOrder } from '../stores/orders.ts'

/** Count and total of all orders (field-level subscription to `orders.items`). */
export default defineDerive({
  title: { zh: '订单统计汇总', en: 'Order Summary Stats' },
  description: {
    zh: '根据订单列表实时计算总笔数与订单总金额。',
    en: 'Computes live order count and combined order amount from the orders list.'
  },
  reads: ['orders.items'],
  compute: 'orderStats'
})

/** Pure summary of the order list. */
export const orderStats = (s: { orders: { items: IOrder[] } }) => ({
  count: s.orders.items.length,
  total: s.orders.items.reduce((sum, o) => sum + o.amount, 0)
})
