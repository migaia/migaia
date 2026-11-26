import { defineEffect, type IEffectContext } from '@migaia/part-host'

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

/**
 * Auth & profile mutation handler with client-side validation gating.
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

  if (action === 'signup') {
    /** Signup email trimmed. */
    const email = String(s.signupEmail ?? '').trim()
    /** Signup password. */
    const password = String(s.signupPassword ?? '')
    if (!EMAIL_PATTERN.test(email) || password.length < 8) {
      putField(ctx.stores.session, 'errorMessage', 'Valid email and 8+ char password required')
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
      putField(ctx.stores.session, 'errorMessage', res.error.message ?? res.error.code ?? 'error')
      return
    }
    /** Newly created user id. */
    const uid = res?.output?.user?.id ?? ''
    if (uid !== '') {
      putField(ctx.stores.session, 'userId', uid)
      putField(ctx.stores.session, 'activeTenant', uid)
      putField(ctx.stores.session, 'email', email)
      putField(ctx.stores.session, 'displayName', res?.output?.user?.displayName ?? '')
    }
    putField(ctx.stores.session, 'statusMessage', 'signed-up')
    return
  }
  if (action === 'forgot') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.requestPasswordReset',
      payload: { email: String(s.loginEmail ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', 'reset-requested')
    return
  }
  if (action === 'reset') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.resetPassword',
      payload: { token: String(s.resetToken ?? ''), password: String(s.resetPassword ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', 'password-reset')
    return
  }
  if (action === 'accept-invite') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.acceptInvite',
      payload: { token: String(s.inviteToken ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', 'invite-accepted')
    return
  }
  if (action === 'logout') {
    await ctx.resources.catalog.mutate({ path: '/api/cmd/auth.logout', payload: {} })
    putField(ctx.stores.session, 'userId', '')
    putField(ctx.stores.session, 'statusMessage', 'logged-out')
    return
  }
  if (action === 'create-pat') {
    await ctx.resources.catalog.mutate({
      path: `/api/t/${encodeURIComponent(String(s.activeTenant ?? ''))}/cmd/auth.createPersonalToken`,
      payload: { name: String(f.tokenName ?? '') }
    })
    putField(ctx.stores.session, 'statusMessage', 'token-created')
    return
  }

  /** Login email trimmed for validation. */
  const loginEmail = String(s.loginEmail ?? '').trim()
  /** Login password for validation. */
  const loginPassword = String(s.loginPassword ?? '')
  /** Email field validation message. */
  const emailErr =
    loginEmail.length === 0
      ? 'Email is required'
      : EMAIL_PATTERN.test(loginEmail)
        ? ''
        : 'Enter a valid email address'
  /** Password field validation message. */
  const passErr = loginPassword.length < 6 ? 'Password must be at least 6 characters' : ''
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
      loginRes.error.message ?? loginRes.error.code ?? 'error'
    )
    return
  }
  /** Signed-in user id. */
  const signedInId = loginRes?.output?.user?.id ?? ''
  if (signedInId !== '') {
    putField(ctx.stores.session, 'userId', signedInId)
    if (String(s.activeTenant ?? '') === '') {
      putField(ctx.stores.session, 'activeTenant', signedInId)
    }
    putField(ctx.stores.session, 'email', loginEmail)
    putField(ctx.stores.session, 'displayName', loginRes?.output?.user?.displayName ?? '')
  }
  putField(ctx.stores.session, 'statusMessage', 'logged-in')
}

export default defineEffect({
  run: 'runAuthAction',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog']
})
