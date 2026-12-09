/** Opens the Governance asset authoring modal in edit mode for an existing asset. */
import { buildDefineTemplate, defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type IGovItem = {
  readonly id: string
  readonly kind: string
  readonly name: string
  readonly version: string
  readonly source?: string
  readonly spec?: string
}
type ICtx = {
  readonly detail?: { readonly value?: string; readonly name?: string; readonly role?: string }
  readonly stores: { readonly ui: IMutableStore; readonly catalog: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Loads the selected asset into draft fields and opens the governance editor dialog. */
export async function runGovOpenEdit(ctx: ICtx): Promise<void> {
  const key = ctx.detail?.value
  if (!key) return
  const list = (
    Array.isArray(ctx.stores.catalog.get().governance) ? ctx.stores.catalog.get().governance : []
  ) as readonly IGovItem[]
  const found = list.find((item) => `${item.kind}:${item.id}` === key)
  const [rawKind, rawId] = key.split(':')
  ctx.stores.ui.setField('govEditMode', 'edit')
  ctx.stores.ui.setField('govDraftId', found?.id ?? rawId ?? '')
  ctx.stores.ui.setField('govDraftName', found?.name ?? ctx.detail?.name ?? rawId ?? '')
  ctx.stores.ui.setField('govDraftKind', found?.kind ?? rawKind ?? 'theme')
  ctx.stores.ui.setField('govDraftVersion', found?.version ?? ctx.detail?.role ?? '1.0.0')
  ctx.stores.ui.setField(
    'govDraftSpec',
    found?.source ?? found?.spec ?? buildDefineTemplate(rawKind ?? 'theme', rawId ?? 'custom')
  )
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('govListDraft', { field: '', text: '' })
  ctx.stores.ui.setField('govEditorOpen', true)
}

export default defineEffect({ run: 'runGovOpenEdit', reads: ['catalog'], writes: ['ui'] })
