/** Closes all open header popover menus. */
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

/** Closes all open header popover menus. */
export async function runCloseMenus(ctx: ICtx): Promise<void> {
  ctx.stores.ui.setField( 'menuOpen', false)
  ctx.stores.ui.setField( 'tenantMenuOpen', false)
}

export default defineEffect({ run: 'runCloseMenus', writes: ['ui'] })
