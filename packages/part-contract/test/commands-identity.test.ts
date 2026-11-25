import { describe, expect, it } from 'vitest'
import {
  checkJsonValue,
  toCatalogSchema,
  AuditCredential,
  type IAuditRecord
} from '../src/index.ts'
import {
  commandCatalog,
  commandRoute,
  Commands,
  InviteLinkStatus,
  MailKind,
  type ICommandName,
  type IPersonalTokenSummary
} from '../src/commands/index.ts'
import { K, TOKEN } from './fixtures/command-examples.ts'

/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined
/** True when the command's output schema accepts the value. */
const out = (name: ICommandName, value: unknown) =>
  checkJsonValue(toCatalogSchema(Commands[name].output), value) === undefined
/** First issue path of a rejected input. */
const path = (name: ICommandName, value: unknown) =>
  (
    (Commands[name].input['~standard'].validate(value) as { issues?: { path: string[] }[] })
      .issues?.[0]?.path ?? []
  ).join('.')
/** A valid user. */
const user = { id: 'u1', email: 'a@b.c', displayName: 'Ann', version: 1 }
/** Identity command names. */
const IDENTITY_COMMANDS = [
  'auth.signup',
  'auth.login',
  'auth.logout',
  'auth.requestPasswordReset',
  'auth.resetPassword',
  'auth.me',
  'org.createTenant',
  'org.renameTenant',
  'org.invite',
  'org.resendInvite',
  'org.revokeInvite',
  'org.acceptInvite',
  'org.removeMember',
  'org.setMemberRole',
  'org.grant',
  'org.revoke',
  'org.deleteProject',
  'org.restoreProject',
  'editor.launch',
  'editor.redeem',
  'dev.outbox',
  'org.createWorkspace',
  'org.listWorkspaces',
  'org.createPrincipal'
] as ICommandName[]

