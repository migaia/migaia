import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Stores the status filter the user picked. */
export default defineEffect({
  title: { zh: '切换状态筛选', en: 'Set Status Filter' },
  description: {
    zh: '将用户选择的订单履约状态写入筛选条件状态。',
    en: 'Writes the selected order fulfillment status into the page filters store.'
  },
  run: 'setStatusFilter',
  writes: ['filters']
})

/** Writes the selected status. */
export function setStatusFilter(ctx: IEffectContext) {
  ctx.stores.filters.set({ status: ctx.detail as string })
}
