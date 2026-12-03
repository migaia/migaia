/** Requests a password reset email via `auth.requestPasswordReset`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  failAction,
  focusFieldById,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { EMAIL_PATTERN } from '../helpers/auth-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type IAuthForgotCtx = {
  readonly stores: { readonly session: IMutableStore }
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

/** Validates email and dispatches `auth.requestPasswordReset`. */
export async function runAuthForgot(ctx: IAuthForgotCtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const email = String(s.loginEmail ?? '').trim()
  const emailErr =
    email.length === 0
      ? tConsole(locale, 'auth.errEmailRequired')
      : EMAIL_PATTERN.test(email)
        ? ''
        : tConsole(locale, 'auth.errEmailInvalid')
  ctx.stores.session.setField('loginEmailError', emailErr)
  if (emailErr !== '') {
    ctx.stores.session.setField('errorMessage', '')
    focusFieldById('forgot-email')
    return
  }
  const res = (await ctx.resources.catalog.mutate({
    path: '/api/cmd/auth.requestPasswordReset',
    payload: { email }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    failAction(ctx.stores.session, err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'auth.forgotTitle'))
}

export default defineEffect({
  run: 'runAuthForgot',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
