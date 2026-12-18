/**
 * Password reset and invitation journeys of the console auth pages:
 *
 * - The links the service mails (`/reset/<token>`, `/invite/<token>`) fill the token for the user;
 * - The reset page first asks for a reset email, then takes the token and the new password;
 * - A successful reset signs the user in (the service issues a session) instead of asking for a
 *   second sign-in;
 * - Accepting an invitation enters the organization joined; a visitor who is not signed in keeps the
 *   token and comes back to the invitation after signing in;
 * - Each field shows its own error, and the submit button is busy while the request runs.
 */
import { describe, expect, it } from 'vitest'
import { runAuthAcceptInvite } from '../metadata/effects/auth-accept-invite.ts'
import { runAuthForgot } from '../metadata/effects/auth-forgot.ts'
import { runAuthLogout } from '../metadata/effects/auth-logout.ts'
import { runAuthReset } from '../metadata/effects/auth-reset.ts'
import { runAuthSignup } from '../metadata/effects/auth-signup.ts'
import { signedInTarget } from '../metadata/helpers/auth-utils.ts'
import { linkTokenOf } from '../metadata/helpers/link-token.ts'
import { tConsole } from '../metadata/messages/console.ts'
import { readComposed } from './composed-metadata.ts'

/** Mutation request an effect sends. */
type IMutation = { readonly path: string; readonly payload: Readonly<Record<string, unknown>> }

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** Catalog double: records mutations and the busy flag seen during each, answers with `answer`. */
function catalog(session: Record<string, unknown>, answer: unknown, tenants: readonly string[]) {
  /** Sent mutations with the busy flag at send time. */
  const sent: (IMutation & { readonly busy: unknown })[] = []
  return {
    sent,
    resource: {
      mutate: async (args: IMutation) => {
        sent.push({ ...args, busy: session.authSubmitting })
        return answer
      },
      me: async () => ({ output: { tenants: tenants.map((id) => ({ id })) } })
    }
  }
}

/** Node of a page document with the fields the structure checks read. */
type INode = {
  readonly id: string
  readonly bind?: Readonly<Record<string, unknown>>
  readonly on?: Readonly<Record<string, { readonly steps?: readonly unknown[] }>>
  readonly children?: readonly INode[]
}

/** Finds node `id` under `node`, depth first. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const found = findNode(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

/** Root node of console page `name`. */
function pageRoot(name: string): INode {
  return (
    JSON.parse(readComposed(new URL(`../metadata/pages/${name}.json`, import.meta.url))) as {
      readonly root: INode
    }
  ).root
}

describe('mailed links', () => {
  it('give the token of a reset or invitation link, and nothing for other paths', () => {
    expect(linkTokenOf('/reset/rst_9f3a')).toEqual({ field: 'resetToken', token: 'rst_9f3a' })
    expect(linkTokenOf('/invite/inv%2071')).toEqual({ field: 'inviteToken', token: 'inv 71' })
    expect(linkTokenOf('/login')).toBeUndefined()
    expect(linkTokenOf('/reset/')).toBeUndefined()
  })
})

