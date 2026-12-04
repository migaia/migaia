/** Remembers a part dragged from the palette as the most recent one. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { PALETTE_RECENT_LIMIT, withFront } from '../helpers/palette-lists.ts'
import type { IPaletteState } from '../stores/palette.ts'

export default defineEffect({
  run: 'recordPaletteDrag',
  writes: ['palette'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Moves part `detail.id` to the front of the recent list and drops the oldest past the bound. Does
 * nothing without a part id.
 */
export async function recordPaletteDrag(
  ctx: IProjectEffectContext<'record-palette-drag'>
): Promise<void> {
  /** Dragged part. */
  const id = (ctx.detail as { readonly id?: unknown } | undefined)?.id
  if (typeof id !== 'string' || id === '') return
  ctx.stores.palette.update((p) => ({
    ...p,
    recent: withFront((p as IPaletteState).recent, id, PALETTE_RECENT_LIMIT)
  }))
}
