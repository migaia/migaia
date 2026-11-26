/**
 * Reloads the preview iframe by incrementing `ui.frameKey`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'reloadFrame',
  writes: ['ui'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Bumps `ui.frameKey` to force iframe reload. */
export function reloadFrame(ctx: IProjectEffectContext<'reload-frame'>): void {
  ctx.stores.ui.update((u) => ({ ...u, frameKey: (u as unknown as IUiState).frameKey + 1 }))
}
