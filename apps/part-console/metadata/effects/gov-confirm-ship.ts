/** Ships/releases a governance asset version via `governance.ship`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { bumpSemver, type IMutableStore } from '../helpers/action-utils.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { localizeCatalogError } from '../helpers/error-messages.ts'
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
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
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
    /** Refusal text in the UI locale. */
    const msg = localizeCatalogError(res, locale) ?? ''
    ctx.stores.ui.setField('dialogSlugError', msg)
    ctx.stores.session.setField('errorMessage', msg)
    return
  }
  ctx.stores.catalog.setField(
    'governance',
    await ctx.resources.catalog.governance({ tenant: activeTenant })
  )
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('govShipChangelog', '')
  ctx.stores.ui.setField('govShipOpen', false)
  const nextVer = res?.asset?.version ?? bumpSemver(String(u.govActiveAssetMeta ?? '1.0.0'), bump)
  ctx.stores.session.setField(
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