describe('identity commands', () => {
  it('closes identity commands to agents except listWorkspaces', () => {
    for (const name of IDENTITY_COMMANDS)
      expect([name, Commands[name].agent]).toEqual([name, name === 'org.listWorkspaces'])
    const service = Object.values(Commands)
      .filter((d) => d.level === 'service' && d.name !== 'commands.list')
      .map((d) => d.name)
      .sort()
    const expected = Object.keys(Commands)
      .filter(
        (n) =>
          (n.startsWith('auth.') && !/PersonalToken/.test(n)) ||
          [
            'org.bootstrap',
            'org.createTenant',
            'org.acceptInvite',
            'editor.redeem',
            'dev.outbox'
          ].includes(n)
      )
      .sort()
    expect(service).toEqual(expected)
  })

  it('checks identity input formats', () => {
    const signup = { email: 'a@b.c', displayName: 'Ann', password: 'password-1' }
    expect(ok('auth.signup', { ...signup, inviteToken: TOKEN })).toBe(true)
    expect(ok('auth.signup', { ...signup, password: 'x'.repeat(9) })).toBe(false)
    expect(ok('auth.signup', { ...signup, email: 'ab.c' })).toBe(false)
    expect(ok('auth.signup', { ...signup, email: `${'a'.repeat(250)}@b.cd` })).toBe(false)
    expect(ok('auth.resetPassword', { token: 'a'.repeat(42), password: 'password-1' })).toBe(false)
    const invite = { email: 'x@y.z', role: 'member' }
    expect(
      ok('org.invite', { idempotencyKey: K, invites: Array.from({ length: 51 }, () => invite) })
    ).toBe(false)
    expect(path('org.invite', { idempotencyKey: K, invites: [{ ...invite, role: 'owner' }] })).toBe(
      'invites.0.role'
    )
    expect(
      path('org.invite', {
        idempotencyKey: K,
        invites: [{ ...invite, grants: [{ scope: { workspace: 'shop' }, access: 'admin' }] }]
      })
    ).toBe('invites.0.grants.0.access')
    expect(
      path('auth.changePassword', {
        idempotencyKey: K,
        currentPassword: 'password-1',
        newPassword: 'x'.repeat(9)
      })
    ).toBe('newPassword')
    const grant = { idempotencyKey: K, principal: 'u2' }
    expect(ok('org.grant', { ...grant, scope: { workspace: 'shop' }, access: 'admin' })).toBe(true)
    expect(
      ok('org.grant', { ...grant, scope: { workspace: 'shop', project: 'p1' }, access: 'write' })
    ).toBe(true)
    expect(
      ok('org.grant', { ...grant, scope: { level: 'workspace', id: 'shop' }, access: 'read' })
    ).toBe(false)
    const del = { idempotencyKey: K, project: 'p1' }
    expect(ok('org.deleteProject', del)).toBe(false)
    expect(ok('org.deleteProject', { ...del, confirmName: 'p1' })).toBe(false)
    expect(
      String(
        (
          toCatalogSchema(Commands['org.deleteProject'].input) as {
            properties: { confirm: { description: string } }
          }
        ).properties.confirm.description
      )
    ).toMatch(/project id/)
  })

  it('checks identity output shapes', () => {
    for (const name of ['auth.signup', 'auth.login'] as const) {
      expect(out(name, { user })).toBe(true)
      expect(out(name, { user, session: 's' })).toBe(false)
    }
    const session = {
      user: { id: 'u1', displayName: 'Ann' },
      tenant: 'acme',
      workspace: 'shop',
      project: 'p1',
      access: 'read'
    }
    expect(out('editor.redeem', session)).toBe(true)
    expect(out('editor.redeem', { ...session, session: 's' })).toBe(false)
    const pending = {
      status: 'pending',
      tenantName: 'Acme',
      email: 'a@b.c',
      role: 'member',
      inviterName: 'Bo',
      expiresInSeconds: 60
    }
    expect(out('auth.inviteInfo', pending)).toBe(true)
    expect(out('auth.inviteInfo', { status: 'expired' })).toBe(true)
    expect(out('auth.inviteInfo', { status: 'unknown' })).toBe(true)
    expect(out('auth.inviteInfo', { status: 'expired', email: 'a@b.c' })).toBe(false)
    expect(out('auth.inviteInfo', { ...pending, email: undefined })).toBe(false)
    expect(out('auth.inviteInfo', { ...pending, accountExists: true })).toBe(false)
    expect(ok('auth.inviteInfo', { token: 'abc!efghij' })).toBe(true)
    expect(ok('auth.inviteInfo', { token: 'x'.repeat(513) })).toBe(false)
    const mail = { id: 'm1', to: 'a@b.c', subject: 's', text: 't', createdAt: 'now' }
    expect(out('dev.outbox', { items: [{ ...mail, kind: 'invite' }] })).toBe(true)
    expect(out('dev.outbox', { items: [mail] })).toBe(false)
    expect(Object.values(MailKind)).toEqual(['invite', 'reset', 'emailChange', 'emailChangeNotice'])
    for (const value of [{}, { includeArchived: true }, { deleted: true }])
      expect(ok('org.listProjects', value)).toBe(true)
    expect(
      String(
        (
          toCatalogSchema(Commands['org.listProjects'].input) as {
            properties: { includeArchived: { description: string } }
          }
        ).properties.includeArchived.description
      )
    ).toMatch(/false/)
    const accepted = { tenant: { id: 'acme', name: 'Acme' }, role: 'member', grants: [] }
    expect(out('org.acceptInvite', accepted)).toBe(false)
    expect(
      out('org.acceptInvite', { ...accepted, skipped: [{ index: 0, reason: 'scope-missing' }] })
    ).toBe(true)
    expect(out('auth.setDefaultTenant', { defaultTenant: 'acme' })).toBe(true)
    expect(out('org.leaveTenant', { ok: true })).toBe(true)
    expect(out('org.listWorkspaces', { items: [{ id: 'shop', title: 'S' }] })).toBe(false)
    expect(
      out('org.listWorkspaces', {
        items: [{ id: 'shop', title: 'S', can: { read: true, write: true, admin: false } }]
      })
    ).toBe(true)
    expect(out('org.listProjects', { items: [{ id: 'p1', title: 'P' }] })).toBe(false)
    expect(commandCatalog().map((e) => e.name)).not.toContain('dev.outbox')
    expect(commandCatalog({ dev: true }).map((e) => e.name)).toContain('dev.outbox')
    expect('org.createBusiness' in Commands || 'org.listBusinesses' in Commands).toBe(false)
  })
})

