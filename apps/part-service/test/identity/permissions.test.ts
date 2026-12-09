import { Commands } from '@migaia/part-contract/commands'
import { afterEach, describe, expect, it } from 'vitest'
import type { ICommandHandlers } from '../../src/commands/context.ts'
import { removeProjectGrants } from '../../src/identity/grants.ts'
import { codeOf, Harness, key } from './harness.ts'

/** Harnesses to close. */
const open: Harness[] = []

afterEach(async () => {
  for (const harness of open.splice(0)) await harness.close()
})

/** Catalog-org commands whose handlers land later: these record that the call reached them. */
const REACHED: ICommandHandlers = Object.fromEntries(
  [
    'draft.save',
    'draft.get',
    'release.publish',
    'org.createProject',
    'material.list',
    'history.annotate',
    'org.updateProject',
    'org.deleteProject',
    'audit.list'
  ].map((name) => [name, { run: async () => ({ output: { reached: true } }) }])
)

/** True when a call got past the permission gate (refusals after it are input or handler issues). */
function passed(answer: { status: number; body: { error?: { code: string } } }): boolean {
  return (
    answer.status === 200 ||
    !['SCOPE_NOT_FOUND', 'AUTH_FORBIDDEN', 'AUTH_REQUIRED', 'COMMAND_AGENT_FORBIDDEN'].includes(
      answer.body.error?.code ?? ''
    )
  )
}

/** A tenant with owner O, members M and N, workspaces shop (p1, p2) and ops (q1). */
async function fixture() {
  const h = await Harness.open({ handlers: REACHED })
  open.push(h)
  const owner = await h.signup('o@x.io', 'O')
  const tenant = owner.id
  const members: Record<string, { id: string; session: string }> = {}
  for (const name of ['m', 'n', 'w', 'x']) {
    members[name] = await h.signup(`${name}@x.io`, name.toUpperCase())
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: `${name}@x.io`, role: 'member' }] },
      { session: owner.session, tenant }
    )
    const token = (await h.outbox()).at(-1)?.link?.split('/invite/')[1] as string
    await h.call(
      'org.acceptInvite',
      { idempotencyKey: key(), token },
      { session: members[name].session }
    )
  }
  for (const workspace of ['shop', 'ops'])
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: workspace, title: workspace },
      { session: owner.session, tenant }
    )
  for (const [workspace, project] of [
    ['shop', 'p1'],
    ['shop', 'p2'],
    ['ops', 'q1']
  ] as const)
    h.facts.set(tenant, workspace, { id: project, createdBy: members.w!.id, state: 'active' })
  /** Grants one value as the owner. */
  const grant = (
    principal: string,
    scope: { workspace: string; project?: string },
    access: string
  ) =>
    h.call(
      'org.grant',
      { idempotencyKey: key(), principal, scope, access },
      { session: owner.session, tenant, workspace: scope.workspace }
    )
  return {
    h,
    owner,
    tenant,
    members: members as Record<'m' | 'n' | 'w' | 'x', { id: string; session: string }>,
    grant
  }
}

