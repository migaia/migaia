import { defineEffect } from '@migaia/part-host'

/** Simple email format matcher for client-side login/signup validation. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Auth & profile mutation handler (PF1 signup, PF2 login/forgot/reset, PF3 accept invite, PF9
 * profile/tokens) with client-side validation gating.
 */
export async function runAuthAction(ctx: {
  readonly detail?: unknown
  readonly stores: {
    readonly session: {
      get(): Record<string, unknown>
      setField(key: string, value: unknown): void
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
}): Promise<void> {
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
      ctx.stores.session.setField('errorMessage', 'Valid email and 8+ char password required')
      return
    }
    ctx.stores.session.setField('errorMessage', '')
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.signup',
      payload: { email, displayName: String(s.signupName ?? ''), password }
    })
    ctx.stores.session.setField('statusMessage', 'signed-up')
    return
  }
  if (action === 'forgot') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.requestPasswordReset',
      payload: { email: String(s.loginEmail ?? '') }
    })
    ctx.stores.session.setField('statusMessage', 'reset-requested')
    return
  }
  if (action === 'reset') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/auth.resetPassword',
      payload: { token: String(s.resetToken ?? ''), password: String(s.resetPassword ?? '') }
    })
    ctx.stores.session.setField('statusMessage', 'password-reset')
    return
  }
  if (action === 'accept-invite') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.acceptInvite',
      payload: { token: String(s.inviteToken ?? '') }
    })
    ctx.stores.session.setField('statusMessage', 'invite-accepted')
    return
  }
  if (action === 'logout') {
    await ctx.resources.catalog.mutate({ path: '/api/cmd/auth.logout', payload: {} })
    ctx.stores.session.setField('userId', '')
    return
  }
  if (action === 'create-pat') {
    await ctx.resources.catalog.mutate({
      path: `/api/t/${encodeURIComponent(String(s.activeTenant ?? ''))}/cmd/auth.createPersonalToken`,
      payload: { name: String(f.tokenName ?? '') }
    })
    ctx.stores.session.setField('statusMessage', 'token-created')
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
  ctx.stores.session.setField('loginEmailError', emailErr)
  ctx.stores.session.setField('loginPasswordError', passErr)
  if (emailErr.length > 0 || passErr.length > 0) {
    ctx.stores.session.setField('errorMessage', emailErr || passErr)
    return
  }
  ctx.stores.session.setField('errorMessage', '')
  await ctx.resources.catalog.mutate({
    path: '/api/cmd/auth.login',
    payload: { email: loginEmail, password: loginPassword }
  })
  ctx.stores.session.setField('statusMessage', 'logged-in')
}

export default defineEffect({
  run: 'runAuthAction',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog']
})
