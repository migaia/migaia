/** Navigates to the Governance page filtered to a specific asset domain. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'
import { scopePagePath } from '../helpers/scope-paths.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Sets governance domain filter and opens the materials page of the open scope: the workspace's
 * `/t/:tenant/w/:workspace/governance` inside a workspace, else the organization's.
 */
export async function runOpenGovernanceDomain(ctx: ICtx): Promise<void> {
  const domain = ctx.detail?.value
  if (!domain) return
  const s = ctx.stores.session.get()
  const tenant = String(s.activeTenant ?? '')
  ctx.stores.ui.setField('assetDomain', domain)
  ctx.stores.ui.setField('assetKindFilter', 'all')
  ctx.stores.ui.setField('assetSearch', '')
  ctx.stores.ui.setField('menuOpen', false)
  ctx.stores.ui.setField('tenantMenuOpen', false)
  if (tenant !== '')
    navigateTo(scopePagePath(tenant, String(s.activeWorkspace ?? ''), 'governance'))
}

export default defineEffect({ run: 'runOpenGovernanceDomain', reads: ['session'], writes: ['ui'] })
