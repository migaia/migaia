/** Loads writable workspaces for the target organization chosen in the Copy Project dialog. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly tenant?: string }
  readonly stores: {
    readonly catalog: IMutableStore
    readonly forms: IMutableStore
    readonly ui: IMutableStore
  }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Fetches workspaces for `tenant` via `POST /api/t/:tenant/cmd/org.listWorkspaces`. */
async function fetchTenantWorkspaces(tenant: string): Promise<readonly Record<string, unknown>[]> {
  try {
    const res = await fetch(`/api/t/${encodeURIComponent(tenant)}/cmd/org.listWorkspaces`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
    if (!res.ok) return []
    const body = (await res.json()) as {
      readonly output?: { readonly items?: readonly Record<string, unknown>[] }
      readonly items?: readonly Record<string, unknown>[]
    }
    const items = body.output?.items ?? body.items
    return Array.isArray(items) ? items : []
  } catch {
    return []
  }
}

/** Fetches workspaces for `detail.tenant` and auto-selects the first available workspace. */
export async function runLoadCopyWorkspaces(ctx: ICtx): Promise<void> {
  const tenant = String(ctx.detail?.tenant ?? ctx.stores.forms.get().copyTargetTenant ?? '').trim()
  if (tenant === '') return
  const list = await fetchTenantWorkspaces(tenant)
  ctx.stores.catalog.setField('copyTargetWorkspaces', list)
  const firstId = typeof list[0]?.id === 'string' ? list[0].id : ''
  ctx.stores.forms.setField('copyTargetWorkspace', firstId)
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('dialogWorkspaceError', '')
}

export default defineEffect({
  run: 'runLoadCopyWorkspaces',
  reads: ['forms'],
  writes: ['catalog', 'forms', 'ui']
})
