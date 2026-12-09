/** Creates a personal access token via `auth.createPersonalToken`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { failAction, succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { accountTenant } from '../helpers/nav.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type IAuthCreatePatCtx = {
  readonly stores: { readonly session: IMutableStore; readonly forms: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(args: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Days a token issued from the profile page stays valid. */
const TOKEN_LIFETIME_DAYS = 30

/** Service answer to `auth.createPersonalToken`: the secret, present only in this response. */
type ICreatePatAnswer = ICatalogErrorEnvelope & {
  readonly output?: { readonly id?: string; readonly token?: string }
}

/**
 * Submits `auth.createPersonalToken` for the active tenant, or the last one used when the route
 * names none (the profile page). Keeps the returned secret in `forms.createdToken` for the page to
 * show once; without a known tenant nothing is sent.
 */
export async function runAuthCreatePat(ctx: IAuthCreatePatCtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Tenant the token belongs to. */
  const tenant = accountTenant(s)
  if (tenant === '') {
    failAction(ctx.stores.session, tConsole(locale, 'profile.tokenNoTenant'))
    return
  }
  // A new request starts without the previous attempt's error.
  ctx.stores.session.setField('errorMessage', '')
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/cmd/auth.createPersonalToken`,
    payload: {
      label: String(f.tokenName ?? ''),
      access: f.tokenAccess === 'write' ? 'write' : 'read',
      expiresInDays: TOKEN_LIFETIME_DAYS
    }
  })) as ICreatePatAnswer | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    failAction(ctx.stores.session, err)
    return
  }
  ctx.stores.forms.setField('createdToken', String(res?.output?.token ?? ''))
  ctx.stores.forms.setField('createdTokenId', String(res?.output?.id ?? ''))
  ctx.stores.forms.setField('tokenName', '')
  succeedAction(ctx.stores.session, tConsole(locale, 'profile.tokenCreated'))
}

export default defineEffect({
  run: 'runAuthCreatePat',
  reads: ['session', 'forms'],
  writes: ['session', 'forms'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
