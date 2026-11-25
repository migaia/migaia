/**
 * Updates the currently hovered node id (bidirectional between Outline and Canvas).
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IDraftState } from '../stores/draft.ts'

export default defineEffect({
  run: 'hoverNode',
  writes: ['draft']
})

/** Sets the hovered node id in the draft store. */
export function hoverNode(ctx: IEffectContext): void {
  const id = typeof ctx.detail === 'string' && ctx.detail.length > 0 ? ctx.detail : undefined
  ctx.stores.draft.update((d: IDraftState) => (d.hovered === id ? d : { ...d, hovered: id }))
}