describe('password reset', () => {
  it('asks for a reset email, shows that it was sent, and is busy while it runs', async () => {
    /** Session state. */
    const session: Record<string, unknown> = { locale: 'en', loginEmail: 'ann@example.com' }
    /** Catalog double. */
    const cat = catalog(session, { output: { ok: true } }, [])
    await runAuthForgot({
      stores: { session: store(session) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent).toEqual([
      {
        path: '/api/cmd/auth.requestPasswordReset',
        payload: { email: 'ann@example.com' },
        busy: true
      }
    ])
    expect(session.authSubmitting).toBe(false)
    expect(session.statusMessage).toBe(tConsole('en', 'auth.forgotSent'))
  })

  it('signs the user in after a successful reset', async () => {
    /** Session state. */
    const session: Record<string, unknown> = {
      locale: 'en',
      resetToken: 'rst_1',
      resetPassword: 'new-password-1'
    }
    /** Catalog double. */
    const cat = catalog(
      session,
      { output: { user: { id: 'u1', displayName: 'Ann', email: 'ann@example.com' } } },
      ['t1']
    )
    await runAuthReset({
      stores: { session: store(session) },
      resources: { catalog: cat.resource, account: cat.resource }
    })
    expect(cat.sent[0]?.busy).toBe(true)
    expect(session.authSubmitting).toBe(false)
    expect(session.userId).toBe('u1')
    expect(session.activeTenant).toBe('t1')
  })

  it('shows a rejected reset link on the token field', async () => {
    /** Session state. */
    const session: Record<string, unknown> = {
      locale: 'en',
      resetToken: 'rst_old',
      resetPassword: 'new-password-1'
    }
    /** Catalog double. */
    const cat = catalog(session, { error: { code: 'RESET_LINK_INVALID' } }, [])
    await runAuthReset({
      stores: { session: store(session) },
      resources: { catalog: cat.resource, account: cat.resource }
    })
    expect(String(session.resetTokenError)).not.toBe('')
    expect(session.userId).toBeUndefined()
  })
})

describe('invitation', () => {
  it('enters the organization joined', async () => {
    /** Session state. */
    const session: Record<string, unknown> = { locale: 'en', inviteToken: 'inv_1', userId: 'u1' }
    /** Catalog double. */
    const cat = catalog(session, { output: { tenant: { id: 'team-1', name: 'Team' } } }, [])
    await runAuthAcceptInvite({
      stores: { session: store(session) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent[0]?.busy).toBe(true)
    expect(session.authSubmitting).toBe(false)
    expect(session.activeTenant).toBe('team-1')
    expect(session.inviteToken).toBe('')
  })

  it('keeps the token for a visitor who must sign in first', async () => {
    /** Session state. */
    const session: Record<string, unknown> = { locale: 'en', inviteToken: 'inv_1' }
    /** Catalog double. */
    const cat = catalog(session, { error: { code: 'AUTH_REQUIRED' } }, [])
    await runAuthAcceptInvite({
      stores: { session: store(session) },
      resources: { catalog: cat.resource }
    })
    expect(session.inviteToken).toBe('inv_1')
    expect(session.pendingInvite).toBe('inv_1')
    expect(session.activeTenant).toBeUndefined()
  })

  it('sends a user with a pending invitation back to it after sign-in', () => {
    expect(signedInTarget({ pendingInvite: 'inv_1' }, ['t1'])).toBe('/invite/inv_1')
    // A token typed or failed on the invitation page is not a reason to come back to it.
    expect(signedInTarget({ inviteToken: 'inv_1' }, ['t1'])).toBe('/t/t1')
    expect(signedInTarget({}, ['t1', 't2'])).toBe('/select-tenant')
    expect(signedInTarget({}, ['t1'])).toBe('/t/t1')
  })
})

describe('sign-up from an invitation', () => {
  it('creates no organization of its own and returns to the invitation', async () => {
    /** Session state of a guest who opened an invitation first. */
    const session: Record<string, unknown> = {
      locale: 'en',
      pendingInvite: 'inv_1',
      signupEmail: 'bob@example.com',
      signupName: 'Bob',
      signupPassword: 'password-123'
    }
    /** Catalog double. */
    const cat = catalog(session, { output: { user: { id: 'u2', displayName: 'Bob' } } }, [])
    await runAuthSignup({
      stores: { session: store(session) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent.map((m) => m.path)).toEqual(['/api/cmd/auth.signup'])
    expect(session.userId).toBe('u2')
  })
})

describe('sign-out', () => {
  it('forgets link tokens, so the next account is not sent to them', async () => {
    /** Session state with tokens from links. */
    const session: Record<string, unknown> = {
      pendingInvite: 'inv_1',
      inviteToken: 'inv_1',
      resetToken: 'rst_1'
    }
    await runAuthLogout({
      stores: { session: store(session) },
      resources: { catalog: { logout: async () => ({}) } }
    })
    expect([session.pendingInvite, session.inviteToken, session.resetToken]).toEqual(['', '', ''])
  })
})

describe('auth page structure', () => {
  it('styles and names the reset email form like the other auth forms', () => {
    /** Reset email form. */
    const form = findNode(pageRoot('forgot-reset'), 'forgot-request-form') as INode & {
      readonly className?: string
      readonly aria?: { readonly role?: string }
    }
    expect(form.className).toBe('auth-veil-form')
    expect(form.aria?.role).toBe('form')
  })

  it('gives the mailed reset link a page of its own', () => {
    /** Reset link page document. */
    const page = JSON.parse(
      readComposed(new URL('../metadata/pages/reset-link.json', import.meta.url))
    ) as { readonly route: string }
    expect(page.route).toBe('/reset/:token')
  })

  it('hides the organization name on sign-up from an invitation', () => {
    expect(
      (findNode(pageRoot('signup'), 'signup-org-name') as INode & { readonly when?: unknown })?.when
    ).toEqual({ $not: { store: 'session', select: 'pendingInvite' } })
  })

  it('asks for the reset email in its own step and shows each field error', () => {
    /** Reset page root. */
    const root = pageRoot('forgot-reset')
    expect(findNode(root, 'forgot-request-form')?.on?.submit?.steps).toEqual([
      { effect: 'auth-forgot' }
    ])
    expect(findNode(root, 'forgot-email')?.bind?.error).toEqual({
      store: 'session',
      select: 'loginEmailError'
    })
    expect(findNode(root, 'forgot-token')?.bind?.error).toEqual({
      store: 'session',
      select: 'resetTokenError'
    })
    expect(findNode(root, 'forgot-new-password')?.bind?.error).toEqual({
      store: 'session',
      select: 'resetPasswordError'
    })
    expect(findNode(root, 'forgot-sent-message')?.bind?.text).toEqual({
      store: 'session',
      select: 'statusMessage'
    })
  })

  it('shows the invitation token error on its field', () => {
    expect(findNode(pageRoot('invite-accept'), 'invite-token')?.bind?.error).toEqual({
      store: 'session',
      select: 'inviteTokenError'
    })
  })
})
