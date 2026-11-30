/**
 * Navigates between sub-tabs of the active project (`map`, `history`, `builds`, `data`, `assets`,
 * `materials`).
 */
import { defineEffect } from '@migaia/part-host'
import type { IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Navigates to the selected project sub-tab route. */
export async function runNavigateProjectTab(ctx: ICtx): Promise<void> {
  const tab = ctx.detail?.value
  if (!tab) return
  const s = ctx.stores.session.get()
  const tenant = String(s.activeTenant ?? '')
  const ws = String(s.activeWorkspace ?? '')
  const proj = String(s.activeProject ?? '')
  if (tenant === '' || ws === '' || proj === '') return
  const base = `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}`
  navigateTo(tab === 'map' ? base : `${base}/${encodeURIComponent(tab)}`)
}

export default defineEffect({ run: 'runNavigateProjectTab', reads: ['session'] })
