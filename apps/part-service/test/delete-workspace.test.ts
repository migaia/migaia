/**
 * Deleting a workspace (`org.deleteWorkspace`):
 *
 * - Only a workspace admin may delete, and only after typing the workspace id;
 * - A workspace that still has projects is refused, naming how many;
 * - Deleting hides the workspace at once and keeps everything of it for 30 days, in which a workspace
 *   admin may restore it as it was; its id stays taken meanwhile;
 * - After that the purge removes its record, grants, materials, presets and projects, keeps the rest
 *   of the organization, and leaves entries in the organization's audit log.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { hashBytes } from '@migaia/part-contract'
import { GovernanceService } from '../src/governance.ts'
import type { IInviteRecord } from '../src/identity/types.ts'
import { StoreKey } from '../src/text.ts'
import { liveCount, workspaceProjects } from '../src/tenant-delete.ts'
import { codeOf, Harness, key, PASSWORD } from './identity/harness.ts'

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

/** Lets the 30 days pass, runs the purge and signs the owner in again; returns the session. */
async function purgeDue(h: Harness): Promise<string> {
  h.advance(30 * 86400000 + 1000)
  await h.service.purge.run()
  const login = await h.call('auth.login', { email: 'o@x.io', password: PASSWORD })
  return login.headers.get('ts-session-set') as string
}

/** Stores preset `house` in `workspace`. */
async function preset(h: Harness, session: string, tenant: string, workspace: string) {
  const answer = await h.request(
    'POST',
    `/t/${tenant}/w/${workspace}/presets`,
    { id: 'house', name: 'House' },
    { session }
  )
  if (answer.status !== 200) throw new Error(answer.text)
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

  it('hides the workspace at once, then removes everything of it and nothing of its neighbour', async () => {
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
    for (const id of ['shop', 'shop-2']) await preset(h, owner.session, tenant, id)

    const answer = await h.call(
      'org.deleteWorkspace',
      { confirm: 'shop' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect(answer.status).toBe(200)
    expect(answer.body.output).toEqual({ ok: true })
    expect(await listed(h, owner.session, tenant)).toEqual(['shop-2'])
    /** Organization-wide listings leave its assets out from now on. */
    const assets = () => governance.list(h.store.kv, tenant)
    expect((await assets()).map((asset) => asset.workspace)).toEqual(['shop-2'])
    const session = await purgeDue(h)
    expect(await h.store.kv.scan('purge')).toEqual([])

    /** Keys still naming the workspace: only the audit log and expiring idempotency records may. */
    const left = (await h.store.kv.scan(`${StoreKey.tenant.scope(tenant)}/`))
      .map((entry) => entry.key.slice(StoreKey.tenant.scope(tenant).length + 1))
      .filter((name) => /(^|[/~])shop([/~]|$)/.test(name) && !/^(audit|idem)/.test(name))
    expect(left).toEqual([])
    expect(
      (await governance.list(h.store.kv, tenant)).map((asset) => [asset.scope, asset.workspace])
    ).toEqual([['workspace', 'shop-2']])
    /** The neighbour's project still answers. */
    const kept = await h.call('org.listProjects', {}, { session, tenant, workspace: 'shop-2' })
    expect(kept.body.output.items).toHaveLength(1)
    const presets = await h.request('GET', `/t/${tenant}/w/shop-2/presets`, undefined, { session })
    expect(presets.text).toContain('"house"')

    /** The organization's log says who deleted which workspace. */
    const audit = await h.store.kv.scan<{ readonly command?: string }>(
      StoreKey.tenant.auditPrefix(tenant)
    )
    expect(audit.filter((entry) => entry.value.command === 'org.deleteWorkspace')).toHaveLength(1)
  })

  it('keeps the id taken until the purge, then lets it be used again without the old access', async () => {
    const { h, owner, tenant } = await acme()
    const target = { session: owner.session, tenant, workspace: 'shop' }
    await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)
    const again = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'Shop' },
      { session: owner.session, tenant }
    )
    expect(again.status).toBe(409)
    expect(codeOf(again)).toBe('WORKSPACE_DELETED')
    const session = await purgeDue(h)
    const fresh = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'Shop' },
      { session, tenant }
    )
    expect(fresh.status).toBe(200)
    const projects = await h.call('org.listProjects', {}, { ...target, session })
    expect(projects.body.output.items).toEqual([])
  })

  it('stops the tokens of the workspace at once and removes them and invited access at the purge', async () => {
    const { h, owner, tenant } = await acme()
    const target = { session: owner.session, tenant, workspace: 'shop' }
    /** Personal tokens limited to each workspace. */
    const tokens = await Promise.all(
      ['shop', 'shop-2'].map(async (id) => {
        const answer = await h.call(
          'auth.createPersonalToken',
          { label: id, access: 'write', expiresInDays: 90, scope: { workspace: id } },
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
        expiresInDays: 90,
        scope: { workspace: 'shop' }
      },
      { session: owner.session, tenant }
    )
    expect(await h.store.kv.scan('id/agent-token/')).toHaveLength(1)
    /** A pending invitation that promises access to both workspaces. */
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
    expect((await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)).status).toBe(200)
    const read = (bearer: string, workspace: string) =>
      h.call('org.listProjects', {}, { bearer, tenant, workspace })
    expect((await read(tokens[0] as string, 'shop')).status).toBe(404)
    await purgeDue(h)
    expect((await read(tokens[0] as string, 'shop')).status).toBe(401)
    expect((await read(tokens[1] as string, 'shop-2')).status).toBe(200)
    expect(await h.store.kv.scan('id/agent-token/')).toEqual([])
    /** The stored invitation, which an admin may send again. */
    const invites = await h.store.kv.scan<IInviteRecord>(StoreKey.tenant.invitePrefix(tenant))
    expect(invites.map((entry) => entry.value.grants.map((grant) => grant.scope))).toEqual([
      [{ workspace: 'shop-2' }]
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
    expect(await h.store.kv.bytes(StoreKey.org.assetBlob(tenant, hash))).not.toBeNull()
    await purgeDue(h)
    expect(await h.store.kv.bytes(StoreKey.org.assetBlob(tenant, hash))).toBeNull()
  })

  it('frees the name of an organization library that was kept in the workspace', async () => {
    const { h, owner, tenant } = await acme()
    let session = owner.session
    const create = (workspace: string) =>
      h.request(
        'POST',
        `/t/${tenant}/w/${workspace}/libraries`,
        { id: 'ui-kit', scope: 'tenant' },
        { session }
      )
    expect((await create('shop')).status).toBe(200)
    const target = { session: owner.session, tenant, workspace: 'shop' }
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'ui-kit', confirm: 'ui-kit' },
      target
    )
    expect((await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)).status).toBe(200)
    session = await purgeDue(h)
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
    /** Deleted workspaces, as `[writer, id]`. */
    const hidden: [number, string][] = []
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
        hidden.push([writer, id])
        // A live project in a deleted workspace can only have come in after the delete.
        const late = liveCount(await workspaceProjects(h.store.kv, tenant, id))
        if (late > 0) orphans.push(`${writer}:live project in ${id}`)
      }
    await purgeDue(h)
    for (const [writer, id] of hidden)
      for (const prefix of [
        `${StoreKey.workspaceScope(tenant, id)}/`,
        `${StoreKey.tenant.scope(tenant)}/gov/workspace/${id}/`,
        `${StoreKey.tenant.scope(tenant)}/wpreset/${id}/`
      ])
        for (const entry of await h.store.kv.scan(prefix)) orphans.push(`${writer}:${entry.key}`)
    expect(
      orphans.map((name) => name.slice(0, 1)).filter((w, i, all) => all.indexOf(w) === i)
    ).toEqual([])
  }, 60000)
})

