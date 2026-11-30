/** Closes a dialog only when session and dialog error fields are empty. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: {
    readonly value?: string
    readonly name?: string
    readonly role?: string
    readonly dialog?: string
    readonly depth?: number
  }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Closes a dialog only when session and dialog error fields are empty. */
export async function runCloseDialogIfOk(ctx: ICtx): Promise<void> {
  const d = ctx.detail?.dialog
  if (!d) return
  const s = ctx.stores.session.get()
  const u = ctx.stores.ui.get()
  if (
    String(s.errorMessage ?? '').trim() === '' &&
    String(u.dialogNameError ?? '').trim() === '' &&
    String(u.dialogSlugError ?? '').trim() === ''
  )
    writeField(ctx.stores.ui, d, false)
}

export default defineEffect({ run: 'runCloseDialogIfOk', reads: ['session', 'ui'], writes: ['ui'] })
