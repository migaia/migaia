/** Deletes a governance asset via `governance.delete` and refreshes `catalog.governance`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { govTarget } from '../helpers/gov-target.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { localizeCatalogError } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  /** The list row: `value` is its `kind:id` key and `scope` the scope that defines it. */
  readonly detail?: { readonly value?: string; readonly scope?: string }
  readonly stores: {
    readonly session: IMutableStore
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
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const [rawKind, rawId] = key.split(':')
  const activeTenant = String(s.activeTenant ?? '') || readLastTenant()
  if (!rawKind || !rawId || activeTenant === '') return
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.delete`,
    payload: {
      id: rawId,
      kind: rawKind,
      ...govTarget(ctx.detail?.scope ?? 'org', s)
    }
  })) as { readonly ok?: boolean; readonly error?: { readonly message?: string } } | undefined
  if (res?.ok === false) {
    ctx.stores.session.setField('errorMessage', localizeCatalogError(res, locale) ?? '')
    return
  }
  ctx.stores.catalog.setField(
    'governance',
    await ctx.resources.catalog.governance({ tenant: activeTenant })
  )
  ctx.stores.session.setField('statusMessage', tConsole(locale, 'gov.deletedToast'))
}

export default defineEffect({
  run: 'runGovDeleteAsset',
  reads: ['session'],
  writes: ['session', 'catalog'],
  resources: ['catalog']
})
