import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Switches the display currency. */
export default defineEffect({ run: 'toggleCurrency', reads: ['settings'], writes: ['settings'] })

/** ¥ <-> $ while preserving unrelated settings fields. */
export function toggleCurrency(ctx: IEffectContext) {
  /** Current shop settings snapshot. */
  const current = ctx.stores.settings.get() as { readonly currency: string; readonly note: string }
  ctx.stores.settings.set({ ...current, currency: current.currency === '¥' ? '$' : '¥' })
}
