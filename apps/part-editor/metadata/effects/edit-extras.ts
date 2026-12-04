/**
 * Keeps a value typed into a layer extras field as the draft of the selected node; typing on
 * another node starts a new draft.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IExtrasValue } from '../helpers/extras-fields.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IExtrasDraft, IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'editExtras',
  reads: ['draft'],
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Draft `draft` of node `nodeId` with `field` set to `value`. */
function nextDraft(
  draft: IExtrasDraft,
  nodeId: string,
  field: string,
  value: IExtrasValue
): IExtrasDraft {
  /** Fields kept: the draft's own while it belongs to the node. */
  const kept = draft.nodeId === nodeId ? draft.fields : {}
  return { nodeId, fields: { ...kept, [field]: value } }
}

/** Effect entry point: stores `detail.value` as field `detail.field` of the selected node. */
export async function editExtras(ctx: IProjectEffectContext<'edit-extras'>): Promise<void> {
  const detail = ctx.detail as
    | { readonly field?: string; readonly value?: IExtrasValue | null }
    | undefined
  /** Selected node. */
  const nodeId = (ctx.stores.draft.get() as IDraftState).selected
  if (!detail?.field || !nodeId) return
  /** Value typed; a cleared input sends no value. */
  const value = typeof detail.value === 'boolean' ? detail.value : String(detail.value ?? '')
  ctx.stores.ui.update((u) => ({
    ...u,
    extrasDraft: nextDraft((u as unknown as IUiState).extrasDraft, nodeId, detail.field!, value)
  }))
}
