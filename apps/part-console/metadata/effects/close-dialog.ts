/** Closes a named modal dialog and clears validation errors. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: {
    readonly value?: string
    readonly name?: string
    readonly role?: string
    readonly dialog?: string
    readonly depth?: number
  }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Closes a named modal dialog and clears validation errors; ignored while the dialog sends. */
export async function runCloseDialog(ctx: ICtx): Promise<void> {
  const d = ctx.detail?.dialog
  if (!d || ctx.stores.ui.get().dialogBusy === true) return
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('dialogWorkspaceError', '')
  ctx.stores.ui.setField('dialogError', '')
  ctx.stores.ui.setField(d, false)
}

export default defineEffect({ run: 'runCloseDialog', writes: ['ui'] })