describe('identity additions', () => {
  it('checks the five identity requests and token commands', () => {
    for (const name of [
      'auth.inviteInfo',
      'org.listInvites',
      'auth.createPersonalToken',
      'auth.listPersonalTokens',
      'auth.revokePersonalToken'
    ] as const)
      expect(Commands[name].agent).toBe(false)
    expect(Commands['auth.inviteInfo']).toMatchObject({
      kind: 'read',
      level: 'service',
      requires: { kind: 'public' }
    })
    expect(Commands['org.listInvites']).toMatchObject({
      kind: 'read',
      requires: { kind: 'tenant', role: 'admin' }
    })
    expect(ok('org.listInvites', { limit: 2 })).toBe(true)
    const token = { label: 'cli', access: 'read', expiresInDays: 30 }
    expect(ok('auth.createPersonalToken', token)).toBe(true)
    for (const bad of [
      { ...token, expiresInDays: 0 },
      { ...token, expiresInDays: 366 },
      { ...token, access: 'admin' },
      { access: 'read', expiresInDays: 3 }
    ])
      expect(ok('auth.createPersonalToken', bad)).toBe(false)
    const summary = {
      id: 't1',
      label: 'cli',
      access: 'read',
      createdAt: 'now',
      expiresInSeconds: 5
    }
    expect(out('auth.listPersonalTokens', { items: [summary] })).toBe(true)
    expect(out('auth.listPersonalTokens', { items: [{ ...summary, lastUsedSecondsAgo: 3 }] })).toBe(
      true
    )
    expect(out('auth.listPersonalTokens', { items: [{ ...summary, token: 'x' }] })).toBe(false)
    const typed: IPersonalTokenSummary = { ...summary, access: 'read', lastUsedSecondsAgo: 3 }
    expect(typed.id).toBe('t1')
    expect(ok('auth.revokePersonalToken', { idempotencyKey: K, id: 't1' })).toBe(true)
    for (const name of [
      'auth.createPersonalToken',
      'auth.listPersonalTokens',
      'auth.revokePersonalToken'
    ] as const) {
      expect(Commands[name].level).toBe('tenant')
      expect(commandRoute(Commands[name])).toBe(`POST /t/:tenant/cmd/${name}`)
    }
    const me = { user, tenants: [], defaultTenant: 'acme' }
    expect(out('auth.me', me)).toBe(true)
    // A user who never chose a default tenant gets no `defaultTenant` at all.
    expect(out('auth.me', { user, tenants: [] })).toBe(true)
    expect(
      out('auth.me', {
        ...me,
        editor: { tenant: 'acme', workspace: 'shop', project: 'p1', access: 'read' }
      })
    ).toBe(true)
    const record: IAuditRecord = {
      at: 'now',
      principal: 'u',
      actor: 'u',
      authorKind: 'human',
      action: 'command',
      targets: [],
      outcome: 'ok',
      credential: 'personal-token'
    }
    expect(record.credential).toBe('personal-token')
    expect(Object.values(AuditCredential)).toHaveLength(4)
    for (const name of ['auth.signup', 'auth.login', 'auth.resetPassword'] as const)
      for (const field of ['session', 'maxAgeSeconds'])
        expect(out(name, { user, [field]: 'x' })).toBe(false)
    expect(Object.values(InviteLinkStatus)).toEqual([
      'pending',
      'expired',
      'revoked',
      'used',
      'unknown'
    ])
  })
})
