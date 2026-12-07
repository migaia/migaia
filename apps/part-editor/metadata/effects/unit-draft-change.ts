/** Updates the Data tab unit creator draft and refills its source template. */
import { buildDefineTemplate, defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { draftTemplateId } from '../helpers/unit-kinds.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'unitDraftChange',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Stores `detail.kind` or `detail.id` in the draft, then replaces the draft source with the
 * template of the draft kind for the draft id (or `new-<kind>` while the id is blank). An edited
 * source is replaced, as it was when the creator kept its draft locally. The last creation failure
 * is dropped, since it was about the draft before this change.
 */
export async function unitDraftChange(
  ctx: IProjectEffectContext<'unit-draft-change'>
): Promise<void> {
  const raw = ctx.detail as { readonly kind?: unknown; readonly id?: unknown } | undefined
  ctx.stores.ui.update((u) => {
    /** Current UI state. */
    const state = u as IUiState
    /** Draft kind after this change. */
    const kind = typeof raw?.kind === 'string' ? raw.kind : state.unitDraftKind
    /** Draft id after this change. */
    const id = typeof raw?.id === 'string' ? raw.id : state.unitDraftId
    return {
      ...state,
      unitDraftKind: kind,
      unitDraftId: id,
      unitDraftSource: buildDefineTemplate(kind, draftTemplateId(kind, id)),
      unitDraftError: ''
    }
  })
}
