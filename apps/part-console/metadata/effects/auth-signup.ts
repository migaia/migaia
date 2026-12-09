/** Registers a new user via `auth.signup`, creates their initial org tenant, and navigates to it. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { passwordLengthError } from '../helpers/account-rules.ts'
import { failAction, focusFieldById, type IMutableStore } from '../helpers/action-utils.ts'
import {
  acquireAuthLock,
  EMAIL_PATTERN,
  hydrateUserPreferences,
  signedInTarget,
  releaseAuthLock
} from '../helpers/auth-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE, navigateTo, saveLastTenant } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ISignupResponse = ICatalogErrorEnvelope & {
  readonly output?: { readonly user?: { readonly id?: string; readonly displayName?: string } }
}

type IAuthSignupCtx = {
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

/** Validates signup form fields, creates the account and org tenant, and redirects. */
export async function runAuthSignup(ctx: IAuthSignupCtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  if (!acquireAuthLock(s)) return

  const email = String(s.signupEmail ?? '').trim()
  const orgName = String(s.signupOrgName ?? '').trim()
  const password = String(s.signupPassword ?? '')
  const emailErr =
    email.length === 0
      ? tConsole(locale, 'auth.errEmailRequired')
      : EMAIL_PATTERN.test(email)
        ? ''
        : tConsole(locale, 'auth.errEmailInvalid')
  /** True when the user signs up to accept an invitation: that organization is the one they join. */
  const invited = String(s.pendingInvite ?? '') !== ''
  const orgErr = !invited && orgName.length === 0 ? tConsole(locale, 'auth.errOrgNameRequired') : ''
  const passErr = passwordLengthError(locale, password)
  ctx.stores.session.setField('signupEmailError', emailErr)
  ctx.stores.session.setField('signupOrgNameError', orgErr)
  ctx.stores.session.setField('signupPasswordError', passErr)
  if (emailErr !== '' || orgErr !== '' || passErr !== '') {
    releaseAuthLock()
    ctx.stores.session.setField('statusMessage', '')
    ctx.stores.session.setField('errorMessage', '')
    focusFieldById(
      emailErr !== '' ? 'signup-email' : orgErr !== '' ? 'signup-org-name' : 'signup-password'
    )
    return
  }

  ctx.stores.session.setField('authSubmitting', true)
  ctx.stores.session.setField('errorMessage', '')
  ctx.stores.session.setField('statusMessage', '')
  try {
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.signup',
      payload: { email, displayName: String(s.signupName ?? ''), password }
    })) as ISignupResponse | undefined
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      failAction(ctx.stores.session, err)
      return
    }
    const uid = res?.output?.user?.id ?? ''
    if (uid === '') {
      failAction(ctx.stores.session, tConsole(locale, 'common.actionFailed'))
      return
    }
    const tenantRes = invited
      ? undefined
      : ((await ctx.resources.catalog.mutate({
          path: '/api/cmd/org.createTenant',
          payload: { name: orgName }
        })) as { readonly output?: { readonly tenant?: { readonly id?: string } } } | undefined)
    const targetTenant = tenantRes?.output?.tenant?.id || uid
    ctx.stores.session.setField('userId', uid)
    ctx.stores.session.setField('activeTenant', targetTenant)
    ctx.stores.session.setField('email', email)
    ctx.stores.session.setField('displayName', res?.output?.user?.displayName ?? '')
    ctx.stores.session.setField('signupOrgName', '')
    hydrateUserPreferences(ctx.stores.session, uid)
    saveLastTenant(targetTenant)
    ctx.stores.session.setField('statusMessage', '')
    navigateTo(signedInTarget(ctx.stores.session.get(), [targetTenant]))
    ctx.stores.session.setField('pendingInvite', '')
  } finally {
    releaseAuthLock()
    ctx.stores.session.setField('authSubmitting', false)
  }
}

export default defineEffect({
  run: 'runAuthSignup',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
