/** Ships/releases a governance asset version via `governance.ship`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { govTarget } from '../helpers/gov-target.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { sendInDialog } from '../helpers/dialog-send.ts'
import { channelSuffix } from '../helpers/gov-labels.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources: {
    readonly governance: {
      governance(a: { readonly tenant: string }): Promise<unknown>
    }
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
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
  /** Service answer; `undefined` when refused (shown inside the dialog). */
  const res = (await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.ship`,
    {
      id: rawId,
      kind: rawKind,
      ...govTarget(String(u.govActiveAssetScope ?? 'org'), s),
      bump,
      channel,
      changelog: String(u.govShipChangelog ?? '').trim()
    },
    locale
  )) as { readonly asset?: { readonly version?: string } } | undefined
  if (res === undefined) return
  ctx.stores.catalog.setField(
    'governance',
    await ctx.resources.governance.governance({ tenant: activeTenant })
  )
  ctx.stores.ui.setField('govShipChangelog', '')
  ctx.stores.ui.setField('govShipOpen', false)
  /** Version the service released. */
  const nextVer = res?.asset?.version ?? ''
  ctx.stores.session.setField(
    'statusMessage',
    `${tConsole(locale, 'gov.shippedToast')}: ${nextVer}${channelSuffix(locale, channel)}`
  )
}

export default defineEffect({
  run: 'runGovConfirmShip',
  reads: ['session', 'ui'],
  writes: ['session', 'ui', 'catalog'],
  resources: ['catalog', 'governance']
})
