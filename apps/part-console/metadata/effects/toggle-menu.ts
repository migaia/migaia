/** Toggles the user account menu. */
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

/** Toggles the user account menu. */
export async function runToggleMenu(ctx: ICtx): Promise<void> {
  ctx.stores.ui.setField( 'tenantMenuOpen', false)
  ctx.stores.ui.setField( 'menuOpen', !ctx.stores.ui.get().menuOpen)
}

export default defineEffect({ run: 'runToggleMenu', reads: ['ui'], writes: ['ui'] })
