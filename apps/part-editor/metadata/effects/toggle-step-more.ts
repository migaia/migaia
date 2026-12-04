/**
 * Opens or closes the control-flow area of one event chain step, keeping the areas of the other
 * steps as they are.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { toggledStepMore } from '../helpers/step-path.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'toggleStepMore',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point: toggles the area of the step row keyed `detail.key`. */
export function toggleStepMore(ctx: IProjectEffectContext<'toggle-step-more'>): void {
  /** Row key of the step. */
  const key = (ctx.detail as { readonly key?: string } | undefined)?.key
  if (key === undefined || key === '') return
  ctx.stores.ui.update((u) => ({
    ...u,
    stepMore: toggledStepMore((u as unknown as IUiState).stepMore, key)
  }))
}
