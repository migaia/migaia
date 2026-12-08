/** Opens the delete confirmation for one asset row. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly value?: string; readonly name?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Remembers which asset the dialog is about and opens it; a row without a hash does nothing. */
export async function runAssetOpenDelete(ctx: ICtx): Promise<void> {
  /** Content hash of the row. */
  const id = ctx.detail?.value
  if (!id) return
  ctx.stores.ui.setField('assetDeleteId', id)
  ctx.stores.ui.setField('assetDeleteName', ctx.detail?.name ?? id)
  ctx.stores.ui.setField('assetDeleteUsages', 0)
  ctx.stores.ui.setField('assetDialogError', '')
  ctx.stores.ui.setField('assetDeleteOpen', true)
}

export default defineEffect({ run: 'runAssetOpenDelete', writes: ['ui'] })