/** Adds a member to `tenant` through an invitation with `grants`; returns the invite token too. */
async function invite(
  h: Harness,
  owner: { readonly session: string },
  tenant: string,
  email: string,
  grants: readonly { readonly scope: { readonly workspace: string }; readonly access: string }[]
) {
  const user = await h.signup(email, email)
  await h.call(
    'org.invite',
    { idempotencyKey: key(), invites: [{ email, role: 'member', grants }] },
    { session: owner.session, tenant }
  )
  return { ...user, token: (await h.outbox()).at(-1)?.link?.split('/invite/')[1] as string }
}

describe('org.restoreWorkspace', () => {
  it('brings the workspace back as it was, and the purge leaves it alone', async () => {
    const { h, owner, tenant } = await acme()
    const target = { session: owner.session, tenant, workspace: 'shop' }
    const member = await invite(h, owner, tenant, 'm@x.io', [
      { scope: { workspace: 'shop' }, access: 'write' }
    ])
    await h.call(
      'org.acceptInvite',
      { idempotencyKey: key(), token: member.token },
      { session: member.session }
    )
    /** Invitation accepted only while the workspace is deleted. */
    const late = await invite(h, owner, tenant, 'l@x.io', [
      { scope: { workspace: 'shop' }, access: 'read' }
    ])
    await preset(h, owner.session, tenant, 'shop')
    await project(h, owner.session, tenant, 'shop', 'old')
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'old', confirm: 'old' },
      target
    )
    const issued = await h.call(
      'auth.createPersonalToken',
      { label: 'ci', access: 'write', expiresInDays: 90, scope: { workspace: 'shop' } },
      { session: owner.session, tenant }
    )
    await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)
    await h.call(
      'org.acceptInvite',
      { idempotencyKey: key(), token: late.token },
      { session: late.session }
    )

    const restored = await h.call(
      'org.restoreWorkspace',
      { idempotencyKey: key(), id: 'shop' },
      { session: owner.session, tenant }
    )
    expect(restored.status).toBe(200)
    expect(restored.body.output.workspace).toMatchObject({ id: 'shop', title: 'shop' })
    for (const session of [owner.session, member.session, late.session])
      expect(await listed(h, session, tenant)).toContain('shop')
    const bearer = issued.body.output.token as string
    const bin = await h.call(
      'org.listProjects',
      { deleted: true },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    expect(bin.body.output.items.map((item: { id: string }) => item.id)).toEqual(['old'])
    expect(
      (await h.call('org.listProjects', {}, { bearer, tenant, workspace: 'shop' })).status
    ).toBe(200)

    const session = await purgeDue(h)
    expect(await listed(h, session, tenant)).toEqual(['shop', 'shop-2'])
    const presets = await h.request('GET', `/t/${tenant}/w/shop/presets`, undefined, { session })
    expect(presets.text).toContain('"house"')
  })

  it('is offered to workspace admins only, and answers nothing to restore for other ids', async () => {
    const { h, owner, tenant } = await acme()
    const member = await invite(h, owner, tenant, 'm@x.io', [
      { scope: { workspace: 'shop' }, access: 'write' }
    ])
    await h.call(
      'org.acceptInvite',
      { idempotencyKey: key(), token: member.token },
      { session: member.session }
    )
    await h.call(
      'org.deleteWorkspace',
      { confirm: 'shop' },
      { session: owner.session, tenant, workspace: 'shop' }
    )
    h.advance(86400000)
    const deleted = async (session: string) =>
      (await h.call('org.listDeletedWorkspaces', {}, { session, tenant })).body.output.items
    expect(await deleted(owner.session)).toEqual([
      { id: 'shop', title: 'shop', purgeInSeconds: 29 * 86400 }
    ])
    expect(await deleted(member.session)).toEqual([])
    const restore = (session: string, id: string) =>
      h.call('org.restoreWorkspace', { idempotencyKey: key(), id }, { session, tenant })
    expect((await restore(member.session, 'shop')).status).toBe(404)
    expect((await restore(owner.session, 'shop-2')).status).toBe(404)
    expect((await restore(owner.session, 'nope')).status).toBe(404)
    await purgeDue(h)
    const audit = await h.store.kv.scan<{ readonly action?: string; readonly targets?: unknown }>(
      StoreKey.tenant.auditPrefix(tenant)
    )
    expect(
      audit.filter((e) => e.value.action === 'purge').map((entry) => entry.value.targets)
    ).toEqual([[{ module: 'shop' }]])
  })
})

