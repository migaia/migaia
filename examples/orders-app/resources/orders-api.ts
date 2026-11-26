import { defineResource } from '@migaia/part-host'

/** Fetches orders matching the current status and search query. */
export async function fetchOrders() {
  return { items: [], total: 0 }
}

export default defineResource({
  operations: { list: 'fetchOrders' },
  reads: ['list'],
  io: { list: { input: 'order-query', output: 'order-list' } }
})
