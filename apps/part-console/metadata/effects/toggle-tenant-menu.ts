/** Toggles the tenant switcher menu. */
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
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Toggles the tenant switcher menu. */
export async function runToggleTenantMenu(ctx: ICtx): Promise<void> {
  writeField(ctx.stores.ui, 'menuOpen', false)
  writeField(ctx.stores.ui, 'tenantMenuOpen', !ctx.stores.ui.get().tenantMenuOpen)
}

export default defineEffect({ run: 'runToggleTenantMenu', reads: ['ui'], writes: ['ui'] })
