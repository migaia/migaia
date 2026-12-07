import { afterEach, describe, expect, it } from 'vitest'
import type { ICommandHandlers } from '../../src/commands/context.ts'
import { codeOf, EDITOR, Harness, key, PASSWORD } from './harness.ts'

/** Harnesses to close. */
const open: Harness[] = []

afterEach(async () => {
  for (const harness of open.splice(0)) await harness.close()
})

/** Catalog-org commands of later batches: record that a call reached the handler. */
const REACHED: ICommandHandlers = Object.fromEntries(
  [
    'draft.save',
    'draft.get',
    'material.list',
    'material.create',
    'draft.conflicts',
    'audit.list',
    'org.deleteProject',
    'history.annotate'
  ].map((name) => [name, { run: async () => ({ output: { reached: true } }) }])
)

/** True when a call got past the permission gate. */
function passed(answer: { status: number; body: { error?: { code: string } } }): boolean {
  return (
    answer.status === 200 ||
    !['SCOPE_NOT_FOUND', 'AUTH_FORBIDDEN', 'AUTH_REQUIRED', 'COMMAND_AGENT_FORBIDDEN'].includes(
      answer.body.error?.code ?? ''
    )
  )
}

/** Tenant owner O with workspaces shop (p1, p2) and ops; member U with `shop` write. */
async function fixture() {
  const h = await Harness.open({ handlers: REACHED })
  open.push(h)
  const editorClient = await h.appClient('editor')
  const owner = await h.signup('o@x.io', 'O')
  const tenant = owner.id
  const user = await h.signup('u@x.io', 'U')
  await h.call(
    'org.invite',
    { idempotencyKey: key(), invites: [{ email: 'u@x.io', role: 'member' }] },
    { session: owner.session, tenant }
  )
  const token = (await h.outbox()).at(-1)?.link?.split('/invite/')[1] as string
  await h.call('org.acceptInvite', { idempotencyKey: key(), token }, { session: user.session })
  for (const workspace of ['shop', 'ops'])
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: workspace, title: workspace },
      { session: owner.session, tenant }
    )
  for (const project of ['p1', 'p2'])
    h.facts.set(tenant, 'shop', { id: project, createdBy: owner.id, state: 'active' })
  await h.call(
    'org.grant',
    { idempotencyKey: key(), principal: user.id, scope: { workspace: 'shop' }, access: 'write' },
    { session: owner.session, tenant, workspace: 'shop' }
  )
  /** Launches and redeems an editor session for `session` on `project`. */
  const enter = async (session: string, project = 'p1') => {
    const launched = await h.call(
      'editor.launch',
      { project },
      { session, tenant, workspace: 'shop' }
    )
    const ticket = (launched.body.output?.url as string | undefined)?.split('#ticket=')[1] as string
    const redeemed = await h.call(
      'editor.redeem',
      { ticket },
      { appClient: editorClient, origin: null }
    )
    return {
      launched,
      redeemed,
      ticket,
      session: redeemed.headers.get('ts-session-set') as string
    }
  }
  return { h, owner, tenant, user, editorClient, enter }
}

