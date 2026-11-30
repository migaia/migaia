/** Deletes a governance asset via `governance.delete` and refreshes `catalog.governance`. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
      governance(a: { readonly tenant: string }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Submits `governance.delete` and reports server refusal without false success toast. */
export async function runGovDeleteAsset(ctx: ICtx): Promise<void> {
  const key = ctx.detail?.value
  if (!key) return
  const s = ctx.stores.session.get()
  const u = ctx.stores.ui.get()
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const [rawKind, rawId] = key.split(':')
  const activeTenant = String(s.activeTenant ?? '') || readLastTenant()
  if (!rawKind || !rawId || activeTenant === '') return
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.delete`,
    payload: {
      id: rawId,
      kind: rawKind,
      scope: String(u.assetScope ?? 'org'),
      ...(s.activeWorkspace ? { workspace: String(s.activeWorkspace) } : {}),
      ...(s.activeProject ? { project: String(s.activeProject) } : {})
    }
  })) as { readonly ok?: boolean; readonly error?: { readonly message?: string } } | undefined
  if (res?.ok === false) {
    writeField(
      ctx.stores.session,
      'errorMessage',
      res.error?.message ?? 'Failed to delete governance asset'
    )
    return
  }
  writeField(
    ctx.stores.catalog,
    'governance',
    await ctx.resources.catalog.governance({ tenant: activeTenant })
  )
  writeField(ctx.stores.session, 'statusMessage', tConsole(locale, 'gov.deletedToast'))
}

export default defineEffect({
  run: 'runGovDeleteAsset',
  reads: ['session', 'ui'],
  writes: ['session', 'catalog'],
  resources: ['catalog']
})
