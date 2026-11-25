import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, CONSOLE, EDITOR, Harness, key, PASSWORD } from './harness.ts'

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

/** Accepts the newest invite mail of `email` with an existing session. */
async function acceptLatest(h: Harness, email: string, session: string) {
  const mail = (await h.outbox()).filter((item) => item.to === email).at(-1)
  const token = mail?.link?.split('/#/invite/')[1] as string
  return h.call('org.acceptInvite', { idempotencyKey: key(), token }, { session })
}

describe('browser origin and app clients', () => {
  it('rejects session requests without the session origin unless a matching app client forwards them', async () => {
    const h = await harness()
    const console = await h.appClient('console')
    const editor = await h.appClient('editor')
    const { id, session } = await h.signup('o@x.io')
    const write = { idempotencyKey: key(), id: 'shop', title: 'S' }
    expect(
      codeOf(
        await h.call('org.createWorkspace', write, {
          session,
          tenant: id,
          origin: 'http://evil.test'
        })
      )
    ).toBe('ORIGIN_REJECTED')
    expect(
      codeOf(await h.call('org.createWorkspace', write, { session, tenant: id, origin: null }))
    ).toBe('ORIGIN_REJECTED')
    expect(codeOf(await h.call('auth.me', {}, { session, origin: EDITOR }))).toBe('ORIGIN_REJECTED')
    expect(await h.store.kv.json(`t/${id}/ws/shop`)).toBeUndefined()
    expect(
      codeOf(
        await h.call('auth.login', { email: 'o@x.io', password: PASSWORD }, { origin: EDITOR })
      )
    ).toBe('ORIGIN_REJECTED')
    // Forwarded by the console server: no Origin needed.
    expect(
      (
        await h.call('org.createWorkspace', write, {
          session,
          tenant: id,
          origin: null,
          partAppClient: console
        })
      ).status
    ).toBe(200)
    expect(
      (
        await h.call(
          'auth.login',
          { email: 'o@x.io', password: PASSWORD },
          { appClient: console, origin: null }
        )
      ).status
    ).toBe(200)
    expect(
      codeOf(
        await h.call(
          'auth.login',
          { email: 'o@x.io', password: PASSWORD },
          { appClient: editor, origin: null }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    // A mismatched app client counts as none.
    expect(
      codeOf(await h.call('auth.me', {}, { session, partAppClient: editor, origin: EDITOR }))
    ).toBe('ORIGIN_REJECTED')
    // Only an app client: user commands need a user.
    expect(codeOf(await h.call('auth.me', {}, { appClient: console, origin: null }))).toBe(
      'AUTH_REQUIRED'
    )
    expect(
      codeOf(
        await h.call(
          'editor.redeem',
          { ticket: 'x'.repeat(43) },
          { appClient: console, origin: null }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(codeOf(await h.call('auth.me', {}, { appClient: 'bogus', origin: null }))).toBe(
      'AUTH_REQUIRED'
    )
  })

  it('adopts forwarded client facts only with a valid app client', async () => {
    const h = await harness()
    const console = await h.appClient('console')
    for (let index = 0; index < 20; index += 1)
      await h.call(
        'auth.signup',
        { email: `n${index}@x.io`, displayName: 'N', password: PASSWORD },
        { headers: { 'part-client-address': `1.1.1.${index}` } }
      )
    const blocked = await h.call(
      'auth.signup',
      { email: 'n20@x.io', displayName: 'N', password: PASSWORD },
      { headers: { 'part-client-address': '9.9.9.9' } }
    )
    expect(codeOf(blocked)).toBe('RATE_LIMITED')
    const forwarded = await h.call(
      'auth.signup',
      { email: 'f@x.io', displayName: 'F', password: PASSWORD },
      {
        appClient: console,
        origin: null,
        headers: { 'part-client-address': '2.2.2.2', 'part-client-agent': 'A'.repeat(300) }
      }
    )
    expect(forwarded.status).toBe(200)
    const session = forwarded.headers.get('part-session-set') as string
    const sessions = await h.call('auth.listSessions', {}, { session })
    expect(sessions.body.output.items[0].source).toBe('2.2.2.2')
    expect(sessions.body.output.items[0].device).toHaveLength(200)
  })
})

describe('tenants, members and roles', () => {
  it('promotes a shadow tenant in place on rename and keeps its keys', async () => {
    const h = await harness()
    const { id, session } = await h.signup('p@x.io', 'Pat')
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'S' },
      { session, tenant: id }
    )
    const before = await h.store.kv.json(`t/${id}/ws/shop`)
    const renamed = await h.call(
      'org.renameTenant',
      { idempotencyKey: key(), name: 'Pat Co' },
      { session, tenant: id }
    )
    expect(renamed.body.output.tenant).toMatchObject({
      id,
      name: 'Pat Co',
      personal: false,
      role: 'owner'
    })
    expect(await h.store.kv.json(`id/principal/org/${id}`)).toMatchObject({ name: 'Pat Co' })
    expect(await h.store.kv.json(`id/principal/user/${id}`)).toBeDefined()
    expect(await h.store.kv.json(`t/${id}/member/${id}`)).toMatchObject({ role: 'owner' })
    expect(await h.store.kv.json(`t/${id}/ws/shop`)).toEqual(before)
  })

  it('creates team tenants owned by the caller', async () => {
    const h = await harness()
    const { id, session } = await h.signup('t@x.io')
    const created = await h.call(
      'org.createTenant',
      { idempotencyKey: key(), name: 'Acme' },
      { session }
    )
    const tenant = created.body.output.tenant.id
    expect(tenant).not.toBe(id)
    expect(
      (await h.call('auth.me', {}, { session })).body.output.tenants.map(
        (row: { id: string }) => row.id
      )
    ).toEqual([id, tenant])
  })

  it('enforces owner rules, last owner, self removal and personal tenants', async () => {
    const h = await harness()
    const owner = await h.signup('o@x.io', 'O')
    const admin = await h.signup('a@x.io', 'A')
    const member = await h.signup('m@x.io', 'M')
    const tenant = (
      await h.call(
        'org.createTenant',
        { idempotencyKey: key(), name: 'Acme' },
        { session: owner.session }
      )
    ).body.output.tenant.id
    await h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          { email: 'a@x.io', role: 'admin' },
          { email: 'm@x.io', role: 'member' }
        ]
      },
      { session: owner.session, tenant }
    )
    expect((await acceptLatest(h, 'a@x.io', admin.session)).status).toBe(200)
    expect((await acceptLatest(h, 'm@x.io', member.session)).status).toBe(200)
    expect(
      codeOf(
        await h.call(
          'org.setMemberRole',
          { idempotencyKey: key(), principal: member.id, role: 'owner' },
          { session: admin.session, tenant }
        )
      )
    ).toBe('ROLE_INVALID')
    expect(
      codeOf(
        await h.call(
          'org.removeMember',
          { idempotencyKey: key(), principal: owner.id },
          { session: admin.session, tenant }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await h.call(
          'org.leaveTenant',
          { idempotencyKey: key() },
          { session: owner.session, tenant }
        )
      )
    ).toBe('LAST_OWNER')
    expect(
      codeOf(
        await h.call(
          'org.removeMember',
          { idempotencyKey: key(), principal: owner.id },
          { session: owner.session, tenant }
        )
      )
    ).toBe('COMMAND_INPUT_INVALID')
    expect(
      codeOf(
        await h.call(
          'org.leaveTenant',
          { idempotencyKey: key() },
          { session: member.session, tenant: member.id }
        )
      )
    ).toBe('TENANT_PERSONAL')
    expect(
      codeOf(
        await h.call(
          'org.removeMember',
          { idempotencyKey: key(), principal: 'zzzzzzzzzzzzzzzzzzzz' },
          { session: owner.session, tenant }
        )
      )
    ).toBe('MEMBER_NOT_FOUND')
    expect(
      (
        await h.call(
          'org.setMemberRole',
          { idempotencyKey: key(), principal: admin.id, role: 'owner' },
          { session: owner.session, tenant }
        )
      ).status
    ).toBe(200)
    // Two owners demoting each other concurrently: one of them hits LAST_OWNER.
    const [a, b] = await Promise.all([
      h.call(
        'org.setMemberRole',
        { idempotencyKey: key(), principal: admin.id, role: 'member' },
        { session: owner.session, tenant }
      ),
      h.call(
        'org.setMemberRole',
        { idempotencyKey: key(), principal: owner.id, role: 'member' },
        { session: admin.session, tenant }
      )
    ])
    // Serialized on the tenant queue: one wins, the other is refused (the loser is no longer an
    // owner when its turn comes), and the tenant keeps exactly one owner.
    expect([a?.status, b?.status].filter((status) => status === 200)).toHaveLength(1)
    expect(await h.store.kv.scan(`t/${tenant}/owner/`)).toHaveLength(1)
  })

  it('leaving a tenant removes membership, grants, editor sessions and personal tokens; default tenant is cleared', async () => {
    const h = await harness()
    const owner = await h.signup('o@x.io', 'O')
    const member = await h.signup('m@x.io', 'M')
    const tenant = (
      await h.call(
        'org.createTenant',
        { idempotencyKey: key(), name: 'Acme' },
        { session: owner.session }
      )
    ).body.output.tenant.id
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'S' },
      { session: owner.session, tenant }
    )
    await h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          {
            email: 'm@x.io',
            role: 'member',
            grants: [{ scope: { workspace: 'shop' }, access: 'write' }]
          }
        ]
      },
      { session: owner.session, tenant }
    )
    await acceptLatest(h, 'm@x.io', member.session)
    const pat = await h.call(
      'auth.createPersonalToken',
      { label: 'cli', access: 'write', expiresInDays: 1 },
      { session: member.session, tenant }
    )
    expect(
      (
        await h.call(
          'auth.setDefaultTenant',
          { idempotencyKey: key(), tenant },
          { session: member.session }
        )
      ).status
    ).toBe(200)
    expect(
      (await h.call('auth.me', {}, { session: member.session })).body.output.defaultTenant
    ).toBe(tenant)
    expect(
      (
        await h.call(
          'org.leaveTenant',
          { idempotencyKey: key() },
          { session: member.session, tenant }
        )
      ).status
    ).toBe(200)
    expect(await h.store.kv.json(`t/${tenant}/member/${member.id}`)).toBeUndefined()
    expect(await h.store.kv.scan(`t/${tenant}/grant/user/${member.id}/`)).toEqual([])
    expect(
      codeOf(await h.call('org.listWorkspaces', {}, { bearer: pat.body.output.token, tenant }))
    ).toBe('AUTH_REQUIRED')
    const me = (await h.call('auth.me', {}, { session: member.session })).body.output
    expect(me.tenants.map((row: { id: string }) => row.id)).toEqual([member.id])
    // Leaving the default tenant clears the choice; no other tenant is reported in its place.
    expect(me).not.toHaveProperty('defaultTenant')
    const audit = await h.store.kv.scan<{ command: string }>(`t/${tenant}/audit/`)
    expect(audit.some((entry) => entry.value.command === 'org.leaveTenant')).toBe(true)
    // Default tenant of a non-member: invisible.
    const strangers = await Promise.all([
      h.call(
        'auth.setDefaultTenant',
        { idempotencyKey: key(), tenant },
        { session: member.session }
      ),
      h.call(
        'auth.setDefaultTenant',
        { idempotencyKey: key(), tenant: 'nosuchtenant' },
        { session: member.session }
      )
    ])
    expect(strangers[0]?.text).toBe(strangers[1]?.text)
    expect(codeOf(strangers[0]!)).toBe('SCOPE_NOT_FOUND')
  })
})

