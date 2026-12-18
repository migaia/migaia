/**
 * The profile page manages the signed-in account:
 *
 * - The display name, email address, password and default organization change from the page, each
 *   with the request the service contract names; a request the page can already tell is wrong
 *   (empty name, short or unconfirmed password) is not sent and says why;
 * - Sessions and personal tokens are listed; revoking one, or every other session, asks first and
 *   then sends the revoke;
 * - Every password check uses the contract's minimum length, so the page never accepts a password the
 *   service refuses.
 */
import { PASSWORD_MIN_LENGTH } from '@migaia/part-contract/commands'
import { afterEach, describe, expect, it } from 'vitest'
import { computeAccountView } from '../metadata/derives/account-view.ts'
import { runAccountSubmit } from '../metadata/effects/account-submit.ts'
import { runAuthReset } from '../metadata/effects/auth-reset.ts'
import { runAuthSignup } from '../metadata/effects/auth-signup.ts'
import { runConfirmRun } from '../metadata/effects/confirm-run.ts'
import { ConfirmKind } from '../metadata/helpers/confirm-kind.ts'
import { fetchPersonalTokens, fetchSessions } from '../metadata/resources/account.ts'
import { isSessionLoss } from '../metadata/helpers/request-session.ts'
import { runCatalogMutation } from '../metadata/resources/catalog.ts'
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

/** `auth.me` answer of user `u1` (version 3) in organizations `acme` and `beta`. */
const ME = {
  output: {
    user: { id: 'u1', email: 'lin@x.io', displayName: 'Lin', version: 3 },
    tenants: [
      { id: 'acme', name: 'Acme', role: 'owner' },
      { id: 'beta', name: 'Beta', role: 'member' }
    ],
    defaultTenant: 'acme'
  }
}

/** Runs one account action with `forms`; returns what was sent and the stores. */
async function submit(action: string, forms: Record<string, unknown>, answer: unknown = {}) {
  /** Session state. */
  const session: Record<string, unknown> = { locale: 'en', errorMessage: '' }
  /** Sent mutations. */
  const sent: IMutation[] = []
  await runAccountSubmit({
    detail: { action },
    stores: { session: store(session), forms: store(forms), catalog: store({ me: ME }) },
    resources: {
      catalog: {
        mutate: async (args: IMutation) => {
          sent.push(args)
          return answer
        }
      }
    }
  })
  return { sent, session, forms }
}

