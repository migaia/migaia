/** Closes a dialog only when its field errors and its in-dialog refusal are empty. */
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

/** Closes a dialog only when its field errors and its in-dialog refusal are empty. */
export async function runCloseDialogIfOk(ctx: ICtx): Promise<void> {
  const d = ctx.detail?.dialog
  if (!d) return
  const u = ctx.stores.ui.get()
  if (
    String(u.dialogNameError ?? '').trim() === '' &&
    String(u.dialogSlugError ?? '').trim() === '' &&
    String(u.dialogWorkspaceError ?? '').trim() === '' &&
    String(u.dialogError ?? '').trim() === ''
  )
    ctx.stores.ui.setField(d, false)
}

export default defineEffect({ run: 'runCloseDialogIfOk', reads: ['ui'], writes: ['ui'] })
