import { defineEffect, type IEffectContext } from '@migaia/part-host'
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

/** Writes one field on a store handle regardless of whether it exposes `setField` or `update`. */
function putField(
  store: {
    get(): Record<string, unknown>
    set?(next: Record<string, unknown>): void
    update?(fn: (cur: Record<string, unknown>) => Record<string, unknown>): void
    setField?(key: string, value: unknown): void
  },
  key: string,
  value: unknown
): void {
  if (typeof store.setField === 'function') {
    store.setField(key, value)
  } else if (typeof store.update === 'function') {
    store.update((cur) => ({ ...cur, [key]: value }))
  } else if (typeof store.set === 'function') {
    store.set({ ...store.get(), [key]: value })
  }
}

/** Restores per-user theme & locale preferences after authentication succeeds. */
function hydrateUserPreferences(
  store: {
    get(): Record<string, unknown>
    set?(next: Record<string, unknown>): void
    update?(fn: (cur: Record<string, unknown>) => Record<string, unknown>): void
    setField?(key: string, value: unknown): void
  },
  userId: string
): void {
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
export async function runAuthAction(
  ctx: IEffectContext & {
    readonly stores: {
      readonly session: {
        get(): Record<string, unknown>
        set?(next: Record<string, unknown>): void
        update?(fn: (cur: Record<string, unknown>) => Record<string, unknown>): void
        setField?(key: string, value: unknown): void
      }
      readonly forms: {
        get(): Record<string, unknown>
      }
    }
    readonly resources: {
      readonly catalog: {
        mutate(args: {
          readonly path: string
          readonly payload: Readonly<Record<string, unknown>>
        }): Promise<unknown>
      }
    }
  }
): Promise<void> {
  /** Requested action discriminator passed via event args. */
  const action = String((ctx.detail as { action?: string } | undefined)?.action ?? 'login')
  /** Current session store snapshot. */
  const s = ctx.stores.session.get()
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
      putField(ctx.stores.session, 'errorMessage', tConsole(locale, 'auth.errSignupInvalid'))
      return
    }
    putField(ctx.stores.session, 'errorMessage', '')
    /** Catalog signup response. */
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.signup',
      payload: { email, displayName: String(s.signupName ?? ''), password }
    })) as {
      readonly error?: { readonly code?: string; readonly message?: string }
      readonly output?: { readonly user?: { readonly id?: string; readonly displayName?: string } }
    }
    if (res?.error !== undefined) {
      putField(ctx.stores.session, 'errorMessage', res.error.message ?? res.error.code ?? '')
      return
    }
    /** Newly created user id. */
    const uid = res?.output?.user?.id ?? ''
    if (uid !== '') {
      putField(ctx.stores.session, 'userId', uid)
      putField(ctx.stores.session, 'activeTenant', uid)
      putField(ctx.stores.session, 'email', email)
      putField(ctx.stores.session, 'displayName', res?.output?.user?.displayName ?? '')
      hydrateUserPreferences(ctx.stores.session, uid)
      saveLastTenant(uid)
      putField(ctx.stores.session, 'statusMessage', '')
      navigateTo(`/t/${encodeURIComponent(uid)}`)
    }
    return
  }

  if (action === 'forgot') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.requestPasswordReset',
      payload: { email: String(s.loginEmail ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', tConsole(locale, 'auth.forgotTitle'))
    return
  }

  if (action === 'reset') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.resetPassword',
      payload: { token: String(s.resetToken ?? ''), password: String(s.resetPassword ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', '')
    saveLastTenant('')
    navigateTo('/login')
    return
  }

  if (action === 'accept-invite') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.acceptInvite',
      payload: { token: String(s.inviteToken ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', tConsole(locale, 'auth.inviteTitle'))
    return
  }

  if (action === 'logout') {
    await ctx.resources.catalog.mutate({ path: '/api/cmd/auth.logout', payload: {} })
    putField(ctx.stores.session, 'userId', '')
    putField(ctx.stores.session, 'activeTenant', '')
    putField(ctx.stores.session, 'activeWorkspace', '')
    putField(ctx.stores.session, 'activeProject', '')
    putField(ctx.stores.session, 'statusMessage', '')
    saveLastTenant('')
    navigateTo('/login')
    return
  }

  if (action === 'create-pat') {
    await ctx.resources.catalog.mutate({
      path: `/api/t/${encodeURIComponent(String(s.activeTenant ?? ''))}/cmd/auth.createPersonalToken`,
      payload: { name: String(f.tokenName ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', tConsole(locale, 'profile.tokenCreated'))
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
  putField(ctx.stores.session, 'loginEmailError', emailErr)
  putField(ctx.stores.session, 'loginPasswordError', passErr)
  if (emailErr.length > 0 || passErr.length > 0) {
    putField(ctx.stores.session, 'errorMessage', emailErr || passErr)
    return
  }
  putField(ctx.stores.session, 'errorMessage', '')
  /** Catalog login response. */
  const loginRes = (await ctx.resources.catalog.mutate({
    path: '/api/cmd/auth.login',
    payload: { email: loginEmail, password: loginPassword }
  })) as {
    readonly error?: { readonly code?: string; readonly message?: string }
    readonly output?: { readonly user?: { readonly id?: string; readonly displayName?: string } }
  }
  if (loginRes?.error !== undefined) {
    putField(
      ctx.stores.session,
      'errorMessage',
      loginRes.error.message ?? loginRes.error.code ?? ''
    )
    return
  }
  /** Signed-in user id. */
  const signedInId = loginRes?.output?.user?.id ?? ''
  if (signedInId !== '') {
    putField(ctx.stores.session, 'userId', signedInId)
    /** Target tenant route after login. */
    const targetTenant = String(s.activeTenant || signedInId)
    putField(ctx.stores.session, 'activeTenant', targetTenant)
    putField(ctx.stores.session, 'email', loginEmail)
    putField(ctx.stores.session, 'displayName', loginRes?.output?.user?.displayName ?? '')
    hydrateUserPreferences(ctx.stores.session, signedInId)
    saveLastTenant(targetTenant)
    putField(ctx.stores.session, 'statusMessage', '')
    navigateTo(`/t/${encodeURIComponent(targetTenant)}`)
  }
}

export default defineEffect({
  run: 'runAuthAction',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog']
})