describe('account forms', () => {
  it('saves the display name with the version it was read at', async () => {
    /** Run with an edited name. */
    const run = await submit('saveProfile', { profileName: '  Lin Wei ' })
    expect(run.sent).toEqual([
      {
        path: '/api/cmd/auth.updateProfile',
        payload: { displayName: 'Lin Wei', expectedVersion: 3 }
      }
    ])
    expect(run.forms.profileName).toBeNull()
    expect(run.forms.accountError).toBe('')
    expect(run.session.statusMessage).toBe(tConsole('en', 'account.profileSaved'))
  })

  it('refuses an empty display name without sending', async () => {
    /** Run with a blank name. */
    const run = await submit('saveProfile', { profileName: '   ' })
    expect(run.sent).toEqual([])
    expect(run.forms.accountError).toBe(tConsole('en', 'account.errNameRequired'))
    expect(run.forms.accountErrorFor).toBe('saveProfile')
    // The refusal shows inside its form, not in the page banner far above it.
    expect(run.session.errorMessage).toBe('')
  })

  it('requests an email change with the current password, then clears both fields', async () => {
    /** Run with a new address. */
    const run = await submit('changeEmail', {
      newEmail: ' new@x.io ',
      emailPassword: 'secret-pass-1'
    })
    expect(run.sent).toEqual([
      {
        path: '/api/cmd/auth.requestEmailChange',
        payload: { newEmail: 'new@x.io', currentPassword: 'secret-pass-1' }
      }
    ])
    expect([run.forms.newEmail, run.forms.emailPassword]).toEqual(['', ''])
  })

  it('changes the password only when the new one is long enough and confirmed', async () => {
    /** Too short. */
    const short = await submit('changePassword', {
      currentPassword: 'old-password-1',
      newPassword: 'x'.repeat(PASSWORD_MIN_LENGTH - 1),
      confirmPassword: 'x'.repeat(PASSWORD_MIN_LENGTH - 1)
    })
    expect(short.sent).toEqual([])
    expect(short.forms.accountError).toContain(String(PASSWORD_MIN_LENGTH))
    /** Not confirmed. */
    const mismatch = await submit('changePassword', {
      currentPassword: 'old-password-1',
      newPassword: 'new-password-1',
      confirmPassword: 'new-password-2'
    })
    expect(mismatch.sent).toEqual([])
    expect(mismatch.forms.accountError).toBe(tConsole('en', 'account.errPasswordMismatch'))
    /** Valid. */
    const ok = await submit('changePassword', {
      currentPassword: 'old-password-1',
      newPassword: 'new-password-1',
      confirmPassword: 'new-password-1'
    })
    expect(ok.sent).toEqual([
      {
        path: '/api/cmd/auth.changePassword',
        payload: { currentPassword: 'old-password-1', newPassword: 'new-password-1' }
      }
    ])
    expect([ok.forms.currentPassword, ok.forms.newPassword, ok.forms.confirmPassword]).toEqual([
      '',
      '',
      ''
    ])
  })

  it('says the current password is wrong and keeps the fields', async () => {
    /** Run refused for a wrong current password. */
    const run = await submit(
      'changePassword',
      {
        currentPassword: 'wrong-pass-1',
        newPassword: 'new-password-1',
        confirmPassword: 'new-password-1'
      },
      { ok: false, status: 401, error: { code: 'CREDENTIALS_INVALID', message: 'no' } }
    )
    expect(run.forms.accountError).toBe(tConsole('en', 'account.errWrongPassword'))
    expect(run.forms.accountErrorFor).toBe('changePassword')
    expect(run.forms.newPassword).toBe('new-password-1')
  })

  it('shows the saved default organization again when the choice is refused', async () => {
    /** Run refused by the service. */
    const run = await submit(
      'setDefaultTenant',
      { defaultTenant: 'beta' },
      {
        ok: false,
        status: 403,
        error: { code: 'AUTH_FORBIDDEN', message: 'no' }
      }
    )
    expect(run.forms.defaultTenant).toBe('')
    expect(run.forms.accountErrorFor).toBe('setDefaultTenant')
  })

  it('sets the default organization chosen', async () => {
    /** Run choosing `beta`. */
    const run = await submit('setDefaultTenant', { defaultTenant: 'beta' })
    expect(run.sent).toEqual([
      { path: '/api/cmd/auth.setDefaultTenant', payload: { tenant: 'beta' } }
    ])
  })
})

describe('account revokes', () => {
  it('revokes a session, every other session, or a token after the confirm', async () => {
    /** Requests per confirm kind. */
    const sent: IMutation[] = []
    /** Form values: the secret of token `tok1`, issued earlier on the page. */
    const forms: Record<string, unknown> = { createdToken: 'pat_secret', createdTokenId: 'tok1' }
    for (const [kind, target] of [
      [ConfirmKind.revokeSession, '0123456789abcdef'],
      [ConfirmKind.revokeOtherSessions, ''],
      [ConfirmKind.revokeToken, 'tok1']
    ] as const) {
      await runConfirmRun({
        stores: {
          session: store({ locale: 'en', activeTenant: 'acme' }),
          ui: store({ confirmKind: kind, confirmTarget: target, confirmOpen: true }),
          forms: store(forms),
          catalog: store({})
        },
        resources: {
          catalog: {
            mutate: async (args: IMutation) => {
              sent.push(args)
              return {}
            }
          },
          governance: { governance: async () => [] }
        }
      })
    }
    expect(sent).toEqual([
      { path: '/api/cmd/auth.revokeSession', payload: { publicId: '0123456789abcdef' } },
      { path: '/api/cmd/auth.revokeOtherSessions', payload: {} },
      { path: '/api/t/acme/cmd/auth.revokePersonalToken', payload: { id: 'tok1' } }
    ])
    // A revoked token's secret no longer works, so the page stops showing it.
    expect(forms.createdToken).toBe('')
  })

  it('keeps showing a new secret when another token is revoked', async () => {
    /** Form values: the secret of token `tok2`, just issued. */
    const forms: Record<string, unknown> = { createdToken: 'pat_new', createdTokenId: 'tok2' }
    await runConfirmRun({
      stores: {
        session: store({ locale: 'en', activeTenant: 'acme' }),
        ui: store({
          confirmKind: ConfirmKind.revokeToken,
          confirmTarget: 'tok1',
          confirmOpen: true
        }),
        forms: store(forms),
        catalog: store({})
      },
      resources: {
        catalog: { mutate: async () => ({}) },
        governance: { governance: async () => [] }
      }
    })
    expect(forms.createdToken).toBe('pat_new')
  })
})

