import { defineStore } from '@migaia/part-host'

/** UI filters of the order list. */
export default defineStore({
  title: { zh: '筛选条件', en: 'Order Filters' },
  description: {
    zh: '保存订单列表当前选中的履约状态筛选条件。',
    en: 'Page-scoped store holding the active order fulfillment status filter.'
  },
  initial: 'initial',
  scope: 'page'
})

/** `all` shows every status. */
export const initial = { status: 'all' as string }
