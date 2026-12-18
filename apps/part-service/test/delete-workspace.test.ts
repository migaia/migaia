/**
 * Deleting a workspace (`org.deleteWorkspace`):
 *
 * - Only a workspace admin may delete, and only after typing the workspace id;
 * - A workspace that still has projects is refused, naming how many;
 * - Deleting removes the workspace's record, grants, materials and projects waiting for purge, keeps
 *   the rest of the organization, and leaves an entry in the organization's audit log.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { hashBytes } from '@migaia/part-contract'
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

  it('takes the tokens and invited access of the workspace, so a new one with its id starts clean', async () => {
    const { h, owner, tenant } = await acme()
    const target = { session: owner.session, tenant, workspace: 'shop' }
    /** Personal tokens limited to each workspace. */
    const tokens = await Promise.all(
      ['shop', 'shop-2'].map(async (id) => {
        const answer = await h.call(
          'auth.createPersonalToken',
          { label: id, access: 'write', expiresInDays: 1, scope: { workspace: id } },
          { session: owner.session, tenant }
        )
        return answer.body.output.token as string
      })
    )
    /** Agent with a token limited to the workspace. */
    const agent = await h.call(
      'org.createPrincipal',
      { idempotencyKey: key(), title: 'Bot' },
      { session: owner.session, tenant }
    )
    await h.call(
      'org.grant',
      {
        idempotencyKey: key(),
        principal: agent.body.output.principal.id,
        scope: { workspace: 'shop' },
        access: 'write'
      },
      target
    )
    await h.call(
      'org.issueToken',
      {
        principal: agent.body.output.principal.id,
        label: 'ci',
        expiresInDays: 1,
        scope: { workspace: 'shop' }
      },
      { session: owner.session, tenant }
    )
    expect(await h.store.kv.scan('id/agent-token/')).toHaveLength(1)
    /** A pending invitation that promises access to both workspaces. */
    const guest = await h.signup('g@x.io', 'G')
    await h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          {
            email: 'g@x.io',
            role: 'member',
            grants: ['shop', 'shop-2'].map((id) => ({
              scope: { workspace: id },
              access: 'write'
            }))
          }
        ]
      },
      { session: owner.session, tenant }
    )
    const link = (await h.outbox()).at(-1)?.link?.split('/invite/')[1] as string

    expect((await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)).status).toBe(200)
    const again = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'Shop' },
      { session: owner.session, tenant }
    )
    expect(again.status).toBe(200)

    const read = (bearer: string, workspace: string) =>
      h.call('org.listProjects', {}, { bearer, tenant, workspace })
    expect((await read(tokens[0] as string, 'shop')).status).toBe(401)
    expect((await read(tokens[1] as string, 'shop-2')).status).toBe(200)
    expect(await h.store.kv.scan('id/agent-token/')).toEqual([])
    const accepted = await h.call(
      'org.acceptInvite',
      { idempotencyKey: key(), token: link },
      { session: guest.session }
    )
    expect(accepted.body.output.grants.map((grant: { scope: unknown }) => grant.scope)).toEqual([
      { workspace: 'shop-2' }
    ])
  })

  it('leaves no image bytes of its purged projects behind', async () => {
    const { h, owner, tenant } = await acme()
    const target = { session: owner.session, tenant, workspace: 'shop' }
    await project(h, owner.session, tenant, 'shop', 'site')
    /** Smallest PNG head the service accepts. */
    const bytes = new Uint8Array(40)
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
    bytes[19] = 8
    bytes[23] = 8
    const hash = await hashBytes(bytes)
    const uploaded = await h.request('PUT', `/t/${tenant}/w/shop/p/site/assets/${hash}`, bytes, {
      session: owner.session,
      headers: { 'content-type': 'image/png', 'ts-asset-name': 'logo.png' }
    })
    expect(uploaded.status).toBe(200)
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'site', confirm: 'site' },
      target
    )
    expect(await h.store.kv.bytes(StoreKey.org.assetBlob(tenant, hash))).not.toBeNull()
    await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)
    expect(await h.store.kv.bytes(StoreKey.org.assetBlob(tenant, hash))).toBeNull()
  })

  it('frees the name of an organization library that was kept in the workspace', async () => {
    const { h, owner, tenant } = await acme()
    const create = (workspace: string) =>
      h.request(
        'POST',
        `/t/${tenant}/w/${workspace}/libraries`,
        { id: 'ui-kit', scope: 'tenant' },
        { session: owner.session }
      )
    expect((await create('shop')).status).toBe(200)
    const target = { session: owner.session, tenant, workspace: 'shop' }
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'ui-kit', confirm: 'ui-kit' },
      target
    )
    expect((await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)).status).toBe(200)
    expect((await create('shop-2')).status).toBe(200)
  })

  it('admits no write that was already waved through when the workspace went', async () => {
    const { h, owner, tenant } = await acme()
    const source =
      "import { defineModel } from '@migaia/part-host'\nexport default defineModel({ id: 'string' })"
    await project(h, owner.session, tenant, 'shop-2', 'origin')
    /** Writers into workspace `w`, one per way in. */
    const writers: ((w: string) => Promise<unknown>)[] = [
      (w) =>
        h.call(
          'org.createProject',
          { idempotencyKey: key(), id: 'late', title: 'late' },
          { session: owner.session, tenant, workspace: w }
        ),
      (w) =>
        h.request(
          'POST',
          `/t/${tenant}/cmd/governance.upsert`,
          { input: { scope: 'workspace', workspace: w, id: 'order', name: 'Order', source } },
          { session: owner.session }
        ),
      (w) =>
        h.request(
          'POST',
          `/t/${tenant}/w/${w}/libraries`,
          { id: 'late-lib', scope: 'workspace' },
          { session: owner.session }
        ),
      (w) =>
        h.request(
          'POST',
          `/t/${tenant}/w/${w}/presets`,
          { id: 'late-preset', name: 'Late' },
          { session: owner.session }
        ),
      (w) =>
        h.request(
          'POST',
          `/t/${tenant}/w/shop-2/p/origin/copy`,
          { targetWorkspaceId: w, targetProjectId: 'late-copy', title: 'Late' },
          { session: owner.session }
        )
    ]
    /** Keys left under workspaces that no longer exist, as `<writer>:<key>`. */
    const orphans: string[] = []
    for (const [writer, write] of writers.entries())
      // Start the writer a little later each round, so it lands on every side of the delete.
      for (let delay = 0; delay < 24; delay += 1) {
        /** Workspace of this round. */
        const id = `w${writer}-${delay}`
        await h.call(
          'org.createWorkspace',
          { idempotencyKey: key(), id, title: id },
          { session: owner.session, tenant }
        )
        const gone = h.call(
          'org.deleteWorkspace',
          { confirm: id },
          { session: owner.session, tenant, workspace: id }
        )
        for (let tick = 0; tick < delay * 2; tick += 1) await Promise.resolve()
        const [deleted] = await Promise.all([gone, write(id)])
        if (deleted.status !== 200) continue
        for (const prefix of [
          `${StoreKey.workspaceScope(tenant, id)}/`,
          `${StoreKey.tenant.scope(tenant)}/gov/workspace/${id}/`
        ])
          for (const entry of await h.store.kv.scan(prefix)) orphans.push(`${writer}:${entry.key}`)
      }
    expect(
      orphans.map((name) => name.slice(0, 1)).filter((w, i, all) => all.indexOf(w) === i)
    ).toEqual([])
  }, 60000)
})
