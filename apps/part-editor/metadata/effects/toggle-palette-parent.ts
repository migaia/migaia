/** Opens or closes the inner parts listed under a palette part. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { without } from '../helpers/palette-lists.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'togglePaletteParent',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Closes the inner parts of palette part `detail.id` when open; otherwise opens them. Does nothing
 * without a part id.
 */
export async function togglePaletteParent(
  ctx: IProjectEffectContext<'toggle-palette-parent'>
): Promise<void> {
  /** Parent part to open or close. */
  const id = (ctx.detail as { readonly id?: unknown } | undefined)?.id
  if (typeof id !== 'string' || id === '') return
  ctx.stores.ui.update((u) => {
    /** Parents open now. */
    const open = (u as IUiState).paletteOpenParents
    return { ...u, paletteOpenParents: open.includes(id) ? without(open, id) : [...open, id] }
  })
}
