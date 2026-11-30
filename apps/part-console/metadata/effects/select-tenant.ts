/** Switches the active organization tenant and navigates to its home route. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo, saveLastTenant } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Closes menus, saves last tenant, and navigates to `/t/:tenant`. */
export async function runSelectTenant(ctx: ICtx): Promise<void> {
  const id = ctx.detail?.value
  if (!id) return
  ctx.stores.ui.setField( 'menuOpen', false)
  ctx.stores.ui.setField( 'tenantMenuOpen', false)
  ctx.stores.session.setField( 'activeTenant', id)
  saveLastTenant(id)
  navigateTo(`/t/${encodeURIComponent(id)}`)
}

export default defineEffect({ run: 'runSelectTenant', writes: ['session', 'ui'] })
