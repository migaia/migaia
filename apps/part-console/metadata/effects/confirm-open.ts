/** Opens the shared confirm dialog for one destructive action. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { isConfirmKind } from '../helpers/confirm-kind.ts'

type ICtx = {
  /** `kind` is a `ConfirmKind`; `value`/`name`/`scope` say what it acts on and how to call it. */
  readonly detail?: {
    readonly kind?: string
    readonly value?: string
    readonly name?: string
    readonly scope?: string
  }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Remembers the action and its target, forgets an earlier error and opens; unknown kinds do
 * nothing.
 */
export async function runConfirmOpen(ctx: ICtx): Promise<void> {
  /** Requested action. */
  const kind = ctx.detail?.kind
  if (!isConfirmKind(kind)) return
  ctx.stores.ui.setField('confirmKind', kind)
  ctx.stores.ui.setField('confirmTarget', ctx.detail?.value ?? '')
  ctx.stores.ui.setField('confirmName', ctx.detail?.name || ctx.detail?.value || '')
  ctx.stores.ui.setField('confirmScope', ctx.detail?.scope ?? '')
  ctx.stores.ui.setField('confirmError', '')
  ctx.stores.ui.setField('confirmOpen', true)
}

export default defineEffect({ run: 'runConfirmOpen', writes: ['ui'] })
