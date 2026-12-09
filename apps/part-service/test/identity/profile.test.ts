import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { SIGNUP_LIMIT_MAX_KEYS } from '../../src/identity/limits.ts'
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

/** A tiny PNG-typed payload. */
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])

describe('profile and avatar', () => {
  it('uploads, sets and prunes avatars; refuses foreign or invalid uploads', async () => {
    const h = await harness()
    const { id, session } = await h.signup('a@x.io', 'A')
    const other = await h.signup('b@x.io', 'B')
    const hash = await hashBytes(PNG)
    const upload = (
      bytes: Uint8Array,
      type: string,
      hashText = hash,
      s = session,
      origin: string | null = CONSOLE
    ) =>
      h.request('PUT', `/me/avatar/${hashText}`, bytes, {
        session: s,
        origin,
        headers: { 'content-type': type }
      })
    expect((await upload(PNG, 'image/png')).status).toBe(200)
    expect((await upload(PNG, 'image/gif')).body.error?.code).toBe('AVATAR_INVALID')
    expect((await upload(PNG, 'image/png', 'sha256-wrong')).body.error?.code).toBe('AVATAR_INVALID')
    expect(
      (
        await upload(
          new Uint8Array(2 * 1024 * 1024),
          'image/png',
          await hashBytes(new Uint8Array(2 * 1024 * 1024))
        )
      ).body.error?.code
    ).toBe('AVATAR_INVALID')
    expect(
      (await upload(PNG, 'image/png', hash, session, 'http://evil.test')).body.error?.code
    ).toBe('ORIGIN_REJECTED')
    const updated = await h.call(
      'auth.updateProfile',
      { idempotencyKey: key(), expectedVersion: 1, displayName: '新名', avatar: `asset:${hash}` },
      { session }
    )
    expect(updated.body.output.user).toMatchObject({ displayName: '新名', avatar: `asset:${hash}` })
    expect(
      codeOf(
        await h.call(
          'auth.updateProfile',
          { idempotencyKey: key(), expectedVersion: 1, displayName: 'x' },
          { session }
        )
      )
    ).toBe('VERSION_CONFLICT')
    expect(
      codeOf(
        await h.call(
          'auth.updateProfile',
          { idempotencyKey: key(), expectedVersion: 1, avatar: `asset:${hash}` },
          { session: other.session }
        )
      )
    ).toBe('AVATAR_INVALID')
    const second = new Uint8Array([137, 80, 78, 71, 9, 9])
    const secondHash = await hashBytes(second)
    await upload(second, 'image/png', secondHash)
    await h.call(
      'auth.updateProfile',
      { idempotencyKey: key(), expectedVersion: 2, avatar: `asset:${secondHash}` },
      { session }
    )
    expect(await h.store.kv.bytes(`id/avatar/${id}/${hash}`)).toBeNull()
    expect(
      (await h.request('GET', `/avatars/${id}/${secondHash}`, undefined, { origin: null })).body
        .error?.code
    ).toBe('AUTH_REQUIRED')
    const read = await h.request('GET', `/avatars/${id}/${secondHash}`, undefined, {
      session: other.session,
      origin: null
    })
    expect(read.status).toBe(200)
  })
})

