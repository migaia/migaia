/** Keeps a value typed into the add-page form; a new page id moves the route that follows it. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { AddPageField, editedDraft } from '../helpers/add-page-draft.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'editAddPage',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Effect entry point: stores `detail.value` as form field `detail.field`. */
export function editAddPage(ctx: IProjectEffectContext<'edit-add-page'>): void {
  const detail = ctx.detail as { readonly field?: string; readonly value?: unknown } | undefined
  /** Field typed into, when it is one of the form's. */
  const field = detail?.field
  if (field === undefined || !Object.hasOwn(AddPageField, field)) return
  ctx.stores.ui.update((u) => ({
    ...u,
    addPage: editedDraft(
      (u as unknown as IUiState).addPage,
      field as AddPageField,
      String(detail?.value ?? '')
    )
  }))
}