describe('grants and inheritance', () => {
  it('derives access from workspace and project grants; invisible scopes look missing', async () => {
    const { h, tenant, members, grant } = await fixture()
    const m = members.m
    const save = (workspace: string, project: string) =>
      h.call(
        'draft.save',
        { idempotencyKey: key(), project, expectedVersion: 0, changes: [] },
        { session: m.session, tenant, workspace }
      )
    expect(
      (await h.call('org.listWorkspaces', {}, { session: m.session, tenant })).body.output.items
    ).toEqual([])
    const hidden = await save('shop', 'p1')
    const missing = await save('nope', 'p1')
    expect(codeOf(hidden)).toBe('SCOPE_NOT_FOUND')
    expect(hidden.text).toBe(missing.text)
    await grant(m.id, { workspace: 'shop' }, 'read')
    expect(codeOf(await save('shop', 'p1'))).toBe('AUTH_FORBIDDEN')
    expect(
      (
        await h.call(
          'draft.get',
          { project: 'p2' },
          { session: m.session, tenant, workspace: 'shop' }
        )
      ).body.output
    ).toEqual({ reached: true })
    await grant(m.id, { workspace: 'shop', project: 'p1' }, 'write')
    expect(await h.store.kv.json(`t/${tenant}/grant/user/${m.id}/p/shop/p1`)).toMatchObject({
      access: ['write']
    })
    expect(await h.store.kv.json(`t/${tenant}/grant/user/${m.id}/ws/shop`)).toMatchObject({
      access: ['read']
    })
    expect(passed(await save('shop', 'p1'))).toBe(true)
    expect(codeOf(await save('shop', 'p2'))).toBe('AUTH_FORBIDDEN')
    await grant(m.id, { workspace: 'shop' }, 'admin')
    expect(
      passed(
        await h.call(
          'release.publish',
          { idempotencyKey: key(), project: 'p2', env: 'staging' },
          { session: m.session, tenant, workspace: 'shop' }
        )
      )
    ).toBe(true)
    expect(codeOf(await grant(m.id, { workspace: 'shop' }, 'publish'))).toBe('GRANT_INVALID')
    expect(codeOf(await grant(m.id, { workspace: 'shop', project: 'p1' }, 'admin'))).toBe(
      'GRANT_INVALID'
    )
    // Workspace admins may not grant more than they hold elsewhere.
    expect(
      codeOf(
        await h.call(
          'org.grant',
          {
            idempotencyKey: key(),
            principal: members.n.id,
            scope: { workspace: 'ops' },
            access: 'read'
          },
          { session: m.session, tenant, workspace: 'ops' }
        )
      )
    ).toBe('SCOPE_NOT_FOUND')
    // A project-only grant shows the workspace and only that project.
    await grant(members.n.id, { workspace: 'ops', project: 'q1' }, 'publish')
    expect(
      (
        await h.call('org.listWorkspaces', {}, { session: members.n.session, tenant })
      ).body.output.items.map((row: { id: string }) => row.id)
    ).toEqual(['ops'])
    expect(
      passed(
        await h.call(
          'release.publish',
          { idempotencyKey: key(), project: 'q1', env: 'prod' },
          { session: members.n.session, tenant, workspace: 'ops' }
        )
      )
    ).toBe(true)
    expect(
      codeOf(
        await h.call(
          'draft.save',
          { idempotencyKey: key(), project: 'q1', expectedVersion: 0, changes: [] },
          { session: members.n.session, tenant, workspace: 'ops' }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    // Revoking the project grant keeps the workspace grant.
    await h.call(
      'org.revoke',
      {
        idempotencyKey: key(),
        principal: m.id,
        scope: { workspace: 'shop', project: 'p1' },
        access: 'write'
      },
      { session: m.session, tenant, workspace: 'shop' }
    )
    expect(await h.store.kv.json(`t/${tenant}/grant/user/${m.id}/ws/shop`)).toBeDefined()
    // Removing the role takes effect on the next request.
    const ownerList = await h.call(
      'org.listWorkspaces',
      {},
      {
        session: (
          await h.call('auth.login', { email: 'o@x.io', password: 'correct horse battery' })
        ).headers.get('ts-session-set') as string,
        tenant
      }
    )
    expect(ownerList.body.output.items.map((row: { id: string }) => row.id)).toEqual([
      'ops',
      'shop'
    ])
  })

  it('gives workspace creators admin and checks project creation and deletion rights', async () => {
    const { h, tenant, members, grant, owner } = await fixture()
    const created = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'w1', title: 'W1' },
      { session: members.m.session, tenant }
    )
    expect(created.body.output.workspace.can).toEqual({ read: true, write: true, admin: true })
    expect(await h.store.kv.json(`t/${tenant}/grant/user/${members.m.id}/ws/w1`)).toMatchObject({
      access: ['admin']
    })
    expect(
      codeOf(
        await h.call(
          'org.createWorkspace',
          { idempotencyKey: key(), id: 'w1', title: 'again' },
          { session: members.n.session, tenant }
        )
      )
    ).toBe('WORKSPACE_EXISTS')
    for (const id of ['1shop', 'Shop', '-'])
      expect(
        codeOf(
          await h.call(
            'org.createWorkspace',
            { idempotencyKey: key(), id, title: 'x' },
            { session: members.n.session, tenant }
          )
        )
      ).toBe('COMMAND_INPUT_INVALID')
    await grant(members.x.id, { workspace: 'shop' }, 'read')
    expect(
      codeOf(
        await h.call(
          'org.createProject',
          { idempotencyKey: key(), id: 'p9', title: 'P' },
          { session: members.x.session, tenant, workspace: 'shop' }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    // Delete right: creator W (with read), workspace admin and tenant owner pass; writers do not.
    await grant(members.w.id, { workspace: 'shop' }, 'read')
    await grant(members.x.id, { workspace: 'shop', project: 'p1' }, 'write')
    await grant(members.x.id, { workspace: 'shop', project: 'p1' }, 'publish')
    const del = (session: string) =>
      h.call(
        'org.deleteProject',
        { idempotencyKey: key(), project: 'p1', confirm: 'p1' },
        { session, tenant, workspace: 'shop' }
      )
    expect(passed(await del(members.w.session))).toBe(true)
    expect(passed(await del(owner.session))).toBe(true)
    expect(codeOf(await del(members.x.session))).toBe('AUTH_FORBIDDEN')
    expect(codeOf(await del(members.n.session))).toBe('SCOPE_NOT_FOUND')
    h.facts.set(tenant, 'shop', { id: 'p1', createdBy: members.w.id, state: 'deleted' })
    expect(passed(await del(members.w.session))).toBe(true)
    expect(
      codeOf(
        await h.call(
          'draft.get',
          { project: 'p1' },
          { session: members.x.session, tenant, workspace: 'shop' }
        )
      )
    ).toBe('SCOPE_NOT_FOUND')
    // Purge side: the project's grants disappear.
    await h.store.transaction((tx) => removeProjectGrants(tx, tenant, 'shop', 'p1'))
    expect(await h.store.kv.scan(`t/${tenant}/grant-scope/p/shop/p1/`)).toEqual([])
    expect(
      await h.store.kv.json(`t/${tenant}/grant/user/${members.x.id}/p/shop/p1`)
    ).toBeUndefined()
  })

  it('checks every contract command once through the gate and judges unvalidated scope fields as invisible', async () => {
    for (const definition of Object.values(Commands)) expect(definition.requires).toBeDefined()
    const { h, tenant, members, grant } = await fixture()
    await grant(members.m.id, { workspace: 'shop' }, 'read')
    for (const project of [undefined, {}, '1shop']) {
      const answer = await h.call(
        'draft.save',
        { idempotencyKey: key(), project, expectedVersion: 0, changes: [] },
        { session: members.m.session, tenant, workspace: 'shop' }
      )
      expect(codeOf(answer)).toBe('SCOPE_NOT_FOUND')
    }
    await grant(members.m.id, { workspace: 'shop', project: 'p1' }, 'write')
    expect(
      codeOf(
        await h.call(
          'release.publish',
          { idempotencyKey: key(), project: 'p1', env: 'qa' },
          { session: members.m.session, tenant, workspace: 'shop' }
        )
      )
    ).toBe('COMMAND_INPUT_INVALID')
    // Field requirements: environments need workspace admin.
    expect(
      passed(
        await h.call(
          'org.updateProject',
          { idempotencyKey: key(), project: 'p1', expectedVersion: 0, title: 'T' },
          { session: members.m.session, tenant, workspace: 'shop' }
        )
      )
    ).toBe(true)
    expect(
      codeOf(
        await h.call(
          'org.updateProject',
          { idempotencyKey: key(), project: 'p1', expectedVersion: 0, environments: {} },
          { session: members.m.session, tenant, workspace: 'shop' }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    // Version targets: a project version needs project write.
    const annotate = (project: string) =>
      h.call(
        'history.annotate',
        { idempotencyKey: key(), project, ref: 'label:v1', annotation: { tags: ['x'] } },
        { session: members.m.session, tenant, workspace: 'shop' }
      )
    expect(codeOf(await annotate('p2'))).toBe('AUTH_FORBIDDEN')
    expect(codeOf(await annotate('p1'))).not.toBe('AUTH_FORBIDDEN')
  })
})

describe('agents and personal tokens', () => {
  it('creates agents with server ids, issues narrowed tokens and isolates tenants', async () => {
    const { h, tenant, owner, members, grant } = await fixture()
    const created = await h.call(
      'org.createPrincipal',
      { idempotencyKey: key(), title: 'Bot' },
      { session: owner.session, tenant }
    )
    const agent = created.body.output.principal.id
    expect(agent).toMatch(/^[a-z][a-z0-9-]{0,62}$/)
    expect(
      codeOf(
        await h.call(
          'org.createPrincipal',
          { idempotencyKey: key(), title: 'Bot', id: 'x' },
          { session: owner.session, tenant }
        )
      )
    ).toBe('COMMAND_INPUT_INVALID')
    expect(
      codeOf(
        await h.call(
          'org.createPrincipal',
          { idempotencyKey: key(), title: 'Bot' },
          { session: members.m.session, tenant }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    await grant(agent, { workspace: 'shop' }, 'write')
    expect(await h.store.kv.json(`t/${tenant}/grant/agent/${agent}/ws/shop`)).toBeDefined()
    expect(
      codeOf(
        await h.call(
          'org.issueToken',
          { principal: members.m.id, label: 'x', expiresInDays: 1 },
          { session: owner.session, tenant }
        )
      )
    ).toBe('PRINCIPAL_KIND_INVALID')
    const issued = await h.call(
      'org.issueToken',
      { principal: agent, label: 'ci', expiresInDays: 1 },
      { session: owner.session, tenant }
    )
    const token = issued.body.output.token as string
    expect(await h.store.kv.scan('id/agent-token/')).toHaveLength(1)
    expect(
      passed(
        await h.call(
          'draft.save',
          { idempotencyKey: key(), project: 'p1', expectedVersion: 0, changes: [] },
          { bearer: token, tenant, workspace: 'shop' }
        )
      )
    ).toBe(true)
    expect(
      (await h.call('org.listWorkspaces', {}, { bearer: token, tenant })).body.output.items.map(
        (row: { id: string }) => row.id
      )
    ).toEqual(['shop'])
    expect((await h.call('org.members', {}, { bearer: token, tenant })).status).toBe(200)
    expect(
      codeOf(
        await h.call(
          'org.invite',
          { idempotencyKey: key(), invites: [] },
          { bearer: token, tenant }
        )
      )
    ).toBe('COMMAND_AGENT_FORBIDDEN')
    expect(
      codeOf(
        await h.call(
          'release.publish',
          { idempotencyKey: key(), project: 'p1', env: 'dev' },
          { bearer: token, tenant, workspace: 'shop' }
        )
      )
    ).toBe('COMMAND_AGENT_FORBIDDEN')
    expect(
      codeOf(await h.call('org.listWorkspaces', {}, { bearer: token, tenant: 'othertenant' }))
    ).toBe('SCOPE_NOT_FOUND')
    expect(codeOf(await h.call('org.listWorkspaces', {}, { bearer: 'forged', tenant }))).toBe(
      'AUTH_REQUIRED'
    )
    expect(
      codeOf(
        await h.call(
          'org.issueToken',
          { principal: agent, label: 'x', expiresInDays: 1, environments: ['dev'] },
          { session: owner.session, tenant }
        )
      )
    ).toBe('COMMAND_INPUT_INVALID')
    const narrow = await h.call(
      'org.issueToken',
      {
        principal: agent,
        label: 'n',
        scope: { workspace: 'shop', project: 'p1' },
        expiresInDays: 1
      },
      { session: owner.session, tenant }
    )
    expect(
      codeOf(
        await h.call(
          'draft.get',
          { project: 'p2' },
          { bearer: narrow.body.output.token, tenant, workspace: 'shop' }
        )
      )
    ).toBe('SCOPE_NOT_FOUND')
    expect(await h.store.kv.scan(`t/${tenant}/idem/`)).not.toContainEqual(
      expect.objectContaining({
        value: expect.objectContaining({ body: expect.objectContaining({ token }) })
      })
    )
    await h.call(
      'org.removeMember',
      { idempotencyKey: key(), principal: agent },
      { session: owner.session, tenant }
    )
    expect(codeOf(await h.call('org.listWorkspaces', {}, { bearer: token, tenant }))).toBe(
      'AUTH_REQUIRED'
    )
  })

  it('limits personal tokens to their scope, access and tenant', async () => {
    const { h, tenant, members, grant, owner } = await fixture()
    const u = members.m
    await grant(u.id, { workspace: 'shop' }, 'admin')
    const a = await h.call(
      'auth.createPersonalToken',
      { label: 'A', scope: { workspace: 'shop' }, access: 'write', expiresInDays: 1 },
      { session: u.session, tenant }
    )
    const b = await h.call(
      'auth.createPersonalToken',
      { label: 'B', access: 'read', expiresInDays: 1 },
      { session: u.session, tenant }
    )
    expect(a.body.output.token).toMatch(/^pat_/)
    expect(a.body.output.expiresInSeconds).toBe(86400)
    for (const days of [0, 366, undefined])
      expect(
        codeOf(
          await h.call(
            'auth.createPersonalToken',
            { label: 'C', access: 'read', expiresInDays: days },
            { session: u.session, tenant }
          )
        )
      ).toBe('COMMAND_INPUT_INVALID')
    const listed = await h.call('auth.listPersonalTokens', {}, { session: u.session, tenant })
    expect(listed.text).not.toContain('pat_')
    expect(
      listed.body.output.items.find((item: { label: string }) => item.label === 'A')
    ).toMatchObject({
      label: 'A',
      createdAt: new Date(h.now).toISOString(),
      expiresInSeconds: 86400
    })
    expect(listed.text).not.toContain('expiresAt')
    const A = a.body.output.token as string
    const B = b.body.output.token as string
    expect(
      passed(
        await h.call(
          'release.publish',
          { idempotencyKey: key(), project: 'p1', env: 'prod' },
          { bearer: A, tenant, workspace: 'shop' }
        )
      )
    ).toBe(true)
    expect(
      codeOf(await h.call('draft.get', { project: 'q1' }, { bearer: A, tenant, workspace: 'ops' }))
    ).toBe('SCOPE_NOT_FOUND')
    expect(
      codeOf(
        await h.call(
          'draft.save',
          { idempotencyKey: key(), project: 'p1', expectedVersion: 0, changes: [] },
          { bearer: B, tenant, workspace: 'shop' }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await h.call(
          'auth.createPersonalToken',
          { label: 'X', access: 'read', expiresInDays: 1 },
          { bearer: A, tenant }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await h.call('editor.launch', { project: 'p1' }, { bearer: A, tenant, workspace: 'shop' })
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(codeOf(await h.call('auth.me', {}, { bearer: A }))).toBe('AUTH_FORBIDDEN')
    expect((await h.call('commands.list', {}, { bearer: A })).status).toBe(200)
    expect(codeOf(await h.call('auth.me', {}, { session: A }))).toBe('AUTH_REQUIRED')
    expect(
      codeOf(await h.call('org.listWorkspaces', {}, { bearer: A, tenant: 'othertenant' }))
    ).toBe('SCOPE_NOT_FOUND')
    // Revocation: own token, admin revokes others, members may not.
    const revokeOther = await h.call(
      'auth.revokePersonalToken',
      { idempotencyKey: key(), id: b.body.output.id },
      { session: members.n.session, tenant }
    )
    expect(codeOf(revokeOther)).toBe('AUTH_FORBIDDEN')
    expect(
      (
        await h.call(
          'auth.revokePersonalToken',
          { idempotencyKey: key(), id: b.body.output.id },
          { session: owner.session, tenant }
        )
      ).body.output
    ).toEqual({ removed: true })
    expect(
      (
        await h.call(
          'auth.revokePersonalToken',
          { idempotencyKey: key(), id: b.body.output.id },
          { session: u.session, tenant }
        )
      ).body.output
    ).toEqual({ removed: false })
    const audit = (
      await h.store.kv.scan<{ command: string; outcome: string; code?: string; principal: string }>(
        `t/${tenant}/audit/`
      )
    ).map((entry) => entry.value)
    expect(
      audit
        .filter((record) => record.command === 'auth.revokePersonalToken')
        .map((record) => [record.outcome, record.code])
    ).toEqual([
      // Newest first.
      ['ok', undefined],
      ['ok', undefined],
      ['rejected', 'AUTH_FORBIDDEN']
    ])
    expect(JSON.stringify(audit)).not.toContain('pat_')
    expect(await h.store.kv.scan(`id/account-audit/${u.id}/`)).toEqual([])
    // Expiry.
    h.advance(86400000 + 1000)
    expect(
      codeOf(await h.call('draft.get', { project: 'p1' }, { bearer: A, tenant, workspace: 'shop' }))
    ).toBe('AUTH_REQUIRED')
  })

  it('lists callable commands for any authenticated caller and refuses app-only callers', async () => {
    const { h, tenant, owner } = await fixture()
    const session = await h.request('GET', '/commands', undefined, { session: owner.session })
    expect(session.status).toBe(200)
    const names = session.body.commands as { name: string }[]
    expect(names.some((entry) => entry.name === 'auth.me')).toBe(true)
    expect(names.some((entry) => entry.name === 'org.bootstrap')).toBe(false)
    const tenantLevel = await h.call('commands.list', {}, { session: owner.session, tenant })
    expect(
      tenantLevel.body.output.commands.some(
        (entry: { name: string }) => entry.name === 'org.invite'
      )
    ).toBe(true)
    const appOnly = await h.call(
      'commands.list',
      {},
      { appClient: await h.appClient('console'), origin: null }
    )
    expect(codeOf(appOnly)).toBe('AUTH_REQUIRED')
    expect(codeOf(await h.call('commands.list', {}, { origin: null }))).toBe('AUTH_REQUIRED')
  })
})
