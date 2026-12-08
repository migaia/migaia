/** Sends a pending invitation mail again via `org.resendInvite`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { type IDialogCatalog } from '../helpers/dialog-send.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  /** `value` is the invite id of the row. */
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: { readonly catalog: IDialogCatalog }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Resends invite `detail.value`; a toast says whether the mail went out. No id does nothing. */
export async function runInviteResend(ctx: ICtx): Promise<void> {
  /** Invite id. */
  const invite = ctx.detail?.value
  if (!invite || ctx.stores.ui.get().inviteResending === true) return
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Tenant id from the route, else the active one. */
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  /** Service answer. */
  ctx.stores.ui.setField('inviteResending', true)
  const res = (await ctx.resources.catalog
    .mutate({
      path: `/api/t/${encodeURIComponent(tenant)}/cmd/org.resendInvite`,
      payload: { invite }
    })
    .finally(() => ctx.stores.ui.setField('inviteResending', false))) as
    | ICatalogErrorEnvelope
    | undefined
  /** Localized refusal, if any. */
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'member.inviteResent'))
}

export default defineEffect({
  run: 'runInviteResend',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
