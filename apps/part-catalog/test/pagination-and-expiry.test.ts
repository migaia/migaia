import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { StoreKey } from '../src/text.ts'
import { CONSOLE, PASSWORD } from './identity/harness.ts'
import { blueprintArtifact, key, NOTE, Org } from './org.ts'

/** Fixtures to close after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Opens an Org fixture and registers it for cleanup. */
async function openOrg(): Promise<Org> {
  /** Opened fixture. */
  const org = await Org.open()
  open.push(org)
  return org
}

/** Creates a valid minimal PNG payload with unique bytes per seed. */
function makePng(seed: number): Uint8Array {
  /** PNG buffer. */
  const bytes = new Uint8Array(40)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(bytes.buffer).setUint32(16, 16)
  new DataView(bytes.buffer).setUint32(20, 16)
  bytes[39] = seed
  return bytes
}

/** Uploads an asset to `project` and returns its hash and HTTP answer. */
async function uploadAsset(
  org: Org,
  bytes: Uint8Array,
  name = 'img.png',
  project = 'site'
): Promise<{ readonly hash: string; readonly answer: Awaited<ReturnType<Org['h']['request']>> }> {
  /** Content hash. */
  const hash = await hashBytes(bytes)
  /** Upload response. */
  const answer = await org.h.request(
    'PUT',
    `/t/${org.tenant}/w/shop/p/${project}/assets/${hash}`,
    bytes,
    {
      session: org.owner.session,
      headers: { 'content-type': 'image/png', 'x-asset-name': encodeURIComponent(name) }
    }
  )
  return { hash, answer }
}

/** Issues a personal access token for `session`. */
async function issuePat(
  org: Org,
  session: string,
  options: { readonly label: string; readonly access: 'read' | 'write' }
): Promise<string> {
  /** Creation response. */
  const answer = await org.h.call(
    'auth.createPersonalToken',
    { label: options.label, access: options.access, expiresInDays: 1 },
    { session, tenant: org.tenant }
  )
  if (answer.status !== 200) throw new Error(`PAT create failed: ${answer.text}`)
  return answer.body.output.token as string
}

/** Extracts `id` fields from a list of records. */
function idsOf(items: readonly { readonly id: string }[]): string[] {
  return items.map((item) => item.id)
}

/** Extracts `project` fields from a conflict list. */
function conflictProjectsOf(items: readonly { readonly project: string }[]): string[] {
  return items.map((item) => item.project)
}

