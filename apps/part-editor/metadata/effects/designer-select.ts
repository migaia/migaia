/**
 * Selects a region picked on the layout designer board. The selection is the draft selection, so
 * the node inspector next to the designer edits the picked region.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'designerSelect',
  writes: ['draft'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point: selects region `detail.id`. */
export function designerSelect(ctx: IProjectEffectContext<'designer-select'>): void {
  /** Region picked on the board. */
  const id = (ctx.detail as { readonly id?: string } | undefined)?.id
  if (id !== undefined && id !== '') ctx.stores.draft.update((d) => ({ ...d, selected: id }))
}
