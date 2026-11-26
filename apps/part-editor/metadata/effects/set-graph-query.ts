/**
 * Parses a `"kind:id"` graph target selection into `ui.queryKind` and `ui.queryId`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'setGraphQuery',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Updates the active graph query target. */
export function setGraphQuery(ctx: IProjectEffectContext<'set-graph-query'>): void {
  const detail: unknown = ctx.detail
  const raw = typeof detail === 'string' ? detail : ''
  const sep = raw.indexOf(':')
  if (sep <= 0) return
  const queryKind = raw.slice(0, sep)
  const queryId = raw.slice(sep + 1)
  ctx.stores.ui.update((u) => ({ ...u, queryKind, queryId }))
}
