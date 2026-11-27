import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import {
  applyThemeMode,
  navigateTo,
  readLocalePreference,
  readThemePreference,
  saveLastTenant,
  saveLocalePreference
} from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Simple email format matcher for client-side login/signup validation. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Synchronous module-level single-flight lock preventing duplicate `auth.login` / `auth.signup`
 * requests when Enter or rapid clicks fire both button press and form submit within the same tick.
 */
let authRequestInFlight = false

/** Timestamp of the most recent auth submit to absorb same-event duplicate triggers. */
let lastAuthSubmitAt = 0

/** Generic mutable store handle compatible with both built-in and generated store adapters. */
type ISessionStoreHandle = {
  get(): Record<string, unknown>
  set?(next: Record<string, unknown>): void
  update?(fn: (cur: Record<string, unknown>) => Record<string, unknown>): void
  setField?(key: string, value: unknown): void
}

/** Normalized catalog command response shape. */
type IAuthCmdResponse = ICatalogErrorEnvelope & {
  readonly output?: { readonly user?: { readonly id?: string; readonly displayName?: string } }
}

/** Writes one field on a store handle regardless of whether it exposes `setField` or `update`. */
function putField(store: ISessionStoreHandle, key: string, value: unknown): void {
  if (typeof store.setField === 'function') {
    store.setField(key, value)
  } else if (typeof store.update === 'function') {
    store.update((cur) => ({ ...cur, [key]: value }))
  } else if (typeof store.set === 'function') {
    store.set({ ...store.get(), [key]: value })
  }
}

/** Moves browser focus to the first invalid input element by `id` or selector when present. */
function focusInvalidField(selector: string): void {
  if (typeof globalThis.document !== 'object') return
  const el = globalThis.document.querySelector<HTMLElement>(selector)
  el?.focus()
}

/** Restores per-user theme & locale preferences after authentication succeeds. */
function hydrateUserPreferences(store: ISessionStoreHandle, userId: string): void {
  const userTheme = readThemePreference(userId)
  const userLocale = readLocalePreference(userId)
  applyThemeMode(userTheme)
  saveLocalePreference(userLocale, userId)
  putField(store, 'theme', userTheme)
  putField(store, 'locale', userLocale)
}

/**
 * Auth & profile mutation handler with synchronous single-flight submit lock, inline field
 * validation (form-level alert reserved strictly for server errors), localized error codes,
 * per-user preference restoration, and post-auth redirect to `/t/:tenant`.
 */
