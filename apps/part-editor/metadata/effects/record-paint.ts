/**
 * Records end-to-end HMR paint latency when the preview iframe's MutationObserver fires after a
 * write.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'recordPaint',
  writes: ['ui'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Computes elapsed paint ms from `ui.pendingWriteAt` and updates `ui.writeStatus.paintMs`. */
export function recordPaint(ctx: IProjectEffectContext<'record-paint'>): void {
  const ui = ctx.stores.ui.get() as IUiState
  if (ui.pendingWriteAt === undefined) return
  const paintMs = Math.round(performance.now() - ui.pendingWriteAt)
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: undefined,
    writeStatus: { ...(u as unknown as IUiState).writeStatus, paintMs }
  }))
}
