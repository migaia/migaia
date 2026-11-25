/**
 * Reloads the preview iframe by incrementing `ui.frameKey`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'reloadFrame',
  writes: ['ui']
})

/** Bumps `ui.frameKey` to force iframe reload. */
export function reloadFrame(ctx: IEffectContext): void {
  ctx.stores.ui.update((u: IUiState) => ({ ...u, frameKey: u.frameKey + 1 }))
}