describe('invites', () => {
  it('stores only the token hash, refuses duplicates and members, and lists without secrets', async () => {
    const h = await harness()
    const owner = await h.signup('o@x.io', 'O')
    const tenant = owner.id
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'S' },
      { session: owner.session, tenant }
    )
    const invited = await h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          {
            email: 'b@x.io',
            role: 'member',
            grants: [{ scope: { workspace: 'shop' }, access: 'write' }]
          }
        ]
      },
      { session: owner.session, tenant }
    )
    expect(invited.status).toBe(200)
    // The first invite promoted the shadow tenant.
    expect(await h.store.kv.json(`id/principal/org/${tenant}`)).toBeDefined()
    const mails = await h.outbox()
    expect(mails[0]?.link?.startsWith(`${CONSOLE}/#/invite/`)).toBe(true)
    const token = mails[0]?.link?.split('/#/invite/')[1] as string
    const [record] = await h.store.kv.scan<Record<string, unknown>>(`t/${tenant}/invite/`)
    expect(JSON.stringify(record?.value)).not.toContain(token)
    expect(
      codeOf(
        await h.call(
          'org.invite',
          { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
          { session: owner.session, tenant }
        )
      )
    ).toBe('INVITE_PENDING')
    expect(
      codeOf(
        await h.call(
          'org.invite',
          { idempotencyKey: key(), invites: [{ email: 'o@x.io', role: 'member' }] },
          { session: owner.session, tenant }
        )
      )
    ).toBe('MEMBER_EXISTS')
    expect(
      codeOf(
        await h.call(
          'org.invite',
          { idempotencyKey: key(), invites: [{ email: 'c@x.io', role: 'owner' }] },
          { session: owner.session, tenant }
        )
      )
    ).toBe('COMMAND_INPUT_INVALID')
    const missing = await h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          { email: 'c@x.io', role: 'member' },
          {
            email: 'd@x.io',
            role: 'member',
            grants: [{ scope: { workspace: 'nope' }, access: 'read' }]
          }
        ]
      },
      { session: owner.session, tenant }
    )
    expect(codeOf(missing)).toBe('GRANT_INVALID')
    expect(missing.body.issues[0].path).toBe('invites.1')
    expect(await h.store.kv.scan(`t/${tenant}/invite-email/`)).toHaveLength(1)
    const listed = await h.call('org.listInvites', {}, { session: owner.session, tenant })
    expect(listed.text).not.toContain(token)
    expect(listed.text).not.toContain('tokenHash')
    const info = await h.call('auth.inviteInfo', { token })
    expect(info.body.output).toMatchObject({
      status: 'pending',
      email: 'b@x.io',
      inviterName: 'O',
      role: 'member'
    })
  })

  it('reports link status, resend and revoke, and refuses every dead link alike', async () => {
    const h = await harness({ inviteTtlMs: 2000 })
    const owner = await h.signup('o@x.io', 'O')
    const tenant = owner.id
    const first = (
      await h.call(
        'org.invite',
        { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
        { session: owner.session, tenant }
      )
    ).body.output.invites[0]
    const oldToken = (await h.outbox())[0]?.link?.split('/#/invite/')[1] as string
    await h.call(
      'org.resendInvite',
      { idempotencyKey: key(), invite: first.id },
      { session: owner.session, tenant }
    )
    const newToken = (await h.outbox())[1]?.link?.split('/#/invite/')[1] as string
    expect((await h.call('auth.inviteInfo', { token: oldToken })).body.output).toEqual({
      status: 'revoked'
    })
    expect((await h.call('auth.inviteInfo', { token: newToken })).body.output.status).toBe(
      'pending'
    )
    expect((await h.call('auth.inviteInfo', { token: 'abc' })).body.output).toEqual({
      status: 'unknown'
    })
    h.advance(3000)
    expect((await h.call('auth.inviteInfo', { token: newToken })).body.output).toEqual({
      status: 'expired'
    })
    const listed = await h.call('org.listInvites', {}, { session: owner.session, tenant })
    expect(listed.body.output.items[0].expired).toBe(true)
    const user = await h.signup('b@x.io', 'B')
    const dead = [
      await h.call(
        'org.acceptInvite',
        { idempotencyKey: key(), token: newToken },
        { session: user.session }
      ),
      await h.call(
        'org.acceptInvite',
        { idempotencyKey: key(), token: oldToken },
        { session: user.session }
      ),
      await h.call(
        'org.acceptInvite',
        { idempotencyKey: key(), token: 'y'.repeat(43) },
        { session: user.session }
      )
    ]
    for (const answer of dead) {
      expect(codeOf(answer)).toBe('INVITE_INVALID')
      expect(answer.text).toBe(dead[0]?.text)
    }
    // A new invite replaces the expired one.
    const second = await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
      { session: owner.session, tenant }
    )
    expect(second.status).toBe(200)
    expect(
      (await h.store.kv.json<{ status: string }>(`t/${tenant}/invite/${first.id}`))?.status
    ).toBe('revoked')
    const revoked = await h.call(
      'org.revokeInvite',
      { idempotencyKey: key(), invite: second.body.output.invites[0].id },
      { session: owner.session, tenant }
    )
    expect(revoked.body.output.invite.status).toBe('revoked')
    expect(
      (
        await h.call(
          'org.revokeInvite',
          { idempotencyKey: key(), invite: second.body.output.invites[0].id },
          { session: owner.session, tenant }
        )
      ).status
    ).toBe(200)
  })

  it('accepts on sign-up, with an existing account, and refuses another email; applies grants and skips missing scopes', async () => {
    const h = await harness()
    const owner = await h.signup('o@x.io', 'O')
    const tenant = owner.id
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'S' },
      { session: owner.session, tenant }
    )
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'ops', title: 'O' },
      { session: owner.session, tenant }
    )
    h.facts.set(tenant, 'ops', { id: 'p1', createdBy: owner.id, state: 'active' })
    await h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          {
            email: 'new@x.io',
            role: 'member',
            grants: [
              { scope: { workspace: 'shop' }, access: 'write' },
              { scope: { workspace: 'ops', project: 'p1' }, access: 'read' }
            ]
          }
        ]
      },
      { session: owner.session, tenant }
    )
    const token = (await h.outbox())[0]?.link?.split('/#/invite/')[1] as string
    expect(
      codeOf(
        await h.call('auth.signup', {
          email: 'other@x.io',
          displayName: 'X',
          password: PASSWORD,
          inviteToken: token
        })
      )
    ).toBe('INVITE_EMAIL_MISMATCH')
    expect(await h.store.kv.scan('id/principal/user/')).toHaveLength(1)
    h.facts.set(tenant, 'ops', undefined, 'p1')
    const signed = await h.call('auth.signup', {
      email: 'new@x.io',
      displayName: 'N',
      password: PASSWORD,
      inviteToken: token
    })
    expect(signed.body.output.tenant).toMatchObject({ id: tenant, role: 'member' })
    const newId = signed.body.output.user.id
    expect(await h.store.kv.json(`t/${tenant}/grant/user/${newId}/ws/shop`)).toMatchObject({
      access: ['write']
    })
    expect(await h.store.kv.json(`t/${tenant}/grant/user/${newId}/p/ops/p1`)).toBeUndefined()
    // Existing accounts, and the wrong account.
    const existing = await h.signup('e@x.io', 'E')
    const wrong = await h.signup('w@x.io', 'W')
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'e@x.io', role: 'admin' }] },
      { session: owner.session, tenant }
    )
    expect(codeOf(await acceptLatest(h, 'e@x.io', wrong.session))).toBe('INVITE_EMAIL_MISMATCH')
    const accepted = await acceptLatest(h, 'e@x.io', existing.session)
    expect(accepted.body.output).toMatchObject({ role: 'admin', skipped: [] })
    expect(codeOf(await acceptLatest(h, 'e@x.io', existing.session))).toBe('INVITE_INVALID')
  })

  it('accepts a link exactly once under concurrency', async () => {
    const h = await harness()
    const owner = await h.signup('o@x.io', 'O')
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
      { session: owner.session, tenant: owner.id }
    )
    const user = await h.signup('b@x.io', 'B')
    const token = (await h.outbox())[0]?.link?.split('/#/invite/')[1] as string
    const answers = await Promise.all(
      [1, 2].map(() =>
        h.call('org.acceptInvite', { idempotencyKey: key(), token }, { session: user.session })
      )
    )
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 410])
  })
})

