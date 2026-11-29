import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Increments the mounted page's `page-counter` store instance. */
export default defineEffect({
  run: 'incrementPageCounter',
  reads: ['page-counter'],
  writes: ['page-counter']
})

/** Advances `page-counter.count` by 1 and updates its formatted text. */
export function incrementPageCounter(ctx: IEffectContext): void {
  /** Current page counter state. */
  const current = ctx.stores['page-counter'].get() as {
    readonly count: number
    readonly text: string
  }
  /** Next counter value. */
  const next = current.count + 1
  ctx.stores['page-counter'].set({ count: next, text: String(next) })
}
