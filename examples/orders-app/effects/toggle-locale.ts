import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Toggles shop display locale between `'en-US'` and `'zh-CN'` without touching `currency`. */
export function toggleLocale(ctx: IEffectContext): void {
  /** Current shop settings snapshot. */
  const cur = ctx.stores.settings.get() as {
    readonly currency: string
    readonly locale: string
    readonly note: string
  }
  ctx.stores.settings.set({
    ...cur,
    locale: cur.locale === 'en-US' ? 'zh-CN' : 'en-US'
  })
}

export default defineEffect({
  title: { zh: '切换界面语言', en: 'Toggle Locale' },
  description: {
    zh: '在中文（zh-CN）与英文（en-US）显示语言之间切换。',
    en: 'Switches the shop display locale between zh-CN and en-US.'
  },
  run: 'toggleLocale',
  reads: ['settings'],
  writes: ['settings'],
  resources: []
})
