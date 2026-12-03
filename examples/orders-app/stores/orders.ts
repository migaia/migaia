import { defineStore } from '@migaia/part-host'

/** Orders loaded from the order API. */
export default defineStore({
  title: { zh: '订单列表', en: 'Orders' },
  description: {
    zh: '保存从订单接口加载的订单记录与加载状态。',
    en: 'Holds store orders loaded from the order API and loading state.'
  },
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
