/** Opens or closes the inner parts listed under a palette part. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'togglePaletteParent',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Records the user's choice for palette part `detail.id`: closed when its inner parts are shown
 * (`detail.open` true), open otherwise. The choice then holds wherever the selection moves. Does
 * nothing without a part id.
 */
export async function togglePaletteParent(
  ctx: IProjectEffectContext<'toggle-palette-parent'>
): Promise<void> {
  /** Effect input: the part and whether its inner parts are shown now. */
  const detail = ctx.detail as { readonly id?: unknown; readonly open?: unknown } | undefined
  /** Parent part to open or close. */
  const id = detail?.id
  if (typeof id !== 'string' || id === '') return
  /** True when the inner parts are shown now. */
  const open = detail?.open === true
  ctx.stores.ui.update((u) => {
    /** Choices so far. */
    const choices = (u as IUiState).paletteParentChoices
    return { ...u, paletteParentChoices: { ...choices, [id]: !open } }
  })
}