describe('mail without development mode', () => {
  it('refuses mail-sending commands with MAILER_UNAVAILABLE and has no dev.outbox', async () => {
    const h = await harness({ dev: false })
    expect(h.logs.some((line) => line.message === '未配置发信，邀请与重置不可用')).toBe(true)
    const owner = await h.signup('o@x.io', 'O')
    expect(
      codeOf(
        await h.call(
          'org.invite',
          { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
          { session: owner.session, tenant: owner.id }
        )
      )
    ).toBe('MAILER_UNAVAILABLE')
    expect(await h.store.kv.scan(`t/${owner.id}/invite/`)).toEqual([])
    const known = await h.call('auth.requestPasswordReset', { email: 'o@x.io' })
    const unknown = await h.call('auth.requestPasswordReset', { email: 'n@x.io' })
    expect(known.status).toBe(503)
    expect(known.text).toBe(unknown.text)
    expect(codeOf(await h.call('dev.outbox', {}, { session: owner.session }))).toBe(
      'COMMAND_UNKNOWN'
    )
    const listed = await h.request('GET', '/commands', undefined, { session: owner.session })
    expect(listed.text).not.toContain('dev.outbox')
  })

  it('lists the outbox newest first with kinds, filtered by normalized address, and reports mail failures', async () => {
    const h = await harness()
    const owner = await h.signup('o@x.io', 'O')
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
      { session: owner.session, tenant: owner.id }
    )
    await h.call('auth.requestPasswordReset', { email: 'o@x.io' })
    const all = await h.call('dev.outbox', {}, { session: owner.session })
    expect(all.body.output.items.map((item: { kind: string }) => item.kind)).toEqual([
      'reset',
      'invite'
    ])
    const filtered = await h.call('dev.outbox', { to: 'B@X.IO' }, { session: owner.session })
    expect(filtered.body.output.items).toHaveLength(1)
    const failing = await harness({
      mailer: { send: async () => Promise.reject(new Error('down')) }
    })
    const o2 = await failing.signup('o@x.io', 'O')
    const answer = await failing.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
      { session: o2.session, tenant: o2.id }
    )
    expect(answer.status).toBe(200)
    expect(failing.logs.some((line) => line.message === 'mail delivery failed')).toBe(true)
    const audit = await failing.store.kv.scan<{ command: string; outcome: string }>(
      `t/${o2.id}/audit/`
    )
    expect(
      audit.some((entry) => entry.value.command === 'mail' && entry.value.outcome === 'rejected')
    ).toBe(true)
  })
})
