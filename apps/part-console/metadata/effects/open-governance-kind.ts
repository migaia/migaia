/** Navigates to the Governance page filtered to a specific asset kind. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'
import { scopePagePath } from '../helpers/scope-paths.ts'

type ICtx = {
  readonly detail?: { readonly value?: string; readonly role?: string; readonly path?: string }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Sets governance domain and kind filter and opens the materials page at `detail.path`, or without
 * one that of the open scope: the workspace's inside a workspace, else the organization's.
 */
export async function runOpenGovernanceKind(ctx: ICtx): Promise<void> {
  const kind = ctx.detail?.value
  if (!kind) return
  const s = ctx.stores.session.get()
  const tenant = String(s.activeTenant ?? '')
  ctx.stores.ui.setField('assetDomain', ctx.detail?.role ?? 'theme-preset')
  ctx.stores.ui.setField('assetKindFilter', kind)
  ctx.stores.ui.setField('assetSearch', '')
  ctx.stores.ui.setField('menuOpen', false)
  ctx.stores.ui.setField('tenantMenuOpen', false)
  const path = ctx.detail?.path
  if (path) navigateTo(path)
  else if (tenant !== '')
    navigateTo(scopePagePath(tenant, String(s.activeWorkspace ?? ''), 'governance'))
}

export default defineEffect({ run: 'runOpenGovernanceKind', reads: ['session'], writes: ['ui'] })
