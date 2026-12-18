/** Opens the approval dialog to ask for a release, or to approve or refuse one. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  /** `mode` is `request`, `approve` or `reject`. */
  readonly detail?: { readonly mode?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Remembers what the dialog is for and opens it empty. */
export async function runApprovalOpen(ctx: ICtx): Promise<void> {
  ctx.stores.ui.setField('approvalMode', ctx.detail?.mode ?? 'request')
  ctx.stores.ui.setField('approvalNote', '')
  ctx.stores.ui.setField('approvalError', '')
  ctx.stores.ui.setField('approvalOpen', true)
}

export default defineEffect({ run: 'runApprovalOpen', writes: ['ui'] })
