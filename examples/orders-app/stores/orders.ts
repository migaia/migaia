import { defineStore } from '@migaia/part-host'

/** Orders loaded from the order API. */
export default defineStore({
  initial: 'initial'
})

/** One order row. */
export type IOrder = {
  id: string
  customer: string
  amount: number
  status: 'new' | 'paid' | 'shipped'
}

/** Initial state: nothing loaded yet. */
export const initial: { items: IOrder[]; loading: boolean } = { items: [], loading: false }