describe('account view', () => {
  it('lists sessions and tokens, with the current session not revocable', () => {
    /** View over loaded account data. */
    const view = computeAccountView({
      session: { locale: 'en' },
      forms: { profileName: null, defaultTenant: '' },
      catalog: {
        me: ME,
        sessions: [
          {
            publicId: 'aaaaaaaaaaaaaaaa',
            app: 'console',
            device: 'Safari',
            lastUsedSecondsAgo: 5,
            current: true
          },
          {
            publicId: 'bbbbbbbbbbbbbbbb',
            app: 'editor',
            device: 'Chrome',
            lastUsedSecondsAgo: 7200,
            current: false
          }
        ],
        personalTokens: [
          {
            id: 'tok1',
            label: 'ci',
            access: 'write',
            createdAt: '2026-12-01T00:00:00.000Z',
            expiresInSeconds: 86400
          }
        ]
      }
    })
    expect(view.profileName).toBe('Lin')
    expect(view.email).toBe('lin@x.io')
    expect(view.defaultTenant).toBe('acme')
    expect(view.tenantOptions.map((o) => o.value)).toEqual(['acme', 'beta'])
    expect(view.sessionRows.map((r) => [r.publicId, r.canRevoke])).toEqual([
      ['aaaaaaaaaaaaaaaa', false],
      ['bbbbbbbbbbbbbbbb', true]
    ])
    expect(view.hasOtherSessions).toBe(true)
    expect(view.tokenRows.map((r) => [r.id, r.label])).toEqual([['tok1', 'ci']])
    expect(view.hasTokens).toBe(true)
  })

  it('lists this browser first and names a session by when it was last used', () => {
    /** View where the current session comes second from the service. */
    const view = computeAccountView({
      session: { locale: 'en' },
      forms: {},
      catalog: {
        me: ME,
        sessions: [
          { publicId: 'old', app: 'editor', device: '', lastUsedSecondsAgo: 30, current: false },
          { publicId: 'me', app: 'console', device: '', lastUsedSecondsAgo: 0, current: true }
        ]
      }
    })
    expect(view.sessionRows.map((r) => r.publicId)).toEqual(['me', 'old'])
    expect(view.sessionRows[1]?.revokeName).toBe(
      `${tConsole('en', 'account.appEditor')} (${view.sessionRows[1]?.detail})`
    )
  })

  it('shows a refusal only in the form it belongs to', () => {
    /** View after the password form was refused. */
    const view = computeAccountView({
      session: { locale: 'en' },
      forms: { accountError: 'no', accountErrorFor: 'changePassword' },
      catalog: { me: ME }
    })
    expect([
      view.errorSaveProfile,
      view.errorChangeEmail,
      view.errorChangePassword,
      view.errorSetDefaultTenant
    ]).toEqual(['', '', 'no', ''])
  })
})

/** Original `location` restored after each test. */
const originalLocation = globalThis.location
/** Original `fetch` restored after each test. */
const originalFetch = globalThis.fetch

afterEach(() => {
  Object.defineProperty(globalThis, 'location', { value: originalLocation, configurable: true })
  globalThis.fetch = originalFetch
})

/** Puts the browser on `pathname` and records the requests `fetch` gets. */
function browserAt(pathname: string): { readonly url: string; readonly body: unknown }[] {
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { pathname, search: '' }
  })
  /** Requests sent. */
  const requests: { readonly url: string; readonly body: unknown }[] = []
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    requests.push({ url, body: init?.body === undefined ? undefined : JSON.parse(init.body) })
    return new Response(JSON.stringify({ output: { items: [{ id: 'x' }] } }), { status: 200 })
  }) as typeof fetch
  return requests
}