describe('org.workspaceContents', () => {
  it('counts what a delete would take along', async () => {
    const { h, owner, tenant } = await acme()
    const target = { session: owner.session, tenant, workspace: 'shop' }
    const contents = async () => (await h.call('org.workspaceContents', {}, target)).body.output
    expect(await contents()).toEqual({
      keepDays: 30,
      deletedProjects: 0,
      materials: 0,
      presets: 0,
      members: 1,
      tokens: 0
    })
    await preset(h, owner.session, tenant, 'shop')
    await preset(h, owner.session, tenant, 'shop-2')
    await project(h, owner.session, tenant, 'shop', 'old')
    await project(h, owner.session, tenant, 'shop', 'live')
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'old', confirm: 'old' },
      target
    )
    await new GovernanceService().upsert(
      h.store.kv,
      tenant,
      {
        scope: 'workspace',
        workspace: 'shop',
        id: 'order',
        name: 'Order',
        source:
          "import { defineModel } from '@migaia/part-host'\nexport default defineModel({ id: 'string' })"
      },
      owner.id,
      '2026-12-18T00:00:00Z'
    )
    for (const id of ['shop', 'shop-2'])
      await h.call(
        'auth.createPersonalToken',
        { label: id, access: 'read', expiresInDays: 1, scope: { workspace: id } },
        { session: owner.session, tenant }
      )
    expect(await contents()).toEqual({
      keepDays: 30,
      deletedProjects: 1,
      materials: 1,
      presets: 1,
      members: 1,
      tokens: 1
    })
  })
})

describe('org.deleteTenant', () => {
  it('takes deleted workspaces along at once', async () => {
    const { h, owner, tenant } = await acme()
    await project(h, owner.session, tenant, 'shop', 'old')
    const target = { session: owner.session, tenant, workspace: 'shop' }
    await h.call(
      'org.deleteProject',
      { idempotencyKey: key(), project: 'old', confirm: 'old' },
      target
    )
    await h.call('org.deleteWorkspace', { confirm: 'shop' }, target)
    const answer = await h.call(
      'org.deleteTenant',
      { confirm: 'Acme' },
      { session: owner.session, tenant }
    )
    expect(answer.status).toBe(200)
    expect(await h.store.kv.scan('purge')).toEqual([])
    expect(await h.store.kv.scan(`${StoreKey.tenant.scope(tenant)}/`)).toEqual([])
  })
})
