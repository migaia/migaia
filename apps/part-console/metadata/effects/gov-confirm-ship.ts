/** Ships/releases a governance asset version via `governance.ship`. */
import { defineEffect } from '@migaia/part-host'
import { bumpSemver, writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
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
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Submits `governance.ship` and surfaces server errors or shipped version toast. */
export async function runGovConfirmShip(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const u = ctx.stores.ui.get()
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const [rawKind, rawId] = String(u.govActiveAssetKey ?? '').split(':')
  const activeTenant = String(s.activeTenant ?? '') || readLastTenant()
  if (!rawKind || !rawId || activeTenant === '') return
  const bump = String(u.govShipBump ?? 'patch')
  const channel = String(u.govShipChannel ?? 'staging')
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.ship`,
    payload: {
      id: rawId,
      kind: rawKind,
      scope: String(u.assetScope ?? 'org'),
      ...(s.activeWorkspace ? { workspace: String(s.activeWorkspace) } : {}),
      ...(s.activeProject ? { project: String(s.activeProject) } : {}),
      bump,
      channel,
      changelog: String(u.govShipChangelog ?? '').trim(),
      name: String(u.govActiveAssetName ?? rawId),
      fallbackVersion: String(u.govActiveAssetMeta ?? '1.0.0')
    }
  })) as
    | {
        readonly ok?: boolean
        readonly error?: { readonly message?: string }
        readonly asset?: { readonly version?: string }
      }
    | undefined
  if (res?.ok === false) {
    const msg = res.error?.message ?? 'Failed to ship governance asset'
    writeField(ctx.stores.ui, 'dialogSlugError', msg)
    writeField(ctx.stores.session, 'errorMessage', msg)
    return
  }
  writeField(
    ctx.stores.catalog,
    'governance',
    await ctx.resources.catalog.governance({ tenant: activeTenant })
  )
  writeField(ctx.stores.ui, 'dialogSlugError', '')
  writeField(ctx.stores.ui, 'govShipChangelog', '')
  writeField(ctx.stores.ui, 'govShipOpen', false)
  const nextVer = res?.asset?.version ?? bumpSemver(String(u.govActiveAssetMeta ?? '1.0.0'), bump)
  writeField(
    ctx.stores.session,
    'statusMessage',
    `${tConsole(locale, 'gov.shippedToast')}: ${nextVer} (${channel})`
  )
}

export default defineEffect({
  run: 'runGovConfirmShip',
  reads: ['session', 'ui'],
  writes: ['session', 'ui', 'catalog'],
  resources: ['catalog']
})
