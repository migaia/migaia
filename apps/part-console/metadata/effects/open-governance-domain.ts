/** Navigates to the Governance page filtered to a specific asset domain. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Sets governance domain filter and navigates to `/t/:tenant/governance`. */
export async function runOpenGovernanceDomain(ctx: ICtx): Promise<void> {
  const domain = ctx.detail?.value
  if (!domain) return
  const s = ctx.stores.session.get()
  const tenant = String(s.activeTenant ?? '')
  writeField(
    ctx.stores.ui,
    'assetScope',
    s.activeProject ? 'project' : s.activeWorkspace ? 'workspace' : 'org'
  )
  writeField(ctx.stores.ui, 'assetDomain', domain)
  writeField(ctx.stores.ui, 'assetKindFilter', 'all')
  writeField(ctx.stores.ui, 'assetSearch', '')
  writeField(ctx.stores.ui, 'menuOpen', false)
  writeField(ctx.stores.ui, 'tenantMenuOpen', false)
  if (tenant !== '') navigateTo(`/t/${encodeURIComponent(tenant)}/governance`)
}

export default defineEffect({ run: 'runOpenGovernanceDomain', reads: ['session'], writes: ['ui'] })