describe('email change, password change and sessions', () => {
  it('changes the email through the confirmation link and refuses taken or dead links', async () => {
    const h = await harness({ resetTtlMs: 2000 })
    const { session } = await h.signup('old@x.io', 'O')
    await h.signup('taken@x.io', 'T')
    expect(
      codeOf(
        await h.call(
          'auth.requestEmailChange',
          { idempotencyKey: key(), newEmail: 'new@x.io', currentPassword: 'wrong password!' },
          { session }
        )
      )
    ).toBe('CREDENTIALS_INVALID')
    const taken = await h.call(
      'auth.requestEmailChange',
      { idempotencyKey: key(), newEmail: 'taken@x.io', currentPassword: PASSWORD },
      { session }
    )
    const signupTaken = await h.call('auth.signup', {
      email: 'taken@x.io',
      displayName: 'X',
      password: PASSWORD
    })
    expect(taken.text).toBe(signupTaken.text)
    expect(
      (
        await h.call(
          'auth.requestEmailChange',
          { idempotencyKey: key(), newEmail: 'new@x.io', currentPassword: PASSWORD },
          { session }
        )
      ).status
    ).toBe(200)
    const mails = await h.outbox()
    const confirm = mails.find((mail) => mail.kind === 'emailChange')
    const notice = mails.find((mail) => mail.kind === 'emailChangeNotice')
    expect(confirm?.to).toBe('new@x.io')
    expect(confirm?.link?.startsWith(`${CONSOLE}/email/`)).toBe(true)
    expect(notice?.to).toBe('old@x.io')
    expect(notice?.link).toBeUndefined()
    const token = confirm?.link?.split('/email/')[1] as string
    expect(codeOf(await h.call('auth.login', { email: 'new@x.io', password: PASSWORD }))).toBe(
      'CREDENTIALS_INVALID'
    )
    const confirmed = await h.call('auth.confirmEmailChange', { token }, { origin: CONSOLE })
    expect(confirmed.body.output).toEqual({ email: 'new@x.io' })
    expect((await h.call('auth.login', { email: 'new@x.io', password: PASSWORD })).status).toBe(200)
    expect(codeOf(await h.call('auth.login', { email: 'old@x.io', password: PASSWORD }))).toBe(
      'CREDENTIALS_INVALID'
    )
    expect((await h.call('auth.me', {}, { session })).status).toBe(200)
    expect(codeOf(await h.call('auth.confirmEmailChange', { token }))).toBe(
      'EMAIL_CHANGE_LINK_INVALID'
    )
    // Expired link.
    await h.call(
      'auth.requestEmailChange',
      { idempotencyKey: key(), newEmail: 'later@x.io', currentPassword: PASSWORD },
      { session }
    )
    const late = (await h.outbox())
      .filter((mail) => mail.kind === 'emailChange')
      .at(-1)
      ?.link?.split('/email/')[1] as string
    h.advance(3000)
    expect(codeOf(await h.call('auth.confirmEmailChange', { token: late }))).toBe(
      'EMAIL_CHANGE_LINK_INVALID'
    )
    // Taken between request and confirmation.
    await h.call(
      'auth.requestEmailChange',
      { idempotencyKey: key(), newEmail: 'race@x.io', currentPassword: PASSWORD },
      { session }
    )
    const race = (await h.outbox())
      .filter((mail) => mail.kind === 'emailChange')
      .at(-1)
      ?.link?.split('/email/')[1] as string
    await h.signup('race@x.io', 'R')
    expect(codeOf(await h.call('auth.confirmEmailChange', { token: race }))).toBe('EMAIL_TAKEN')
    // Origin rule for this public command.
    expect(
      codeOf(
        await h.call('auth.confirmEmailChange', { token: race }, { origin: 'http://evil.test' })
      )
    ).toBe('ORIGIN_REJECTED')
  })

  it('changes the password and ends other sessions, keeping the current one and personal tokens', async () => {
    const h = await harness()
    const current = await h.signup('p@x.io', 'P')
    const other = (await h.call('auth.login', { email: 'p@x.io', password: PASSWORD })).headers.get(
      'ts-session-set'
    ) as string
    const pat = await h.call(
      'auth.createPersonalToken',
      { label: 'cli', access: 'read', expiresInDays: 1 },
      { session: current.session, tenant: current.id }
    )
    expect(
      codeOf(
        await h.call(
          'auth.changePassword',
          {
            idempotencyKey: key(),
            currentPassword: 'wrong password!',
            newPassword: 'another password'
          },
          { session: current.session }
        )
      )
    ).toBe('CREDENTIALS_INVALID')
    expect(
      codeOf(
        await h.call(
          'auth.changePassword',
          { idempotencyKey: key(), currentPassword: PASSWORD, newPassword: 'short' },
          { session: current.session }
        )
      )
    ).toBe('COMMAND_INPUT_INVALID')
    expect(
      (
        await h.call(
          'auth.changePassword',
          { idempotencyKey: key(), currentPassword: PASSWORD, newPassword: 'another password' },
          { session: current.session }
        )
      ).status
    ).toBe(200)
    expect((await h.call('auth.me', {}, { session: current.session })).status).toBe(200)
    expect(codeOf(await h.call('auth.me', {}, { session: other }))).toBe('AUTH_REQUIRED')
    expect(
      (
        await h.call(
          'org.listWorkspaces',
          {},
          { bearer: pat.body.output.token, tenant: current.id }
        )
      ).status
    ).toBe(200)
    expect(
      (await h.call('auth.login', { email: 'p@x.io', password: 'another password' })).status
    ).toBe(200)
  })

  it('lists and revokes sessions by public id', async () => {
    const h = await harness()
    const current = await h.signup('s@x.io', 'S')
    const other = (await h.call('auth.login', { email: 's@x.io', password: PASSWORD })).headers.get(
      'ts-session-set'
    ) as string
    const listed = await h.call('auth.listSessions', {}, { session: current.session })
    const items = listed.body.output.items as { publicId: string; current: boolean }[]
    expect(items).toHaveLength(2)
    expect(items.filter((item) => item.current)).toHaveLength(1)
    for (const item of items) expect(item.publicId).toMatch(/^[0-9a-f]{16}$/)
    expect(codeOf(await h.call('auth.me', {}, { session: items[0]!.publicId }))).toBe(
      'AUTH_REQUIRED'
    )
    const otherId = items.find((item) => !item.current)!.publicId
    expect(
      (
        await h.call(
          'auth.revokeSession',
          { idempotencyKey: key(), publicId: otherId },
          { session: current.session }
        )
      ).body.output
    ).toEqual({ removed: true })
    expect(codeOf(await h.call('auth.me', {}, { session: other }))).toBe('AUTH_REQUIRED')
    expect(
      (
        await h.call(
          'auth.revokeSession',
          { idempotencyKey: key(), publicId: '0000000000000000' },
          { session: current.session }
        )
      ).body.output
    ).toEqual({ removed: false })
    const self = items.find((item) => item.current)!.publicId
    const revoked = await h.call(
      'auth.revokeSession',
      { idempotencyKey: key(), publicId: self },
      { session: current.session }
    )
    expect(revoked.headers.get('ts-session-clear')).toBe('1')
  })

  it('writes account audit records for account changes, with per-user sequence numbers', async () => {
    const h = await harness()
    const { id, session } = await h.signup('aa@x.io', 'A')
    await h.call(
      'auth.updateProfile',
      { idempotencyKey: key(), expectedVersion: 1, displayName: 'B' },
      { session }
    )
    await h.call(
      'auth.changePassword',
      {
        idempotencyKey: key(),
        currentPassword: 'wrong password!',
        newPassword: 'another password'
      },
      { session }
    )
    await Promise.all([
      h.call(
        'auth.changePassword',
        { idempotencyKey: key(), currentPassword: PASSWORD, newPassword: 'another password' },
        { session }
      ),
      h.call('auth.revokeOtherSessions', { idempotencyKey: key() }, { session })
    ])
    const records = await h.store.kv.scan<{
      command: string
      outcome: string
      tenant?: string
      credential: string
    }>(`id/account-audit/${id}/`)
    // Newest first.
    expect(records.map((entry) => [entry.value.command, entry.value.outcome])).toEqual([
      ['auth.revokeOtherSessions', 'ok'],
      ['auth.changePassword', 'ok'],
      ['auth.changePassword', 'rejected'],
      ['auth.updateProfile', 'ok']
    ])
    expect(
      records.every(
        (entry) => entry.value.tenant === undefined && entry.value.credential === 'session'
      )
    ).toBe(true)
    expect(await h.store.kv.json(`id/account-audit-seq/${id}`)).toBe(4)
    expect(JSON.stringify(records)).not.toContain(PASSWORD)
    // A link without a user writes no account audit, only a log line.
    await h.call('auth.resetPassword', { token: 'k'.repeat(43), password: 'another password' })
    expect(await h.store.kv.json(`id/account-audit-seq/${id}`)).toBe(4)
    expect(h.logs.some((line) => line.message === 'one-time link without a user')).toBe(true)
  })
})

