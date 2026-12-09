/** Sends one account form of the profile page: name, email, password or default organization. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { accountRequest, isAccountAction } from '../helpers/account-actions.ts'
import { accountUser } from '../helpers/account-rules.ts'
import { succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  /** `action` is an `AccountAction`. */
  readonly detail?: { readonly action?: string }
  readonly stores: {
    readonly session: IMutableStore
    readonly forms: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources: {
    readonly catalog: {
      mutate(args: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Service code of a wrong current password. */
const WRONG_PASSWORD_CODE = 'CREDENTIALS_INVALID'

/** Localized refusal of `res`; a wrong current password is named as such, not as a sign-in error. */
function refusalOf(res: ICatalogErrorEnvelope | undefined, locale: string): string | undefined {
  /** Refusal code. */
  const code = res?.error?.code ?? res?.code
  if (code === WRONG_PASSWORD_CODE) return tConsole(locale, 'account.errWrongPassword')
  return localizeCatalogError(res, locale)
}

/** Shows refusal `message` inside account form `action`; empty values clear it. */
function refuseIn(forms: IMutableStore, action: string, message: string): void {
  forms.setField('accountErrorFor', action)
  forms.setField('accountError', message)
}

/**
 * Checks and sends the form `detail.action` names, busy while it runs (a second press is ignored).
 * A refusal keeps the typed values and shows inside that form (`forms.accountError`, for
 * `forms.accountErrorFor`), since the page banner sits above the fold; success resets the form's
 * fields and shows a toast.
 */
export async function runAccountSubmit(ctx: ICtx): Promise<void> {
  /** Requested form. */
  const action = ctx.detail?.action
  /** Form values. */
  const forms = ctx.stores.forms.get()
  if (!isAccountAction(action) || forms.accountBusy === action) return
  /** UI locale. */
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  /** Request, or the message refusing it. */
  const req = accountRequest(action, locale, forms, accountUser(ctx.stores.catalog.get().me))
  refuseIn(ctx.stores.forms, '', '')
  if (typeof req === 'string') {
    refuseIn(ctx.stores.forms, action, req)
    return
  }
  ctx.stores.forms.setField('accountBusy', action)
  /** Relay answer. */
  const res = (await ctx.resources.catalog
    .mutate({ path: req.path, payload: req.payload })
    .finally(() => ctx.stores.forms.setField('accountBusy', ''))) as
    | ICatalogErrorEnvelope
    | undefined
  /** Refusal text, if any. */
  const err = refusalOf(res, locale)
  if (err !== undefined) {
    for (const [key, value] of Object.entries(req.revert ?? {}))
      ctx.stores.forms.setField(key, value)
    refuseIn(ctx.stores.forms, action, err)
    return
  }
  for (const [key, value] of Object.entries(req.reset)) ctx.stores.forms.setField(key, value)
  succeedAction(ctx.stores.session, tConsole(locale, req.done))
}

export default defineEffect({
  run: 'runAccountSubmit',
  reads: ['session', 'forms', 'catalog'],
  writes: ['session', 'forms'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
