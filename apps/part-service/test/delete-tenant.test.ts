/**
 * Deleting an organization (`org.deleteTenant`):
 *
 * - Only an owner may delete, and only after typing the organization's name;
 * - A personal space cannot be deleted;
 * - An organization that still has projects is refused, naming how many;
 * - Deleting removes every key of the organization, its members' access (memberships, sessions in it,
 *   personal tokens for it), its agents and their tokens, pending invitations, and projects waiting
 *   for purge.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { StoreKey } from '../src/text.ts'
import { codeOf, Harness, key } from './identity/harness.ts'

/** Harnesses to close after each test. */
const open: Harness[] = []

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** A team organization `Acme` with workspace `shop`, owned by `o@x.io`. */
async function acme() {
  /** Harness. */
  const h = await Harness.open({ catalogFacts: true })
  open.push(h)
  /** Owner. */
  const owner = await h.signup('o@x.io', 'O')
  /** Created tenant id. */
  const tenant = (
    await h.call(
      'org.createTenant',
      { idempotencyKey: key(), name: 'Acme' },
      { session: owner.session }
    )
  ).body.output.tenant.id as string
  await h.call(
    'org.createWorkspace',
    { idempotencyKey: key(), id: 'shop', title: 'Shop' },
    { session: owner.session, tenant }
  )
  return { h, owner, tenant }
}

/** Creates project `id` in workspace `shop`. */
async function project(h: Harness, session: string, tenant: string, id: string): Promise<void> {
  /** Answer. */
  const answer = await h.call(
    'org.createProject',
    { idempotencyKey: key(), id, title: id },
    { session, tenant, workspace: 'shop' }
  )
  if (answer.status !== 200) throw new Error(answer.text)
}

describe('org.deleteTenant', () => {
  it('refuses a name that does not match, on the confirm field', async () => {
    const { h, owner, tenant } = await acme()
    /** Answer. */
    const answer = await h.call(
      'org.deleteTenant',
      { confirm: 'acme' },
      { session: owner.session, tenant }
    )
    expect(codeOf(answer)).toBe('COMMAND_INPUT_INVALID')
    expect(JSON.stringify(answer.body)).toContain('confirm')
    expect(await h.store.kv.json(StoreKey.identity.principal('org', tenant))).toBeDefined()
  })

  it('refuses while projects remain and says how many', async () => {
    const { h, owner, tenant } = await acme()
    await project(h, owner.session, tenant, 'site')
    await project(h, owner.session, tenant, 'blog')
    /** Answer. */
    const answer = await h.call(
      'org.deleteTenant',
      { confirm: 'Acme' },
      { session: owner.session, tenant }
    )
    expect(answer.status).toBe(409)
    expect(codeOf(answer)).toBe('TENANT_NOT_EMPTY')
    expect(answer.body.projects).toBe(2)
    expect(await h.store.kv.json(StoreKey.identity.principal('org', tenant))).toBeDefined()
  })

  it('refuses an admin who is not an owner', async () => {
    const { h, owner, tenant } = await acme()
    /** Admin. */
    const admin = await h.signup('a@x.io', 'A')
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'a@x.io', role: 'admin' }] },
      { session: owner.session, tenant }
    )
    /** Invite token. */
    const token = (await h.outbox()).at(-1)?.link?.split('/invite/')[1] as string
    await h.call('org.acceptInvite', { idempotencyKey: key(), token }, { session: admin.session })
    /** Answer. */
    const answer = await h.call(
      'org.deleteTenant',
      { confirm: 'Acme' },
      { session: admin.session, tenant }
    )
    expect(answer.status).toBe(403)
  })

  it('refuses a personal space', async () => {
    /** Harness. */
    const h = await Harness.open({ catalogFacts: true })
    open.push(h)
    /** User. */
    const user = await h.signup('p@x.io', 'P')
    /** Answer. */
    const answer = await h.call(
      'org.deleteTenant',
      { confirm: 'P' },
      { session: user.session, tenant: user.id }
    )
    expect(codeOf(answer)).toBe('TENANT_PERSONAL')
  })

  it('removes the organization with its members, agents, invitations and deleted projects', async () => {
    const { h, owner, tenant } = await acme()
    // A member with a personal token for this organization.
    const member = await h.signup('m@x.io', 'M')
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'm@x.io', role: 'member' }] },
      { session: owner.session, tenant }
    )
    /** Member invite token. */
    const memberToken = (await h.outbox()).at(-1)?.link?.split('/invite/')[1] as string
    await h.call(
      'org.acceptInvite',
      { idempotencyKey: key(), token: memberToken },
      { session: member.session }
    )
    await h.call(
      'auth.createPersonalToken',
      { label: 'cli', access: 'read', expiresInDays: 1 },
      { session: member.session, tenant }
    )
    // An agent with a token.
    const agent = (
      await h.call(
        'org.createPrincipal',
        { idempotencyKey: key(), title: 'Bot' },
        { session: owner.session, tenant }
      )
    ).body.output.principal.id as string
    await h.call(
      'org.issueToken',
      { principal: agent, label: 'bot', expiresInDays: 1 },
      { session: owner.session, tenant }
    )
    // A pending invitation.
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'later@x.io', role: 'member' }] },
      { session: owner.session, tenant }
    )
    // A project deleted and waiting for purge.
    await project(h, owner.session, tenant, 'old')
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'old', confirm: 'old' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect((await h.store.kv.scan('purge/')).length).toBe(1)

    /** Answer. */
    const answer = await h.call(
      'org.deleteTenant',
      { confirm: 'Acme' },
      { session: owner.session, tenant }
    )
    expect(answer.status).toBe(200)
    expect(answer.body.output).toEqual({ ok: true })

    /** Keys left anywhere that name the tenant. */
    const left = (await h.store.kv.scan('')).filter((entry) =>
      entry.key.includes(encodeURIComponent(tenant))
    )
    expect(left.map((entry) => entry.key)).toEqual([])
    expect(await h.store.kv.scan('id/invite-token/')).toEqual([])
    expect(await h.store.kv.scan('id/agent-token/')).toEqual([])
    expect(await h.store.kv.scan('id/pat/')).toEqual([])
    expect(await h.store.kv.json(StoreKey.identity.principal('agent', agent))).toBeUndefined()
    expect(await h.store.kv.scan('purge/')).toEqual([])

    // Both users keep their accounts and sessions; the organization is gone from their lists.
    for (const user of [owner, member]) {
      /** Account. */
      const me = await h.call('auth.me', {}, { session: user.session })
      expect(me.status).toBe(200)
      expect(JSON.stringify(me.body.output.tenants)).not.toContain(tenant)
    }
  })
})
