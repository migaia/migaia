import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, CONSOLE, Harness, key, PASSWORD } from './harness.ts'

/** Harnesses to close. */
const open: Harness[] = []

afterEach(async () => {
  for (const harness of open.splice(0)) await harness.close()
})

/** Opens a harness and tracks it. */
async function harness(options?: Parameters<typeof Harness.open>[0]): Promise<Harness> {
  const opened = await Harness.open(options)
  open.push(opened)
  return opened
}

/** Response body without the request-specific parts (bodies carry no request id). */
function same(a: { status: number; text: string }, b: { status: number; text: string }): void {
  expect(a.status).toBe(b.status)
  expect(a.text).toBe(b.text)
}

describe('sign-up and the shadow tenant', () => {
  it('stores one user principal, the email index and a session; the user owns its personal tenant', async () => {
    const h = await harness()
    const answer = await h.call('auth.signup', {
      email: 'A@Example.com',
      displayName: 'Ann',
      password: PASSWORD
    })
    expect(answer.status).toBe(200)
    const session = answer.headers.get('part-session-set') as string
    expect(session).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(answer.text).not.toContain(session)
    expect(answer.headers.get('part-session-max-age')).toBe('604800')
    const user = answer.body.output.user
    expect(user.id).toMatch(/^[a-z][a-z0-9]{19}$/)
    expect((await h.store.kv.scan('id/principal/')).map((entry) => entry.key)).toEqual([
      `id/principal/user/${user.id}`
    ])
    expect(await h.store.kv.scan('id/principal/org/')).toEqual([])
    expect(await h.store.kv.scan(`t/${user.id}/member/`)).toEqual([])
    const emailKeys = (await h.store.kv.scan('id/email/')).map((entry) => entry.key)
    expect(emailKeys).toHaveLength(1)
    expect(emailKeys[0]).not.toContain('example')
    const me = await h.call('auth.me', {}, { session })
    expect(me.body.output.tenants).toEqual([
      { id: user.id, name: 'Ann 的空间', role: 'owner', personal: true, can: { admin: true } }
    ])
    // No default tenant was chosen, so none is reported (the client falls back on its own).
    expect(me.body.output).not.toHaveProperty('defaultTenant')
    const workspace = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'Shop' },
      { session, tenant: user.id }
    )
    expect(workspace.status).toBe(200)
    // Signing out and in again keeps the same user id (local state partitions on it).
    await h.call('auth.logout', { idempotencyKey: key() }, { session })
    const again = await h.call('auth.login', { email: 'a@example.com', password: PASSWORD })
    expect(again.body.output.user.id).toBe(user.id)
  })

  it('normalizes emails, enforces password lengths and stores argon2id hashes', async () => {
    const h = await harness()
    await h.signup('a@x.io')
    expect(
      codeOf(await h.call('auth.signup', { email: 'A@X.IO', displayName: 'B', password: PASSWORD }))
    ).toBe('EMAIL_TAKEN')
    const bad = await h.call('auth.signup', { email: 'a@@x', displayName: 'B', password: PASSWORD })
    expect(codeOf(bad)).toBe('COMMAND_INPUT_INVALID')
    expect(bad.body.issues[0].path).toBe('email')
    const long = await h.call('auth.signup', {
      email: `${'a'.repeat(250)}@x.io`,
      displayName: 'B',
      password: PASSWORD
    })
    expect(codeOf(long)).toBe('COMMAND_INPUT_INVALID')
    for (const password of ['a'.repeat(9), 'a'.repeat(257)]) {
      const answer = await h.call('auth.signup', { email: 'c@x.io', displayName: 'C', password })
      expect(codeOf(answer)).toBe('COMMAND_INPUT_INVALID')
      expect(answer.body.issues[0].path).toBe('password')
    }
    const [principal] = await h.store.kv.scan<{ passwordHash: string; id: string }>(
      'id/principal/user/'
    )
    expect(principal?.value.passwordHash.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true)
    expect(principal?.value.passwordHash).not.toContain(PASSWORD)
    // Old parameters are upgraded on the next successful sign-in.
    const weak = await Bun.password.hash(PASSWORD, {
      algorithm: 'argon2id',
      memoryCost: 8192,
      timeCost: 2
    })
    await h.store.kv.put(principal!.key, { ...principal!.value, passwordHash: weak })
    expect((await h.call('auth.login', { email: 'a@x.io', password: PASSWORD })).status).toBe(200)
    expect(
      (await h.store.kv.json<{ passwordHash: string }>(principal!.key))?.passwordHash
    ).toContain('m=19456')
  })

  it('serializes concurrent sign-ups of one email: exactly one account', async () => {
    const h = await harness()
    const answers = await Promise.all(
      Array.from({ length: 10 }, () =>
        h.call('auth.signup', { email: 'race@x.io', displayName: 'R', password: PASSWORD })
      )
    )
    expect(answers.filter((answer) => answer.status === 200)).toHaveLength(1)
    expect(answers.filter((answer) => codeOf(answer) === 'EMAIL_TAKEN')).toHaveLength(4)
    expect(answers.filter((answer) => codeOf(answer) === 'RATE_LIMITED')).toHaveLength(5)
    expect(await h.store.kv.scan('id/principal/user/')).toHaveLength(1)
  })
})