describe('command pagination lookahead and token expiry sweeping', () => {
  it('paginates listSessions and listPersonalTokens, sweeps reset/emailChange tokens, and omits phantom cursors', async () => {
    /** Fixture with multiple sessions, PATs, assets, and releases. */
    const org = await openOrg()
    await org.manifest()

    // Create 2 more sessions (total 3 including signup session).
    await org.h.call('auth.login', { email: 'o@x.io', password: PASSWORD })
    await org.h.call('auth.login', { email: 'o@x.io', password: PASSWORD })
    const sPage1 = await org.h.call(
      'auth.listSessions',
      { limit: 2 },
      { session: org.owner.session }
    )
    expect(sPage1.body.output.items).toHaveLength(2)
    expect(sPage1.body.output.next).toBeDefined()
    const sPage2 = await org.h.call(
      'auth.listSessions',
      { limit: 2, cursor: sPage1.body.output.next },
      { session: org.owner.session }
    )
    expect(sPage2.body.output.items).toHaveLength(1)
    expect(sPage2.body.output.next).toBeUndefined()
    // Exact multiple limit: 3 -> no phantom next cursor.
    const sExact = await org.h.call(
      'auth.listSessions',
      { limit: 3 },
      { session: org.owner.session }
    )
    expect(sExact.body.output.items).toHaveLength(3)
    expect(sExact.body.output.next).toBeUndefined()

    // Create 3 PATs and paginate.
    await issuePat(org, org.owner.session, { label: 'p1', access: 'read' })
    await issuePat(org, org.owner.session, { label: 'p2', access: 'read' })
    await issuePat(org, org.owner.session, { label: 'p3', access: 'read' })
    const tPage1 = await org.h.call(
      'auth.listPersonalTokens',
      { limit: 2 },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(tPage1.body.output.items).toHaveLength(2)
    expect(tPage1.body.output.next).toBeDefined()
    const tPage2 = await org.h.call(
      'auth.listPersonalTokens',
      { limit: 2, cursor: tPage1.body.output.next },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(tPage2.body.output.items).toHaveLength(1)
    expect(tPage2.body.output.next).toBeUndefined()
    const tExact = await org.h.call(
      'auth.listPersonalTokens',
      { limit: 3 },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(tExact.body.output.items).toHaveLength(3)
    expect(tExact.body.output.next).toBeUndefined()

    // Exact multiple on asset.list (2 assets, limit: 2 -> no next cursor).
    await uploadAsset(org, makePng(10), 'a1.png')
    await uploadAsset(org, makePng(11), 'a2.png')
    const assetExact = await org.read('asset.list', { project: 'site', limit: 2 })
    expect(assetExact.items).toHaveLength(2)
    expect(assetExact.next).toBeUndefined()

    // Exact multiple on release.history env branch (2 publishes, limit: 2 -> no next cursor).
    await org.save('site', [blueprintArtifact('home', null, { tag: 'ui.box@1' })])
    await org.ok('release.publish', { project: 'site', env: 'dev', note: NOTE })
    await org.save('site', [
      blueprintArtifact('home', (await org.draft('site')).blueprints[0].hash, { tag: 'ui.text@1' })
    ])
    await org.ok('release.publish', { project: 'site', env: 'dev', note: NOTE })
    const relExact = await org.read('release.history', { project: 'site', env: 'dev', limit: 2 })
    expect(relExact.items).toHaveLength(2)
    expect(relExact.next).toBeUndefined()

    // Password reset and email change tokens must register expiry and be swept once expired.
    await org.h.call('auth.requestPasswordReset', { email: 'o@x.io' }, { origin: CONSOLE })
    await org.h.call(
      'auth.requestEmailChange',
      { idempotencyKey: key(), newEmail: 'new@x.io', currentPassword: PASSWORD },
      { session: org.owner.session }
    )
    expect((await org.h.store.kv.scan('id/reset/')).length).toBe(1)
    expect((await org.h.store.kv.scan('id/email-change/')).length).toBe(1)
    org.h.advance(31 * 60000)
    await org.h.service.sweeper.run()
    expect(await org.h.store.kv.scan('id/reset/')).toEqual([])
    expect(await org.h.store.kv.scan('id/email-change/')).toEqual([])
  })

  it('paginates org.listProjects with limit and cursor for project-grant-only callers', async () => {
    /** Fixture with three extra projects granted individually to a member without workspace read. */
    const org = await openOrg()
    for (const id of ['p1', 'p2', 'p3']) await org.project(id)
    /** Member holding only project grants on `p1`, `p2` and `p3`. */
    const grantee = await org.member('proj-only@x.io', [
      { scope: { workspace: 'shop', project: 'p1' }, access: 'read' },
      { scope: { workspace: 'shop', project: 'p2' }, access: 'read' },
      { scope: { workspace: 'shop', project: 'p3' }, access: 'read' }
    ])

    /** First page of 2 projects. */
    const page1 = await org.read('org.listProjects', { limit: 2 }, grantee.session)
    expect(idsOf(page1.items)).toEqual(['p1', 'p2'])
    expect(page1.next).toBe('p2')

    /** Second page using the cursor from page 1. */
    const page2 = await org.read(
      'org.listProjects',
      { limit: 2, cursor: page1.next },
      grantee.session
    )
    expect(idsOf(page2.items)).toEqual(['p3'])
    expect(page2.next).toBeUndefined()

    /** Exact-size page omits a phantom `next` cursor. */
    const exact = await org.read('org.listProjects', { limit: 3 }, grantee.session)
    expect(idsOf(exact.items)).toEqual(['p1', 'p2', 'p3'])
    expect(exact.next).toBeUndefined()
  })

  it('omits a phantom next cursor on draft.conflicts when matching conflicts equal limit', async () => {
    /** Fixture with two conflicting projects. */
    const org = await openOrg()
    await org.project('p2')
    /** Conflict timestamp. */
    const since = new Date(org.h.now).toISOString()
    await org.h.store.kv.put(StoreKey.org.conflict(org.tenant, 'shop', 'p2'), {
      project: 'p2',
      conflicts: 1,
      since
    })
    await org.h.store.kv.put(StoreKey.org.conflict(org.tenant, 'shop', 'site'), {
      project: 'site',
      conflicts: 2,
      since
    })

    /** Exact-limit page returns both conflicts with no phantom cursor. */
    const exact = await org.read('draft.conflicts', { limit: 2 })
    expect(conflictProjectsOf(exact.items)).toEqual(['p2', 'site'])
    expect(exact.next).toBeUndefined()

    /** Smaller limit returns one item with cursor advancing cleanly to the second item. */
    const page1 = await org.read('draft.conflicts', { limit: 1 })
    expect(conflictProjectsOf(page1.items)).toEqual(['p2'])
    expect(page1.next).toBeDefined()
    const page2 = await org.read('draft.conflicts', { limit: 1, cursor: page1.next })
    expect(conflictProjectsOf(page2.items)).toEqual(['site'])
    expect(page2.next).toBeUndefined()
  })

  it('paginates filtered org.listProjects and org.listInvites without empty pages or phantom cursors', async () => {
    /** Fixture with projects spanning active, deleted, and token-narrowed scopes. */
    const org = await openOrg()
    for (const id of ['a', 'b', 'z']) await org.project(id)
    // Soft-delete `a` so it precedes active projects `b`, `site`, `z` in key order.
    await org.ok('org.deleteProject', { project: 'a', confirm: 'a' })

    // Workspace-read active listing skips deleted `a` instead of returning an empty first page.
    /** First active page of limit 1. */
    const activePage1 = await org.read('org.listProjects', { deleted: false, limit: 1 })
    expect(idsOf(activePage1.items)).toEqual(['b'])
    expect(activePage1.next).toBe('b')
    /** Remaining active page of limit 2 omits a phantom cursor. */
    const activePage2 = await org.read('org.listProjects', {
      deleted: false,
      limit: 2,
      cursor: activePage1.next
    })
    expect(idsOf(activePage2.items)).toEqual(['site', 'z'])
    expect(activePage2.next).toBeUndefined()

    // Owner PAT narrowed to `shop/site` gets `[site]` on page 1 with no phantom cursor.
    /** Project-narrowed owner PAT. */
    const narrowPat = (
      await org.h.call(
        'auth.createPersonalToken',
        {
          label: 'narrow-site',
          access: 'read',
          expiresInDays: 1,
          scope: { workspace: 'shop', project: 'site' }
        },
        { session: org.owner.session, tenant: org.tenant }
      )
    ).body.output.token as string
    /** Narrowed listing with limit 1. */
    const narrowed = await org.read('org.listProjects', { limit: 1 }, { bearer: narrowPat })
    expect(idsOf(narrowed.items)).toEqual(['site'])
    expect(narrowed.next).toBeUndefined()

    // org.listInvites filters by status across scan boundaries without empty pages or phantom cursors.
    /** Tenant auth context for invite commands. */
    const tenantAuth = { session: org.owner.session, tenant: org.tenant }
    await org.h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          { email: 'u1@x.io', role: 'member' },
          { email: 'u2@x.io', role: 'member' },
          { email: 'u3@x.io', role: 'member' }
        ]
      },
      tenantAuth
    )
    /** Invite ids in canonical KV key order. */
    const orderedIds = idsOf(
      (await org.h.call('org.listInvites', { limit: 10 }, tenantAuth)).body.output.items
    )
    expect(orderedIds).toHaveLength(3)
    const [inv1, inv2, inv3] = orderedIds as [string, string, string]
    await org.h.call('org.revokeInvite', { idempotencyKey: key(), invite: inv1 }, tenantAuth)
    await org.h.call('org.revokeInvite', { idempotencyKey: key(), invite: inv2 }, tenantAuth)

    /** Filtered pending page of limit 2 finds inv3 directly with no cursor. */
    const pendingInvites = (
      await org.h.call('org.listInvites', { status: 'pending', limit: 2 }, tenantAuth)
    ).body.output
    expect(idsOf(pendingInvites.items)).toEqual([inv3])
    expect(pendingInvites.next).toBeUndefined()

    /** Filtered revoked page of limit 2 omits a phantom cursor when only 2 revoked invites exist. */
    const revokedInvites = (
      await org.h.call('org.listInvites', { status: 'revoked', limit: 2 }, tenantAuth)
    ).body.output
    expect(idsOf(revokedInvites.items)).toEqual([inv1, inv2])
    expect(revokedInvites.next).toBeUndefined()
  })
})
