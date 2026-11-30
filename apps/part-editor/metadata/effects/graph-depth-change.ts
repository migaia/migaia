/** Updates local graph traversal depth (`1 | 2 | 3`) in `ui.graphDepth`. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'graphDepthChange',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Parses `detail.depth` and stores it when it is `1`, `2`, or `3`. */
export async function graphDepthChange(
  ctx: IProjectEffectContext<'graph-depth-change'>
): Promise<void> {
  const raw = ctx.detail as { readonly depth?: unknown } | undefined
  const parsed = Number(raw?.depth)
  if (parsed === 1 || parsed === 2 || parsed === 3) {
    ctx.stores.ui.update((u) => ({ ...u, graphDepth: parsed }))
  }
}
