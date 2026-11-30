/** Navigates to the active or last-used tenant home, or `/login`. */
import { defineEffect } from '@migaia/part-host'
import type { IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo, readLastTenant } from '../helpers/nav.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Navigates to tenant home. */
export async function runNavigateHome(ctx: ICtx): Promise<void> {
  const resolved = String(ctx.stores.session.get().activeTenant ?? '') || readLastTenant()
  navigateTo(resolved ? `/t/${encodeURIComponent(resolved)}` : '/login')
}

export default defineEffect({ run: 'runNavigateHome', reads: ['session'] })
