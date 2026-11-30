/** Navigates to the Governance page filtered to a specific asset kind. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string; readonly role?: string }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Sets governance domain & kind filter and navigates to `/t/:tenant/governance`. */
export async function runOpenGovernanceKind(ctx: ICtx): Promise<void> {
  const kind = ctx.detail?.value
  if (!kind) return
  const s = ctx.stores.session.get()
  const tenant = String(s.activeTenant ?? '')
  writeField(
    ctx.stores.ui,
    'assetScope',
    s.activeProject ? 'project' : s.activeWorkspace ? 'workspace' : 'org'
  )
  writeField(ctx.stores.ui, 'assetDomain', ctx.detail?.role ?? 'theme-preset')
  writeField(ctx.stores.ui, 'assetKindFilter', kind)
  writeField(ctx.stores.ui, 'assetSearch', '')
  writeField(ctx.stores.ui, 'menuOpen', false)
  writeField(ctx.stores.ui, 'tenantMenuOpen', false)
  if (tenant !== '') navigateTo(`/t/${encodeURIComponent(tenant)}/governance`)
}

export default defineEffect({ run: 'runOpenGovernanceKind', reads: ['session'], writes: ['ui'] })
