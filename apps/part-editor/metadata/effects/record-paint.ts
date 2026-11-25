/**
 * Records end-to-end HMR paint latency when the preview iframe's MutationObserver fires after a write.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'recordPaint',
  writes: ['ui']
})

/** Computes elapsed paint ms from `ui.pendingWriteAt` and updates `ui.writeStatus.paintMs`. */
export function recordPaint(ctx: IEffectContext): void {
  const ui = ctx.stores.ui.get() as IUiState
  if (ui.pendingWriteAt === undefined) return
  const paintMs = Math.round(performance.now() - ui.pendingWriteAt)
  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    pendingWriteAt: undefined,
    writeStatus: { ...u.writeStatus, paintMs }
  }))
}
