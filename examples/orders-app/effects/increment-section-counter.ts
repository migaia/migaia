import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Increments the enclosing section's `section-counter` store instance. */
export default defineEffect({
  run: 'incrementSectionCounter',
  reads: ['section-counter'],
  writes: ['section-counter']
})

/** Advances `section-counter.count` by 1 and updates its formatted text. */
export function incrementSectionCounter(ctx: IEffectContext): void {
  /** Current section counter state. */
  const current = ctx.stores['section-counter'].get() as {
    readonly count: number
    readonly text: string
  }
  /** Next counter value. */
  const next = current.count + 1
  ctx.stores['section-counter'].set({ count: next, text: String(next) })
}
