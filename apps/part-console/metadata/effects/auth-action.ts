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
 * Auth & profile mutation handler with localized validation, per-user preference restoration, and
 * post-auth redirect to `/t/:tenant` (zero raw state tokens shown in the UI).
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

  if (action === 'signup') {
    /** Signup email trimmed. */
    const email = String(s.signupEmail ?? '').trim()
    /** Signup password. */
    const password = String(s.signupPassword ?? '')
    if (!EMAIL_PATTERN.test(email) || password.length < 8) {
      putField(sessionStore, 'errorMessage', tConsole(locale, 'auth.errSignupInvalid'))
      return
    }
    putField(sessionStore, 'errorMessage', '')
    /** Catalog signup response. */
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.signup',
      payload: { email, displayName: String(s.signupName ?? ''), password }
    })) as {
      readonly error?: { readonly code?: string; readonly message?: string }
      readonly output?: { readonly user?: { readonly id?: string; readonly displayName?: string } }
    }
    if (res?.error !== undefined) {
      putField(sessionStore, 'errorMessage', res.error.message ?? res.error.code ?? '')
      return
    }
    /** Newly created user id. */
    const uid = res?.output?.user?.id ?? ''
    if (uid !== '') {
      putField(sessionStore, 'userId', uid)
      putField(sessionStore, 'activeTenant', uid)
      putField(sessionStore, 'email', email)
      putField(sessionStore, 'displayName', res?.output?.user?.displayName ?? '')
      hydrateUserPreferences(sessionStore, uid)
      saveLastTenant(uid)
      putField(sessionStore, 'statusMessage', '')
      navigateTo(`/t/${encodeURIComponent(uid)}`)
    }
    return
  }

  if (action === 'forgot') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.requestPasswordReset',
      payload: { email: String(s.loginEmail ?? '') }
    })
    putField(sessionStore, 'statusMessage', tConsole(locale, 'auth.forgotTitle'))
    return
  }

  if (action === 'reset') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.resetPassword',
      payload: { token: String(s.resetToken ?? ''), password: String(s.resetPassword ?? '') }
    })
    putField(sessionStore, 'statusMessage', '')
    saveLastTenant('')
    navigateTo('/login')
    return
  }

  if (action === 'accept-invite') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.acceptInvite',
      payload: { token: String(s.inviteToken ?? '') }
    })
    putField(sessionStore, 'statusMessage', tConsole(locale, 'auth.inviteTitle'))
    return
  }

  if (action === 'logout') {
    await ctx.resources.catalog.mutate({ path: '/api/cmd/auth.logout', payload: {} })
    putField(sessionStore, 'userId', '')
    putField(sessionStore, 'activeTenant', '')
    putField(sessionStore, 'activeWorkspace', '')
    putField(sessionStore, 'activeProject', '')
    putField(sessionStore, 'statusMessage', '')
    saveLastTenant('')
    navigateTo('/login')
    return
  }

  if (action === 'create-pat') {
    await ctx.resources.catalog.mutate({
      path: `/api/t/${encodeURIComponent(String(s.activeTenant ?? ''))}/cmd/auth.createPersonalToken`,
      payload: { name: String(f.tokenName ?? '') }
    })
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
    putField(sessionStore, 'errorMessage', emailErr || passErr)
    return
  }
  putField(sessionStore, 'errorMessage', '')
  /** Catalog login response. */
  const loginRes = (await ctx.resources.catalog.mutate({
    path: '/api/cmd/auth.login',
    payload: { email: loginEmail, password: loginPassword }
  })) as {
    readonly error?: { readonly code?: string; readonly message?: string }
    readonly output?: { readonly user?: { readonly id?: string; readonly displayName?: string } }
  }
  if (loginRes?.error !== undefined) {
    putField(sessionStore, 'errorMessage', loginRes.error.message ?? loginRes.error.code ?? '')
    return
  }
  /** Signed-in user id. */
  const signedInId = loginRes?.output?.user?.id ?? ''
  if (signedInId !== '') {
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
