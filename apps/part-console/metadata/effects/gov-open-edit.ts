/** Opens the Governance asset authoring modal in edit mode for an existing asset. */
import { buildDefineTemplate, defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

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
  writeField(ctx.stores.ui, 'govEditMode', 'edit')
  writeField(ctx.stores.ui, 'govDraftId', found?.id ?? rawId ?? '')
  writeField(ctx.stores.ui, 'govDraftName', found?.name ?? ctx.detail?.name ?? rawId ?? '')
  writeField(ctx.stores.ui, 'govDraftKind', found?.kind ?? rawKind ?? 'theme')
  writeField(ctx.stores.ui, 'govDraftVersion', found?.version ?? ctx.detail?.role ?? '1.0.0')
  writeField(
    ctx.stores.ui,
    'govDraftSpec',
    found?.source ?? found?.spec ?? buildDefineTemplate(rawKind ?? 'theme', rawId ?? 'custom')
  )
  writeField(ctx.stores.ui, 'dialogNameError', '')
  writeField(ctx.stores.ui, 'dialogSlugError', '')
  writeField(ctx.stores.ui, 'govEditorOpen', true)
}

export default defineEffect({ run: 'runGovOpenEdit', reads: ['catalog'], writes: ['ui'] })
