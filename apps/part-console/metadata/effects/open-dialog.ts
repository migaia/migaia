/** Opens a named modal dialog and clears prior validation errors. */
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

/** Opens a named modal dialog and clears prior validation errors. */
export async function runOpenDialog(ctx: ICtx): Promise<void> {
  const d = ctx.detail?.dialog
  if (!d) return
  ctx.stores.ui.setField( 'menuOpen', false)
  ctx.stores.ui.setField( 'tenantMenuOpen', false)
  ctx.stores.ui.setField( 'dialogNameError', '')
  ctx.stores.ui.setField( 'dialogSlugError', '')
  ctx.stores.ui.setField( 'advancedSlugOpen', false)
  ctx.stores.ui.setField( 'slugTouched', false)
  ctx.stores.ui.setField( d, true)
}

export default defineEffect({ run: 'runOpenDialog', writes: ['ui'] })