describe('editor entry', () => {
  it('launches a 60-second ticket and redeems it into an 8-hour editor session', async () => {
    const { h, user, tenant, enter, editorClient } = await fixture()
    const { launched, redeemed, session } = await enter(user.session)
    expect(launched.body.output.url.startsWith(`${EDITOR}/launch#ticket=`)).toBe(true)
    expect(launched.body.output.expiresInSeconds).toBe(60)
    expect(redeemed.body.output).toMatchObject({
      tenant,
      workspace: 'shop',
      project: 'p1',
      access: 'write',
      user: { id: user.id, displayName: 'U' }
    })
    expect(redeemed.headers.get('ts-session-max-age')).toBe('28800')
    expect(redeemed.text).not.toContain(session)
    expect(
      passed(
        await h.call(
          'draft.save',
          { idempotencyKey: key(), project: 'p1', expectedVersion: 0, changes: [] },
          { session, tenant, workspace: 'shop', origin: EDITOR }
        )
      )
    ).toBe(true)
    const me = await h.call('auth.me', {}, { session, partAppClient: editorClient, origin: null })
    expect(me.body.output.editor).toEqual({
      tenant,
      workspace: 'shop',
      project: 'p1',
      access: 'write'
    })
    expect(
      codeOf(
        await h.call(
          'editor.redeem',
          { ticket: 'z'.repeat(43) },
          { appClient: 'bogus', origin: null }
        )
      )
    ).toBe('AUTH_REQUIRED')
  })

  it('answers every failed redemption with the same TICKET_INVALID and consumes the ticket', async () => {
    const { h, user, tenant, enter, editorClient, owner } = await fixture()
    const consoleClient = await h.appClient('console')
    const answers: { status: number; text: string }[] = []
    // Replay.
    const first = await enter(user.session)
    answers.push(
      await h.call(
        'editor.redeem',
        { ticket: first.ticket },
        { appClient: editorClient, origin: null }
      )
    )
    // Expired.
    const expired = await h.call(
      'editor.launch',
      { project: 'p1' },
      { session: user.session, tenant, workspace: 'shop' }
    )
    h.advance(61000)
    answers.push(
      await h.call(
        'editor.redeem',
        { ticket: expired.body.output.url.split('#ticket=')[1] },
        { appClient: editorClient, origin: null }
      )
    )
    // Unknown, and the wrong app client.
    answers.push(
      await h.call(
        'editor.redeem',
        { ticket: 'q'.repeat(43) },
        { appClient: editorClient, origin: null }
      )
    )
    const wrongApp = await h.call(
      'editor.launch',
      { project: 'p1' },
      { session: user.session, tenant, workspace: 'shop' }
    )
    expect(
      codeOf(
        await h.call(
          'editor.redeem',
          { ticket: wrongApp.body.output.url.split('#ticket=')[1] },
          { appClient: consoleClient, origin: null }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    // Parent logged out.
    const fresh = (await h.call('auth.login', { email: 'u@x.io', password: PASSWORD })).headers.get(
      'ts-session-set'
    ) as string
    const orphan = await h.call(
      'editor.launch',
      { project: 'p1' },
      { session: fresh, tenant, workspace: 'shop' }
    )
    await h.call('auth.logout', { idempotencyKey: key() }, { session: fresh })
    answers.push(
      await h.call(
        'editor.redeem',
        { ticket: orphan.body.output.url.split('#ticket=')[1] },
        { appClient: editorClient, origin: null }
      )
    )
    // Lost read access.
    const lost = await h.call(
      'editor.launch',
      { project: 'p1' },
      { session: user.session, tenant, workspace: 'shop' }
    )
    await h.call(
      'org.revoke',
      { idempotencyKey: key(), principal: user.id, scope: { workspace: 'shop' }, access: 'write' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    answers.push(
      await h.call(
        'editor.redeem',
        { ticket: lost.body.output.url.split('#ticket=')[1] },
        { appClient: editorClient, origin: null }
      )
    )
    for (const answer of answers) {
      expect(answer.status).toBe(404)
      expect(answer.text).toBe(answers[0]?.text)
    }
    // Redemptions are audited in the ticket's tenant with the ticket's user as principal.
    const redeems = (
      await h.store.kv.scan<{ command: string; outcome: string; principal: string }>(
        `t/${tenant}/audit/`
      )
    )
      .map((entry) => entry.value)
      .filter((record) => record.command === 'editor.redeem')
    expect(redeems.filter((record) => record.outcome === 'ok')).toHaveLength(1)
    expect(redeems.filter((record) => record.outcome === 'rejected').length).toBeGreaterThanOrEqual(
      3
    )
    expect(redeems.every((record) => record.principal === user.id)).toBe(true)
    // Only the ticket refused at the credential gate (wrong app client) is still unread.
    expect(await h.store.kv.scan('id/ticket/')).toHaveLength(1)
  })

  it('confines editor sessions to the bound project', async () => {
    const { h, tenant, user, enter, editorClient } = await fixture()
    const { session } = await enter(user.session)
    const opts = { session, tenant, workspace: 'shop', partAppClient: editorClient, origin: null }
    expect(
      passed(
        await h.call(
          'draft.save',
          { idempotencyKey: key(), project: 'p1', expectedVersion: 0, changes: [] },
          opts
        )
      )
    ).toBe(true)
    expect(passed(await h.call('material.list', { project: 'p1' }, opts))).toBe(true)
    expect(codeOf(await h.call('draft.get', { project: 'p2' }, opts))).toBe('SCOPE_NOT_FOUND')
    expect(
      codeOf(await h.call('draft.get', { project: 'p1' }, { ...opts, workspace: 'ops' }))
    ).toBe('SCOPE_NOT_FOUND')
    for (const name of ['draft.conflicts', 'audit.list', 'org.grant'])
      expect(codeOf(await h.call(name, { idempotencyKey: key() }, opts))).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await h.call(
          'material.create',
          { idempotencyKey: key(), scope: { level: 'workspace', id: 'shop' } },
          opts
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await h.call(
          'org.deleteProject',
          { idempotencyKey: key(), project: 'p1', confirm: 'p1' },
          opts
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(codeOf(await h.call('editor.launch', { project: 'p1' }, opts))).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await h.call(
          'org.invite',
          { idempotencyKey: key(), invites: [] },
          { ...opts, workspace: undefined }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await h.call(
          'auth.listSessions',
          {},
          { session, partAppClient: editorClient, origin: null }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      (await h.call('auth.me', {}, { session, partAppClient: editorClient, origin: null })).status
    ).toBe(200)
    // Byte routes: credential kind before scope.
    expect(
      (
        await h.request('PUT', `/t/${tenant}/w/shop/p/p1/assets/abc`, 'x', {
          session,
          origin: EDITOR
        })
      ).body.error?.code
    ).toBe('AUTH_FORBIDDEN')
    expect(
      (
        await h.request('PUT', `/t/${tenant}/w/shop/p/p9/assets/abc`, 'x', {
          session,
          origin: EDITOR
        })
      ).body.error?.code
    ).toBe('AUTH_FORBIDDEN')
    expect(
      (
        await h.request('GET', `/t/${tenant}/w/shop/p/p2/tree`, undefined, {
          session,
          origin: null
        })
      ).body.error?.code
    ).toBe('SCOPE_NOT_FOUND')
    // The person in the editor reads who changed the bound project, takes a change back, and tells
    // its agent what they view and what the preview reported. This fixture stores no project
    // record, so reaching the project check (SCOPE_NOT_FOUND) shows the route let the session in.
    expect(
      (
        await h.request('GET', `/t/${tenant}/w/shop/p/p1/tree/changes`, undefined, {
          session,
          origin: null
        })
      ).status
    ).toBe(200)
    expect(
      (
        await h.request(
          'POST',
          `/t/${tenant}/w/shop/p/p1/tree/undo`,
          { rev: 1 },
          { session, origin: EDITOR }
        )
      ).body.error?.code
    ).toBe('COMMAND_INPUT_INVALID')
    for (const [route, body] of [
      ['agent/viewing', { page: 'home', selected: [] }],
      ['preview/problem', { kind: 'error', message: 'boom' }]
    ] as const)
      expect(
        (
          await h.request('POST', `/t/${tenant}/w/shop/p/p1/${route}`, body, {
            session,
            origin: EDITOR
          })
        ).body.error?.code
      ).toBe('SCOPE_NOT_FOUND')
    // Without an app client, the console origin is not the editor session's origin.
    expect(codeOf(await h.call('auth.me', {}, { session }))).toBe('ORIGIN_REJECTED')
  })

  it('ends editor sessions with their parent, on removal, and recomputes access each request', async () => {
    const { h, tenant, user, enter, owner, editorClient } = await fixture()
    const first = await enter(user.session)
    const opts = { tenant, workspace: 'shop', partAppClient: editorClient, origin: null }
    // Downgrade to read: writes refused, auth.me reports read.
    await h.call(
      'org.revoke',
      { idempotencyKey: key(), principal: user.id, scope: { workspace: 'shop' }, access: 'write' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    await h.call(
      'org.grant',
      { idempotencyKey: key(), principal: user.id, scope: { workspace: 'shop' }, access: 'read' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect(
      (
        await h.call(
          'auth.me',
          {},
          { session: first.session, partAppClient: editorClient, origin: null }
        )
      ).body.output.editor.access
    ).toBe('read')
    expect(
      codeOf(
        await h.call(
          'draft.save',
          { idempotencyKey: key(), project: 'p1', expectedVersion: 0, changes: [] },
          { ...opts, session: first.session }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    // Sliding: 3 minutes no header, 10 minutes header.
    h.advance(3 * 60000)
    expect(
      (
        await h.call('draft.get', { project: 'p1' }, { ...opts, session: first.session })
      ).headers.get('ts-session-max-age')
    ).toBeNull()
    h.advance(7 * 60000)
    expect(
      (
        await h.call('draft.get', { project: 'p1' }, { ...opts, session: first.session })
      ).headers.get('ts-session-max-age')
    ).toBe('28800')
    // Removal from the tenant deletes its editor sessions.
    await h.call(
      'org.removeMember',
      { idempotencyKey: key(), principal: user.id },
      { session: owner.session, tenant }
    )
    expect(
      codeOf(
        await h.call(
          'auth.me',
          {},
          { session: first.session, partAppClient: editorClient, origin: null }
        )
      )
    ).toBe('AUTH_REQUIRED')
    // Parent logout ends the child.
    const own = await enter(owner.session)
    await h.call('auth.logout', { idempotencyKey: key() }, { session: owner.session })
    expect(
      codeOf(
        await h.call(
          'auth.me',
          {},
          { session: own.session, partAppClient: editorClient, origin: null }
        )
      )
    ).toBe('AUTH_REQUIRED')
    // Project delete side.
    const login = (await h.call('auth.login', { email: 'o@x.io', password: PASSWORD })).headers.get(
      'ts-session-set'
    ) as string
    const bound = await enter(login, 'p2')
    await h.store.transaction((tx) =>
      h.service.identity.sessions.revokeProject(tx, tenant, 'shop', 'p2')
    )
    expect(
      codeOf(
        await h.call(
          'auth.me',
          {},
          { session: bound.session, partAppClient: editorClient, origin: null }
        )
      )
    ).toBe('AUTH_REQUIRED')
  })
})
