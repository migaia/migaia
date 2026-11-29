import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Stores the status filter the user picked. */
export default defineEffect({ run: 'setStatusFilter', writes: ['filters'] })

/** Writes the selected status. */
export function setStatusFilter(ctx: IEffectContext) {
  ctx.stores.filters.set({ status: ctx.detail as string })
}
