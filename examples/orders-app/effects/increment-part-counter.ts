import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Increments the calling node's own `part-counter` store instance. */
export default defineEffect({
  run: 'incrementPartCounter',
  reads: ['part-counter'],
  writes: ['part-counter']
})

/** Advances `part-counter.count` by 1 and updates its button label. */
export function incrementPartCounter(ctx: IEffectContext): void {
  /** Current part-scoped counter state. */
  const current = ctx.stores['part-counter'].get() as {
    readonly count: number
    readonly label: string
  }
  /** Next counter value. */
  const next = current.count + 1
  ctx.stores['part-counter'].set({ count: next, label: `Part clicks: ${next}` })
}
