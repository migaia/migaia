import { defineResource } from '@migaia/part-host'
import type { IOrder } from '../stores/orders.ts'

/** The order API (mocked in memory for the POC). */
export default defineResource({
  title: { zh: '订单服务接口', en: 'Orders API' },
  description: {
    zh: '拉取商店订单列表并更新单笔订单履约状态。',
    en: 'Fetches the store order list and patches individual order fulfillment statuses.'
  },
  operations: { list: 'fetchOrders', setStatus: 'patchOrderStatus' },
  reads: ['list'],
  invalidates: { setStatus: ['list'] }
})

/** Fake server data. */
const db: IOrder[] = [
  { id: 'A-1001', customer: 'Lin', amount: 120, status: 'new' },
  { id: 'A-1002', customer: 'Ken', amount: 89, status: 'paid' },
  { id: 'A-1003', customer: 'Mia', amount: 240, status: 'shipped' },
  { id: 'A-1004', customer: 'Joe', amount: 56, status: 'new' }
]

/** Simulated network delay. */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** GET /orders */
export async function fetchOrders(): Promise<IOrder[]> {
  await wait(300)
  return db.map((o) => ({ ...o }))
}

/** PATCH /orders/:id */
export async function patchOrderStatus(args: {
  id: string
  status: IOrder['status']
}): Promise<IOrder> {
  await wait(150)
  const row = db.find((o) => o.id === args.id)
  if (row === undefined) {
    throw Object.assign(new Error(`order ${args.id} not found`), {
      source: 'acme.orders',
      code: 'ORDER_NOT_FOUND'
    })
  }
  row.status = args.status
  return { ...row }
}