describe('expiry sweep and bounded tables', () => {
  it('deletes due failure counters and tickets, keeps invite lookups 30 days past expiry', async () => {
    const h = await harness()
    for (let index = 0; index < 20; index += 1)
      await h.call('auth.login', { email: `ghost${index}@x.io`, password: 'wrong password!' })
    const owner = await h.signup('o@x.io', 'O')
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
      { session: owner.session, tenant: owner.id }
    )
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'S' },
      { session: owner.session, tenant: owner.id }
    )
    h.facts.set(owner.id, 'shop', { id: 'p1', createdBy: owner.id, state: 'active' })
    await h.call(
      'editor.launch',
      { project: 'p1' },
      { session: owner.session, tenant: owner.id, workspace: 'shop' }
    )
    expect(await h.store.kv.scan('id/login-fail/')).toHaveLength(20)
    h.advance(16 * 60000)
    await h.service.sweeper.run()
    expect(await h.store.kv.scan('id/login-fail/')).toEqual([])
    expect(await h.store.kv.scan('id/ticket/')).toEqual([])
    expect(await h.store.kv.scan('id/invite-token/')).toHaveLength(1)
    h.advance(37 * 86400000 + 60000)
    await h.service.sweeper.run()
    expect(await h.store.kv.scan('id/invite-token/')).toEqual([])
    expect(await h.store.kv.scan('id/expire/')).toEqual([])
  })

  it('caps the per-email sign-up table', () => {
    expect(SIGNUP_LIMIT_MAX_KEYS).toBe(10000)
  })
})
