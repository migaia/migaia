/**
 * Authenticates an existing user via `auth.login`, restores preferences, and navigates to tenant
 * home.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { passwordLengthError } from '../helpers/account-rules.ts'
import { failAction, focusFieldById, type IMutableStore } from '../helpers/action-utils.ts'
import {
  acquireAuthLock,
  EMAIL_PATTERN,
  enterSignedIn,
  releaseAuthLock
} from '../helpers/auth-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ILoginResponse = ICatalogErrorEnvelope & {
  readonly output?: { readonly user?: { readonly id?: string; readonly displayName?: string } }
}

type IAuthLoginCtx = {
  readonly stores: { readonly session: IMutableStore }
  readonly resources: {
    readonly account: {
      me(args: Readonly<Record<string, unknown>>): Promise<unknown>
    }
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

/** Validates credentials and submits `auth.login` with single-flight submit protection. */
export async function runAuthLogin(ctx: IAuthLoginCtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  if (!acquireAuthLock(s)) return

  const loginEmail = String(s.loginEmail ?? '').trim()
  const loginPassword = String(s.loginPassword ?? '')
  const emailErr =
    loginEmail.length === 0
      ? tConsole(locale, 'auth.errEmailRequired')
      : EMAIL_PATTERN.test(loginEmail)
        ? ''
        : tConsole(locale, 'auth.errEmailInvalid')
  const passErr = passwordLengthError(locale, loginPassword)
  ctx.stores.session.setField('loginEmailError', emailErr)
  ctx.stores.session.setField('loginPasswordError', passErr)
  if (emailErr !== '' || passErr !== '') {
    releaseAuthLock()
    ctx.stores.session.setField('statusMessage', '')
    ctx.stores.session.setField('errorMessage', '')
    focusFieldById(emailErr !== '' ? 'login-email' : 'login-password')
    return
  }

  ctx.stores.session.setField('authSubmitting', true)
  ctx.stores.session.setField('errorMessage', '')
  ctx.stores.session.setField('statusMessage', '')
  try {
    const loginRes = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.login',
      payload: { email: loginEmail, password: loginPassword }
    })) as ILoginResponse | undefined
    const err = localizeCatalogError(loginRes, locale)
    if (err !== undefined) {
      failAction(ctx.stores.session, err)
      return
    }
    const signedInId = loginRes?.output?.user?.id ?? ''
    if (signedInId === '') {
      failAction(ctx.stores.session, tConsole(locale, 'common.actionFailed'))
      return
    }
    await enterSignedIn(
      ctx.stores.session,
      ctx.resources.account,
      { id: signedInId, displayName: loginRes?.output?.user?.displayName ?? '' },
      loginEmail
    )
  } finally {
    releaseAuthLock()
    ctx.stores.session.setField('authSubmitting', false)
  }
}

export default defineEffect({
  run: 'runAuthLogin',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog', 'account'],
  input: 'auth-action-input',
  result: 'action-result'
})