describe('session names', () => {
  it('names a session by browser, system and app instead of the raw user agent', () => {
    /** View over two sessions with browser user agents and one with an unknown agent. */
    const view = computeAccountView({
      session: { locale: 'en' },
      forms: {},
      catalog: {
        me: ME,
        sessions: [
          {
            publicId: 'a',
            app: 'console',
            device:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
          },
          {
            publicId: 'b',
            app: 'editor',
            device:
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0'
          },
          { publicId: 'c', app: 'console', device: '' }
        ]
      }
    })
    expect(view.sessionRows.map((r) => r.name)).toEqual([
      'Chrome · macOS · ' + tConsole('en', 'account.appConsole'),
      'Edge · Windows · ' + tConsole('en', 'account.appEditor'),
      tConsole('en', 'account.appConsole')
    ])
  })
})

describe('account reads and writes', () => {
  it('reads sessions and tokens on the profile page only', async () => {
    /** Requests on the profile page. */
    const onProfile = browserAt('/me')
    expect(await fetchSessions()).toEqual([{ id: 'x' }])
    expect(onProfile.map((r) => r.url)).toEqual(['/api/cmd/auth.listSessions'])
    /** Requests elsewhere. */
    const elsewhere = browserAt('/t/acme')
    expect(await fetchSessions()).toEqual([])
    expect(await fetchPersonalTokens()).toEqual([])
    expect(elsewhere).toEqual([])
  })

  it('sends account writes with an idempotency key', async () => {
    /** Requests sent. */
    const requests = browserAt('/me')
    await runCatalogMutation({
      path: '/api/cmd/auth.changePassword',
      payload: { newPassword: 'x' }
    })
    /** Body of the request. */
    const body = requests[0]?.body as { input: { idempotencyKey?: unknown } } | undefined
    expect(typeof body?.input.idempotencyKey).toBe('string')
  })
})

describe('session loss', () => {
  it('a wrong current password keeps the user signed in; a lost session does not', () => {
    expect(isSessionLoss('/api/cmd/auth.changePassword', 'CREDENTIALS_INVALID')).toBe(false)
    expect(isSessionLoss('/api/cmd/auth.requestEmailChange', 'CREDENTIALS_INVALID')).toBe(false)
    expect(isSessionLoss('/api/t/acme/cmd/org.members', 'AUTH_REQUIRED')).toBe(true)
    expect(isSessionLoss('/api/t/acme/cmd/org.members', 'HTTP_401')).toBe(true)
    expect(isSessionLoss('/api/cmd/auth.login', 'AUTH_REQUIRED')).toBe(false)
  })
})

describe('password length', () => {
  it('signup and reset accept no password the service would refuse', async () => {
    /** One character short of the contract minimum. */
    const short = 'x'.repeat(PASSWORD_MIN_LENGTH - 1)
    /** Sent mutations. */
    const sent: IMutation[] = []
    /** Catalog double. */
    const catalog = {
      mutate: async (args: IMutation) => {
        sent.push(args)
        return {}
      },
      me: async () => ({ output: { tenants: [] } })
    }
    /** Signup session. */
    const signup: Record<string, unknown> = {
      locale: 'en',
      signupEmail: 'a@x.io',
      signupName: 'A',
      signupOrgName: 'A',
      signupPassword: short
    }
    await runAuthSignup({ stores: { session: store(signup) }, resources: { catalog } } as never)
    /** Reset session. */
    const reset: Record<string, unknown> = { locale: 'en', resetToken: 't', resetPassword: short }
    await runAuthReset({
      stores: { session: store(reset) },
      resources: { catalog, account: catalog }
    } as never)
    expect(sent).toEqual([])
    expect(String(signup.signupPasswordError)).toContain(String(PASSWORD_MIN_LENGTH))
    expect(String(reset.resetPasswordError)).toContain(String(PASSWORD_MIN_LENGTH))
  })

  it('the profile page wires each account form', () => {
    /** Profile page source. */
    const page = readComposed(new URL('../metadata/pages/profile-outbox.json', import.meta.url))
    for (const action of ['saveProfile', 'changeEmail', 'changePassword', 'setDefaultTenant']) {
      expect(page).toContain(`"action": "${action}"`)
    }
    for (const kind of ['revokeSession', 'revokeOtherSessions', 'revokeToken']) {
      expect(page).toContain(`"kind": "${kind}"`)
    }
  })
})