describe('sign-in, lockout and sessions', () => {
  it('answers unknown emails and wrong passwords alike, locks both after five failures', async () => {
    const h = await harness()
    await h.signup('known@x.io')
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const known = await h.call('auth.login', { email: 'known@x.io', password: 'wrong password!' })
      const unknown = await h.call('auth.login', {
        email: 'nobody@x.io',
        password: 'wrong password!'
      })
      expect(codeOf(known)).toBe('CREDENTIALS_INVALID')
      same(known, unknown)
    }
    const fifthKnown = await h.call('auth.login', {
      email: 'known@x.io',
      password: 'wrong password!'
    })
    const fifthUnknown = await h.call('auth.login', {
      email: 'nobody@x.io',
      password: 'wrong password!'
    })
    same(fifthKnown, fifthUnknown)
    const locked = await h.call('auth.login', { email: 'known@x.io', password: PASSWORD })
    const lockedUnknown = await h.call('auth.login', { email: 'nobody@x.io', password: PASSWORD })
    expect(codeOf(locked)).toBe('LOGIN_LOCKED')
    same(locked, lockedUnknown)
    expect(locked.body.retryAfterSeconds).toBe(900)
    expect(locked.headers.get('retry-after')).toBe('900')
    h.advance(15 * 60000)
    expect((await h.call('auth.login', { email: 'known@x.io', password: PASSWORD })).status).toBe(
      200
    )
  })

  it('counts concurrent failures without losing any', async () => {
    const h = await harness()
    await Promise.all(
      Array.from({ length: 4 }, () =>
        h.call('auth.login', { email: 'c@x.io', password: 'wrong password!' })
      )
    )
    const counter = (await h.store.kv.scan<{ count: number }>('id/login-fail/'))[0]
    expect(counter?.value.count).toBe(4)
  })

  it('slides console sessions at most hourly and expires them after seven idle days', async () => {
    const h = await harness()
    const { session } = await h.signup('s@x.io')
    const [stored] = await h.store.kv.scan<{ expiresAt: string }>('id/session/')
    expect(stored?.key).not.toContain(session)
    h.advance(30 * 60000)
    const early = await h.call('auth.me', {}, { session })
    expect(early.headers.get('part-session-max-age')).toBeNull()
    h.advance(2 * 3600000)
    const slid = await h.call('auth.me', {}, { session })
    expect(slid.headers.get('part-session-max-age')).toBe('604800')
    h.advance(7 * 86400000 + 1000)
    const expired = await h.call('auth.me', {}, { session })
    expect(codeOf(expired)).toBe('AUTH_REQUIRED')
    expect(expired.headers.get('part-session-clear')).toBe('1')
    expect(await h.store.kv.scan('id/session/')).toEqual([])
  })

  it('logout ends the session (and is idempotent for the caller)', async () => {
    const h = await harness()
    const { session } = await h.signup('l@x.io')
    const other = (await h.call('auth.login', { email: 'l@x.io', password: PASSWORD })).headers.get(
      'part-session-set'
    ) as string
    const out = await h.call('auth.logout', { idempotencyKey: key() }, { session })
    expect(out.headers.get('part-session-clear')).toBe('1')
    expect(codeOf(await h.call('auth.me', {}, { session }))).toBe('AUTH_REQUIRED')
    expect((await h.call('auth.me', {}, { session: other })).status).toBe(200)
  })
})

describe('password reset', () => {
  it('answers alike for every email, mails once a minute and resets with a new session', async () => {
    const h = await harness()
    const { session } = await h.signup('r@x.io')
    const token = await h.call(
      'auth.createPersonalToken',
      { label: 'cli', access: 'read', expiresInDays: 1 },
      { session, tenant: (await h.call('auth.me', {}, { session })).body.output.user.id }
    )
    const first = await h.call('auth.requestPasswordReset', { email: 'r@x.io' })
    const unknown = await h.call('auth.requestPasswordReset', { email: 'nobody@x.io' })
    const repeat = await h.call('auth.requestPasswordReset', { email: 'r@x.io' })
    same(first, unknown)
    same(first, repeat)
    let mails = await h.outbox()
    expect(mails).toHaveLength(1)
    expect(mails[0]?.link?.startsWith(`${CONSOLE}/#/reset/`)).toBe(true)
    h.advance(61000)
    await h.call('auth.requestPasswordReset', { email: 'r@x.io' })
    mails = await h.outbox()
    const oldToken = mails[0]?.link?.split('/#/reset/')[1] as string
    const newToken = mails[1]?.link?.split('/#/reset/')[1] as string
    expect(
      codeOf(await h.call('auth.resetPassword', { token: oldToken, password: 'new password 123' }))
    ).toBe('RESET_LINK_INVALID')
    const reset = await h.call('auth.resetPassword', {
      token: newToken,
      password: 'new password 123'
    })
    expect(reset.status).toBe(200)
    const fresh = reset.headers.get('part-session-set') as string
    expect((await h.call('auth.me', {}, { session: fresh })).status).toBe(200)
    expect(codeOf(await h.call('auth.me', {}, { session }))).toBe('AUTH_REQUIRED')
    expect(codeOf(await h.call('auth.me', {}, { bearer: token.body.output.token }))).toBe(
      'AUTH_REQUIRED'
    )
    expect(codeOf(await h.call('auth.login', { email: 'r@x.io', password: PASSWORD }))).toBe(
      'CREDENTIALS_INVALID'
    )
    expect(
      (await h.call('auth.login', { email: 'r@x.io', password: 'new password 123' })).status
    ).toBe(200)
    same(
      await h.call('auth.resetPassword', { token: newToken, password: 'new password 123' }),
      await h.call('auth.resetPassword', { token: 'x'.repeat(43), password: 'new password 123' })
    )
  })

  it('expires reset links after the configured lifetime', async () => {
    const h = await harness()
    await h.signup('e@x.io')
    await h.call('auth.requestPasswordReset', { email: 'e@x.io' })
    const token = (await h.outbox())[0]?.link?.split('/#/reset/')[1] as string
    h.advance(31 * 60000)
    expect(
      codeOf(await h.call('auth.resetPassword', { token, password: 'new password 123' }))
    ).toBe('RESET_LINK_INVALID')
  })
})
