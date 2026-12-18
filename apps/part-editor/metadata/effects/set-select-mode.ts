/** Switches the canvas between selecting nodes and dragging the view (`ui.selectMode`). */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'setSelectMode',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Stores the mode picked in the top bar: `select` turns select mode on, `drag` turns it off. Any
 * other value leaves the mode as it is.
 */
export async function setSelectMode(ctx: IProjectEffectContext<'set-select-mode'>): Promise<void> {
  const raw = ctx.detail as { readonly value?: unknown } | undefined
  if (raw?.value !== 'select' && raw?.value !== 'drag') return
  /** Whether the canvas selects nodes. */
  const selectMode = raw.value === 'select'
  ctx.stores.ui.update((u) => ({ ...u, selectMode }))
}
