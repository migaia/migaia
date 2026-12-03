import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IFulfillmentState } from '../stores/fulfillment-state.ts'

/** Pre-activation route guard for `/orders/fulfillment`: allows when `adminAccess` is true. */
export function runAdminRouteGuard(ctx: IEffectContext): boolean | string {
  const state = ctx.stores['fulfillment-state'].get() as IFulfillmentState
  return state.adminAccess ? true : '/orders'
}

export default defineEffect({
  title: { zh: '履约页权限守卫', en: 'Fulfillment Route Guard' },
  description: {
    zh: '进入履约工作台前校验管理员权限，无权限时跳转回订单页。',
    en: 'Checks admin access before entering the fulfillment workspace and redirects unauthorized visits.'
  },
  run: 'runAdminRouteGuard',
  reads: ['fulfillment-state'],
  writes: [],
  resources: []
})
