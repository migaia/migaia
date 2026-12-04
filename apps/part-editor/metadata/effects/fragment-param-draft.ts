/** Keeps the text typed in a fragment parameter field as a draft of the selected node. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { fragmentDraftKey, type IFragmentParamField } from '../helpers/fragment-param-fields.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'fragmentParamDraft',
  reads: ['draft'],
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Stores `detail.value` as the draft of field `detail.field` of parameter `detail.name`. */
export async function fragmentParamDraft(
  ctx: IProjectEffectContext<'fragment-param-draft'>
): Promise<void> {
  const detail = ctx.detail as
    | { readonly name: string; readonly field: IFragmentParamField; readonly value: string }
    | undefined
  /** Selected fragment instance. */
  const nodeId = (ctx.stores.draft.get() as IDraftState).selected
  if (!detail || !nodeId) return
  ctx.stores.ui.update((u) => ({
    ...u,
    fragmentParamDrafts: {
      ...(u as IUiState).fragmentParamDrafts,
      [fragmentDraftKey(nodeId, detail.name, detail.field)]: detail.value
    }
  }))
}
