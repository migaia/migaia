/** Opens the restore confirmation for one timeline entry. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly value?: string; readonly name?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Remembers which version the dialog is about and opens it; an entry without a ref does nothing. */
export async function runHistoryOpenRestore(ctx: ICtx): Promise<void> {
  /** Version reference of the entry. */
  const ref = ctx.detail?.value
  if (!ref) return
  ctx.stores.ui.setField('historyRestoreRef', ref)
  ctx.stores.ui.setField('historyRestoreName', ctx.detail?.name || ref)
  ctx.stores.ui.setField('historyDialogError', '')
  ctx.stores.ui.setField('historyRestoreOpen', true)
}

export default defineEffect({ run: 'runHistoryOpenRestore', writes: ['ui'] })
