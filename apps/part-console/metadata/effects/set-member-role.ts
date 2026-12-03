/** Updates a member's organization role via `org.setMemberRole`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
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

/** Submits `org.setMemberRole` for the selected member in `ui`. */
export async function runSetMemberRole(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const u = ctx.stores.ui.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  const principal = String(u.selectedMemberId ?? '').trim()
  if (principal === '') return
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/cmd/org.setMemberRole`,
    payload: { principal, role: String(u.selectedMemberRole ?? 'member') }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'member.roleUpdated'))
}

export default defineEffect({
  run: 'runSetMemberRole',
  reads: ['session', 'ui'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
