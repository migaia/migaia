import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { ICtxDemoState } from '../stores/ctx-demo.ts'

/** Toggles `ctx-demo.locale` between `'en-US'` and `'zh-CN'` without touching `currency`. */
export function toggleLocale(ctx: IEffectContext): void {
  /** Current context demo state snapshot. */
  const cur = ctx.stores['ctx-demo'].get() as ICtxDemoState
  ctx.stores['ctx-demo'].set({
    ...cur,
    locale: cur.locale === 'en-US' ? 'zh-CN' : 'en-US'
  })
}

export default defineEffect({
  run: 'toggleLocale',
  reads: ['ctx-demo'],
  writes: ['ctx-demo'],
  resources: []
})
