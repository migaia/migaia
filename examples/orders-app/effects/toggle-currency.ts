import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Switches the display currency. */
export default defineEffect({
  title: { zh: '切换结算币种', en: 'Toggle Currency' },
  description: {
    zh: '在人民币（¥）与美元（$）显示币种之间切换。',
    en: 'Switches the shop display currency between ¥ and $.'
  },
  run: 'toggleCurrency',
  reads: ['settings'],
  writes: ['settings']
})

/** ¥ <-> $ while preserving unrelated settings fields. */
export function toggleCurrency(ctx: IEffectContext) {
  /** Current shop settings snapshot. */
  const current = ctx.stores.settings.get() as { readonly currency: string; readonly note: string }
  ctx.stores.settings.set({ ...current, currency: current.currency === '¥' ? '$' : '¥' })
}
