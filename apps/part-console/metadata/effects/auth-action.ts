import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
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

/** Generic mutable store handle compatible with both built-in and generated store adapters. */
type ISessionStoreHandle = {
  get(): Record<string, unknown>
  set?(next: Record<string, unknown>): void
  update?(fn: (cur: Record<string, unknown>) => Record<string, unknown>): void
  setField?(key: string, value: unknown): void
}

/** Normalized catalog command response shape. */
type IAuthCmdResponse = {
  readonly ok?: boolean
  readonly error?: { readonly code?: string; readonly message?: string }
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

/** Extracts an error message when a catalog command failed, or `undefined` when it succeeded. */
function extractCommandError(
  res: IAuthCmdResponse | undefined,
  locale: string
): string | undefined {
  if (res === undefined) return tConsole(locale, 'common.actionFailed')
  if (res.ok === false || res.error !== undefined) {
    return res.error?.message || res.error?.code || tConsole(locale, 'common.actionFailed')
  }
  return undefined
}

/** Restores per-user theme & locale preferences after authentication succeeds. */
function hydrateUserPreferences(store: ISessionStoreHandle, userId: string): void {
  /** Persisted theme for this user. */
  const userTheme = readThemePreference(userId)
  /** Persisted locale for this user. */
  const userLocale = readLocalePreference(userId)
  applyThemeMode(userTheme)
  saveLocalePreference(userLocale, userId)
  putField(store, 'theme', userTheme)
  putField(store, 'locale', userLocale)
}

/**
 * Auth & profile mutation handler with single-flight submit guard, strict failure reporting (never
 * reports success on HTTP/command errors), per-user preference restoration, and post-auth redirect
 * to `/t/:tenant`.
 */
export async function runAuthAction(ctx: IProjectEffectContext<'auth-action'>): Promise<void> {
  /** Typed session store handle with flexible field writer. */
  const sessionStore = ctx.stores.session as unknown as ISessionStoreHandle
  /** Requested action discriminator passed via event args. */
  const action = String(ctx.detail?.action ?? 'login')
  /** Current session store snapshot. */
  const s = sessionStore.get()
  /** Single-flight guard preventing duplicate login/signup submissions on Enter + click. */
  if (s.authSubmitting === true && (action === 'login' || action === 'signup')) {
    return
  }
  /** Current forms store snapshot. */
  const f = ctx.stores.forms.get()
  /** Active UI locale. */
  const locale = String(s.locale ?? 'zh')

  if (action === 'signup') {
    /** Signup email trimmed. */
    const email = String(s.signupEmail ?? '').trim()
    /** Signup password. */
    const password = String(s.signupPassword ?? '')
    if (!EMAIL_PATTERN.test(email) || password.length < 8) {
      putField(sessionStore, 'statusMessage', '')
      putField(sessionStore, 'errorMessage', tConsole(locale, 'auth.errSignupInvalid'))
      return
    }
    putField(sessionStore, 'authSubmitting', true)
    putField(sessionStore, 'errorMessage', '')
    putField(sessionStore, 'statusMessage', '')
    try {
      /** Catalog signup response. */
      const res = (await ctx.resources.catalog.mutate({
        path: '/api/cmd/auth.signup',
        payload: { email, displayName: String(s.signupName ?? ''), password }
      })) as IAuthCmdResponse | undefined
      /** Failure error string if signup did not succeed. */
      const err = extractCommandError(res, locale)
      if (err !== undefined) {
        putField(sessionStore, 'errorMessage', err)
        return
      }
      /** Newly created user id. */
      const uid = res?.output?.user?.id ?? ''
      if (uid === '') {
        putField(sessionStore, 'errorMessage', tConsole(locale, 'common.actionFailed'))
        return
      }
      putField(sessionStore, 'userId', uid)
      putField(sessionStore, 'activeTenant', uid)
      putField(sessionStore, 'email', email)
      putField(sessionStore, 'displayName', res?.output?.user?.displayName ?? '')
      hydrateUserPreferences(sessionStore, uid)
      saveLastTenant(uid)
      putField(sessionStore, 'statusMessage', '')
      navigateTo(`/t/${encodeURIComponent(uid)}`)
    } finally {
      putField(sessionStore, 'authSubmitting', false)
    }
    return
  }

  if (action === 'forgot') {
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.requestPasswordReset',
      payload: { email: String(s.loginEmail ?? '') }
    })) as IAuthCmdResponse | undefined
    const err = extractCommandError(res, locale)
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
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.resetPassword',
      payload: { token: String(s.resetToken ?? ''), password: String(s.resetPassword ?? '') }
    })) as IAuthCmdResponse | undefined
    const err = extractCommandError(res, locale)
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
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.acceptInvite',
      payload: { token: String(s.inviteToken ?? '') }
    })) as IAuthCmdResponse | undefined
    const err = extractCommandError(res, locale)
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
    const res = (await ctx.resources.catalog.logout({})) as IAuthCmdResponse | undefined
    const err = extractCommandError(res, locale)
    if (err !== undefined) {
      putField(sessionStore, 'statusMessage', '')
      putField(sessionStore, 'errorMessage', err)
      return
    }
    putField(sessionStore, 'userId', '')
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
    const err = extractCommandError(res, locale)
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
    putField(sessionStore, 'errorMessage', emailErr || passErr)
    return
  }
  putField(sessionStore, 'authSubmitting', true)
  putField(sessionStore, 'errorMessage', '')
  putField(sessionStore, 'statusMessage', '')
  try {
    /** Catalog login response. */
    const loginRes = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.login',
      payload: { email: loginEmail, password: loginPassword }
    })) as IAuthCmdResponse | undefined
    const err = extractCommandError(loginRes, locale)
    if (err !== undefined) {
      putField(sessionStore, 'errorMessage', err)
      return
    }
    /** Signed-in user id. */
    const signedInId = loginRes?.output?.user?.id ?? ''
    if (signedInId === '') {
      putField(sessionStore, 'errorMessage', tConsole(locale, 'common.actionFailed'))
      return
    }
    putField(sessionStore, 'userId', signedInId)
    /** Target tenant route after login. */
    const targetTenant = String(s.activeTenant || signedInId)
    putField(sessionStore, 'activeTenant', targetTenant)
    putField(sessionStore, 'email', loginEmail)
    putField(sessionStore, 'displayName', loginRes?.output?.user?.displayName ?? '')
    hydrateUserPreferences(sessionStore, signedInId)
    saveLastTenant(targetTenant)
    putField(sessionStore, 'statusMessage', '')
    navigateTo(`/t/${encodeURIComponent(targetTenant)}`)
  } finally {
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
