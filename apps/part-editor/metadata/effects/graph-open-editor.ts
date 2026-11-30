/** Opens the inspected graph node in the editor Inspect tab. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'graphOpenEditor',
  writes: ['draft', 'ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Selects the target node (when `node:*`) and switches the right dock to the `inspect` tab. */
export async function graphOpenEditor(
  ctx: IProjectEffectContext<'graph-open-editor'>
): Promise<void> {
  const raw = ctx.detail as { readonly id?: unknown } | undefined
  const targetKey = typeof raw?.id === 'string' ? raw.id : ''
  const idx = targetKey.indexOf(':')
  if (idx > 0 && targetKey.slice(0, idx) === 'node') {
    const rest = targetKey.slice(idx + 1)
    const slash = rest.indexOf('/')
    const nodeId = slash >= 0 ? rest.slice(slash + 1) : rest
    ctx.stores.draft.update((d) => ({ ...d, selected: nodeId }))
  }
  ctx.stores.ui.update((u) => ({
    ...u,
    tab: 'inspect',
    tabTransitionTick: ((u.tabTransitionTick as number | undefined) ?? 0) + 1
  }))
}