export async function runAuthAction(ctx: IProjectEffectContext<'auth-action'>): Promise<void> {
  /** Typed session store handle with flexible field writer. */
  const sessionStore = ctx.stores.session as unknown as ISessionStoreHandle
  /** Requested action discriminator passed via event args. */
  const action = String(ctx.detail?.action ?? 'login')
  /** Current session store snapshot. */
  const s = sessionStore.get()
  /** Current forms store snapshot. */
  const f = ctx.stores.forms.get()
  /** Active UI locale. */
  const locale = String(s.locale ?? 'zh')

  if (action === 'login' || action === 'signup') {
    const now = Date.now()
    if (authRequestInFlight || s.authSubmitting === true || now - lastAuthSubmitAt < 250) {
      return
    }
  }

  if (action === 'signup') {
    const email = String(s.signupEmail ?? '').trim()
    const orgName = String(s.signupOrgName ?? '').trim()
    const password = String(s.signupPassword ?? '')
    const emailErr =
      email.length === 0
        ? tConsole(locale, 'auth.errEmailRequired')
        : EMAIL_PATTERN.test(email)
          ? ''
          : tConsole(locale, 'auth.errEmailInvalid')
    const orgErr = orgName.length === 0 ? tConsole(locale, 'auth.errOrgNameRequired') : ''
    const passErr = password.length < 8 ? tConsole(locale, 'auth.errSignupPasswordShort') : ''
    putField(sessionStore, 'signupEmailError', emailErr)
    putField(sessionStore, 'signupOrgNameError', orgErr)
    putField(sessionStore, 'signupPasswordError', passErr)
    if (emailErr !== '' || orgErr !== '' || passErr !== '') {
      putField(sessionStore, 'statusMessage', '')
      putField(sessionStore, 'errorMessage', '')
      focusInvalidField(
        emailErr !== ''
          ? '[data-field-id="signup-email"]'
          : orgErr !== ''
            ? '[data-field-id="signup-org-name"]'
            : '[data-field-id="signup-password"]'
      )
      return
    }
    authRequestInFlight = true
    lastAuthSubmitAt = Date.now()
    putField(sessionStore, 'authSubmitting', true)
    putField(sessionStore, 'errorMessage', '')
    putField(sessionStore, 'statusMessage', '')
    try {
      const res = (await ctx.resources.catalog.mutate({
        path: '/api/cmd/auth.signup',
        payload: { email, displayName: String(s.signupName ?? ''), password }
      })) as IAuthCmdResponse | undefined
      const err = localizeCatalogError(res, locale)
      if (err !== undefined) {
        putField(sessionStore, 'errorMessage', err)
        return
      }
      const uid = res?.output?.user?.id ?? ''
      if (uid === '') {
        putField(sessionStore, 'errorMessage', tConsole(locale, 'common.actionFailed'))
        return
      }
      /** Self-registered users immediately create and own their organization tenant. */
      const tenantRes = (await ctx.resources.catalog.mutate({
        path: '/api/cmd/org.createTenant',
        payload: { name: orgName }
      })) as { readonly output?: { readonly tenant?: { readonly id?: string } } } | undefined
      const targetTenant = tenantRes?.output?.tenant?.id || uid
      putField(sessionStore, 'userId', uid)
      putField(sessionStore, 'activeTenant', targetTenant)
      putField(sessionStore, 'email', email)
      putField(sessionStore, 'displayName', res?.output?.user?.displayName ?? '')
      putField(sessionStore, 'signupOrgName', '')
      hydrateUserPreferences(sessionStore, uid)
      saveLastTenant(targetTenant)
      putField(sessionStore, 'statusMessage', '')
      navigateTo(`/t/${encodeURIComponent(targetTenant)}`)
    } finally {
      authRequestInFlight = false
      putField(sessionStore, 'authSubmitting', false)
    }
    return
  }

  if (action === 'forgot') {
    const email = String(s.loginEmail ?? '').trim()
    const emailErr =
      email.length === 0
        ? tConsole(locale, 'auth.errEmailRequired')
        : EMAIL_PATTERN.test(email)
          ? ''
          : tConsole(locale, 'auth.errEmailInvalid')
    putField(sessionStore, 'loginEmailError', emailErr)
    if (emailErr !== '') {
      putField(sessionStore, 'errorMessage', '')
      focusInvalidField('[data-field-id="forgot-email"]')
      return
    }
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.requestPasswordReset',
      payload: { email }
    })) as IAuthCmdResponse | undefined
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      putField(sessionStore, 'statusMessage', '')
      putField(sessionStore, 'errorMessage', err)
      return
    }
    putField(sessionStore, 'errorMessage', '')
    putField(sessionStore, 'statusMessage', tConsole(locale, 'auth.forgotTitle'))
    return
  }

  if (action === 'reset') {
    const token = String(s.resetToken ?? '').trim()
    const password = String(s.resetPassword ?? '')
    const tokenErr = token === '' ? tConsole(locale, 'auth.errTokenRequired') : ''
    const passErr = password.length < 8 ? tConsole(locale, 'auth.errSignupPasswordShort') : ''
    putField(sessionStore, 'resetTokenError', tokenErr)
    putField(sessionStore, 'resetPasswordError', passErr)
    if (tokenErr !== '' || passErr !== '') {
      putField(sessionStore, 'errorMessage', '')
      focusInvalidField(tokenErr !== '' ? '[data-field-id="reset-token"]' : '[data-field-id="reset-password"]')
      return
    }
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.resetPassword',
      payload: { token, password }
    })) as IAuthCmdResponse | undefined
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      putField(sessionStore, 'statusMessage', '')
      putField(sessionStore, 'errorMessage', err)
      return
    }
    putField(sessionStore, 'errorMessage', '')
    putField(sessionStore, 'statusMessage', '')
    saveLastTenant('')
    navigateTo('/login')
    return
  }

  if (action === 'accept-invite') {
    const token = String(s.inviteToken ?? '').trim()
    const tokenErr = token === '' ? tConsole(locale, 'auth.errTokenRequired') : ''
    putField(sessionStore, 'inviteTokenError', tokenErr)
    if (tokenErr !== '') {
      putField(sessionStore, 'errorMessage', '')
      focusInvalidField('[data-field-id="invite-token"]')
      return
    }
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.acceptInvite',
      payload: { token }
    })) as IAuthCmdResponse | undefined
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      putField(sessionStore, 'statusMessage', '')
      putField(sessionStore, 'errorMessage', err)
      return
    }
    putField(sessionStore, 'errorMessage', '')
    putField(sessionStore, 'statusMessage', tConsole(locale, 'auth.inviteTitle'))
    return
  }

  if (action === 'logout') {
    try {
      await ctx.resources.catalog.logout({})
    } catch {
      /* always clear local session even if server session already expired */
    }
    putField(sessionStore, 'userId', '')
    putField(sessionStore, 'email', '')
    putField(sessionStore, 'displayName', '')
    putField(sessionStore, 'activeTenant', '')
    putField(sessionStore, 'activeWorkspace', '')
    putField(sessionStore, 'activeProject', '')
    putField(sessionStore, 'statusMessage', '')
    putField(sessionStore, 'errorMessage', '')
    saveLastTenant('')
    navigateTo('/login')
    return
  }

  if (action === 'create-pat') {
    const res = (await ctx.resources.catalog.mutate({
      path: `/api/t/${encodeURIComponent(String(s.activeTenant ?? ''))}/cmd/auth.createPersonalToken`,
      payload: { name: String(f.tokenName ?? '') }
    })) as IAuthCmdResponse | undefined
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      putField(sessionStore, 'statusMessage', '')
      putField(sessionStore, 'errorMessage', err)
      return
    }
    putField(sessionStore, 'errorMessage', '')
    putField(sessionStore, 'statusMessage', tConsole(locale, 'profile.tokenCreated'))
    return
  }

  /** Login email trimmed for validation. */
  const loginEmail = String(s.loginEmail ?? '').trim()
  /** Login password for validation. */
  const loginPassword = String(s.loginPassword ?? '')
  /** Email field validation message. */
  const emailErr =
    loginEmail.length === 0
      ? tConsole(locale, 'auth.errEmailRequired')
      : EMAIL_PATTERN.test(loginEmail)
        ? ''
        : tConsole(locale, 'auth.errEmailInvalid')
  /** Password field validation message. */
  const passErr = loginPassword.length < 6 ? tConsole(locale, 'auth.errPasswordShort') : ''
  putField(sessionStore, 'loginEmailError', emailErr)
  putField(sessionStore, 'loginPasswordError', passErr)
  if (emailErr.length > 0 || passErr.length > 0) {
    putField(sessionStore, 'statusMessage', '')
    putField(sessionStore, 'errorMessage', '')
    focusInvalidField(
      emailErr.length > 0 ? '[data-field-id="login-email"]' : '[data-field-id="login-password"]'
    )
    return
  }
  authRequestInFlight = true
  lastAuthSubmitAt = Date.now()
  putField(sessionStore, 'authSubmitting', true)
  putField(sessionStore, 'errorMessage', '')
  putField(sessionStore, 'statusMessage', '')
  try {
    const loginRes = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.login',
      payload: { email: loginEmail, password: loginPassword }
    })) as IAuthCmdResponse | undefined
    const err = localizeCatalogError(loginRes, locale)
    if (err !== undefined) {
      putField(sessionStore, 'errorMessage', err)
      return
    }
    const signedInId = loginRes?.output?.user?.id ?? ''
    if (signedInId === '') {
      putField(sessionStore, 'errorMessage', tConsole(locale, 'common.actionFailed'))
      return
    }
    putField(sessionStore, 'userId', signedInId)
    putField(sessionStore, 'email', loginEmail)
    putField(sessionStore, 'displayName', loginRes?.output?.user?.displayName ?? '')
    hydrateUserPreferences(sessionStore, signedInId)
    putField(sessionStore, 'statusMessage', '')
    const meRes = (await ctx.resources.catalog.me({})) as
      | { readonly output?: { readonly tenants?: readonly { readonly id?: string }[] } }
      | undefined
    const tenants = (meRes?.output?.tenants ?? []).filter(
      (t): t is { readonly id: string } => typeof t?.id === 'string' && t.id !== ''
    )
    if (tenants.length > 1) {
      navigateTo('/select-tenant')
    } else {
      const onlyTenant = tenants[0]?.id ?? signedInId
      putField(sessionStore, 'activeTenant', onlyTenant)
      saveLastTenant(onlyTenant)
      navigateTo(`/t/${encodeURIComponent(onlyTenant)}`)
    }
  } finally {
    authRequestInFlight = false
    putField(sessionStore, 'authSubmitting', false)
  }
}

export default defineEffect({
  run: 'runAuthAction',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'auth-action-input',
  result: 'action-result'
})
