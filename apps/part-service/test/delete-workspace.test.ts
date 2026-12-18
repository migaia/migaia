/**
 * Deleting a workspace (`org.deleteWorkspace`):
 *
 * - Only a workspace admin may delete, and only after typing the workspace id;
 * - A workspace that still has projects is refused, naming how many;
 * - Deleting removes the workspace's record, grants, materials and projects waiting for purge, keeps
 *   the rest of the organization, and leaves an entry in the organization's audit log.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { GovernanceService } from '../src/governance.ts'
import { StoreKey } from '../src/text.ts'
import { codeOf, Harness, key } from './identity/harness.ts'

/** Harnesses to close after each test. */
const open: Harness[] = []

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** A team organization `Acme` with workspaces `shop` and `shop-2`, owned by `o@x.io`. */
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
  for (const id of ['shop', 'shop-2'])
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id, title: id },
      { session: owner.session, tenant }
    )
  return { h, owner, tenant }
}

/** Creates project `id` in `workspace`. */
async function project(
  h: Harness,
  session: string,
  tenant: string,
  workspace: string,
  id: string
): Promise<void> {
  /** Answer. */
  const answer = await h.call(
    'org.createProject',
    { idempotencyKey: key(), id, title: id },
    { session, tenant, workspace }
  )
  if (answer.status !== 200) throw new Error(answer.text)
}

/** Workspace ids `session` sees in `tenant`. */
async function listed(h: Harness, session: string, tenant: string): Promise<string[]> {
  const answer = await h.call('org.listWorkspaces', {}, { session, tenant })
  return (answer.body.output.items as { readonly id: string }[]).map((item) => item.id)
}

describe('org.deleteWorkspace', () => {
  it('refuses an id that does not match, on the confirm field', async () => {
    const { h, owner, tenant } = await acme()
    const answer = await h.call(
      'org.deleteWorkspace',
      { confirm: 'Shop' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect(codeOf(answer)).toBe('COMMAND_INPUT_INVALID')
    expect(JSON.stringify(answer.body)).toContain('confirm')
    expect(await listed(h, owner.session, tenant)).toEqual(['shop', 'shop-2'])
  })

  it('refuses while projects remain and says how many', async () => {
    const { h, owner, tenant } = await acme()
    await project(h, owner.session, tenant, 'shop', 'site')
    await project(h, owner.session, tenant, 'shop', 'blog')
    const answer = await h.call(
      'org.deleteWorkspace',
      { confirm: 'shop' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect(answer.status).toBe(409)
    expect(codeOf(answer)).toBe('WORKSPACE_NOT_EMPTY')
    expect(answer.body.projects).toBe(2)
    expect(await listed(h, owner.session, tenant)).toEqual(['shop', 'shop-2'])
  })

  it('refuses a member who may only write to the workspace', async () => {
    const { h, owner, tenant } = await acme()
    const member = await h.signup('m@x.io', 'M')
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'm@x.io', role: 'member' }] },
      { session: owner.session, tenant }
    )
    /** Invite token. */
    const token = (await h.outbox()).at(-1)?.link?.split('/invite/')[1] as string
    await h.call('org.acceptInvite', { idempotencyKey: key(), token }, { session: member.session })
    await h.call(
      'org.grant',
      {
        idempotencyKey: key(),
        principal: member.id,
        scope: { workspace: 'shop' },
        access: 'write'
      },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    const answer = await h.call(
      'org.deleteWorkspace',
      { confirm: 'shop' },
      { session: member.session, tenant, workspace: 'shop' }
    )
    expect(answer.status).toBe(403)
  })

  it('removes everything of the workspace and nothing of its neighbour', async () => {
    const { h, owner, tenant } = await acme()
    /** Governance records of both workspaces and of a project in the deleted one. */
    const governance = new GovernanceService()
    for (const target of [
      { scope: 'workspace', workspace: 'shop' },
      { scope: 'project', workspace: 'shop', project: 'old' },
      { scope: 'workspace', workspace: 'shop-2' }
    ] as const)
      await governance.upsert(
        h.store.kv,
        tenant,
        {
          ...target,
          id: 'order',
          name: 'Order',
          source:
            "import { defineModel } from '@migaia/part-host'\nexport default defineModel({ id: 'string' })"
        },
        owner.id,
        '2026-12-18T00:00:00Z'
      )
    await project(h, owner.session, tenant, 'shop-2', 'kept')
    // A project deleted and waiting for purge.
    await project(h, owner.session, tenant, 'shop', 'old')
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'old', confirm: 'old' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect((await h.store.kv.scan('purge/')).length).toBe(1)

    const answer = await h.call(
      'org.deleteWorkspace',
      { confirm: 'shop' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect(answer.status).toBe(200)
    expect(answer.body.output).toEqual({ ok: true })
    expect(await listed(h, owner.session, tenant)).toEqual(['shop-2'])
    expect(await h.store.kv.scan('purge/')).toEqual([])

    /** Keys still naming the workspace: only the audit log and expiring idempotency records may. */
    const left = (await h.store.kv.scan(`${StoreKey.tenant.scope(tenant)}/`))
      .map((entry) => entry.key.slice(StoreKey.tenant.scope(tenant).length + 1))
      .filter((name) => /(^|[/~])shop([/~]|$)/.test(name) && !/^(audit|idem)/.test(name))
    expect(left).toEqual([])
    expect(
      (await governance.list(h.store.kv, tenant)).map((asset) => [asset.scope, asset.workspace])
    ).toEqual([['workspace', 'shop-2']])
    /** The neighbour's project still answers. */
    const kept = await h.call(
      'org.listProjects',
      {},
      { session: owner.session, tenant, workspace: 'shop-2' }
    )
    expect(kept.body.output.items).toHaveLength(1)

    /** The organization's log says who deleted which workspace. */
    const audit = await h.store.kv.scan<{ readonly command?: string }>(
      StoreKey.tenant.auditPrefix(tenant)
    )
    expect(audit.filter((entry) => entry.value.command === 'org.deleteWorkspace')).toHaveLength(1)
  })

  it('lets the same id be used again, without the old access', async () => {
    const { h, owner, tenant } = await acme()
    const target = { session: owner.session, tenant, workspace: 'shop' }
    await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)
    const again = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'Shop' },
      { session: owner.session, tenant }
    )
    expect(again.status).toBe(200)
    const projects = await h.call('org.listProjects', {}, target)
    expect(projects.body.output.items).toEqual([])
  })
})
