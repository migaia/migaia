/** Stars a palette part, or unstars it when it is already starred. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { PALETTE_FAVOURITES_LIMIT, withFront, without } from '../helpers/palette-lists.ts'
import type { IPaletteState } from '../stores/palette.ts'

export default defineEffect({
  run: 'togglePaletteFavourite',
  writes: ['palette'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Unstars part `detail.id` when starred; otherwise stars it first in the list and drops the oldest
 * star past the bound. Does nothing without a part id.
 */
export async function togglePaletteFavourite(
  ctx: IProjectEffectContext<'toggle-palette-favourite'>
): Promise<void> {
  /** Part to star or unstar. */
  const id = (ctx.detail as { readonly id?: unknown } | undefined)?.id
  if (typeof id !== 'string' || id === '') return
  ctx.stores.palette.update((p) => {
    /** Current stars. */
    const favourites = (p as IPaletteState).favourites
    return {
      ...p,
      favourites: favourites.includes(id)
        ? without(favourites, id)
        : withFront(favourites, id, PALETTE_FAVOURITES_LIMIT)
    }
  })
}
