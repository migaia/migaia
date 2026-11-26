/**
 * Updates the currently hovered node id (bidirectional between Outline and Canvas).
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'

export default defineEffect({
  run: 'hoverNode',
  writes: ['draft'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Sets the hovered node id in the draft store. */
export function hoverNode(ctx: IProjectEffectContext<'hover-node'>): void {
  const raw: unknown = ctx.detail
  const id = typeof raw === 'string' && raw.length > 0 ? raw : undefined
  ctx.stores.draft.update((d) => (d.hovered === id ? d : { ...d, hovered: id }))
}
