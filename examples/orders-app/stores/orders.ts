import { defineStore } from '@migaia/part-host'

/** Initial orders collection state. */
export const initialOrders = { items: [] as readonly unknown[], total: 0 }

export default defineStore({
  initial: 'initialOrders',
  fields: { items: 'array', total: 'number' }
})
