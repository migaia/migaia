/**
 * Parses a `"kind:id"` graph target selection into `ui.queryKind` and `ui.queryId`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'setGraphQuery',
  writes: ['ui']
})

/** Updates the active graph query target. */
export function setGraphQuery(ctx: IEffectContext): void {
  const raw = typeof ctx.detail === 'string' ? ctx.detail : ''
  const sep = raw.indexOf(':')
  if (sep <= 0) return
  const queryKind = raw.slice(0, sep)
  const queryId = raw.slice(sep + 1)
  ctx.stores.ui.update((u: IUiState) => ({ ...u, queryKind, queryId }))
}
