/** Closes open overlays and navigates via SPA router to `detail.path`. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly path?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Navigates to `detail.path`. */
export async function runNavigate(ctx: ICtx): Promise<void> {
  const path = ctx.detail?.path
  if (!path) return
  ctx.stores.ui.setField( 'menuOpen', false)
  ctx.stores.ui.setField( 'tenantMenuOpen', false)
  ctx.stores.ui.setField( 'paletteOpen', false)
  navigateTo(path)
}

export default defineEffect({ run: 'runNavigate', writes: ['ui'] })
