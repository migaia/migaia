import { afterEach, describe, expect, it } from 'vitest'
import { StoreKey } from '../src/text.ts'
import { codeOf, key, Org } from './org.ts'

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

/** Issues a personal access token with optional workspace/project narrowing. */
async function issuePat(
  org: Org,
  session: string,
  options: {
    readonly label: string
    readonly access: 'read' | 'write'
    readonly scope?: { readonly workspace: string; readonly project?: string }
  }
): Promise<string> {
  /** Token creation response. */
  const answer = await org.h.call(
    'auth.createPersonalToken',
    {
      label: options.label,
      access: options.access,
      expiresInDays: 1,
      ...(options.scope === undefined ? {} : { scope: options.scope })
    },
    { session, tenant: org.tenant }
  )
  if (answer.status !== 200) throw new Error(`PAT create failed: ${answer.text}`)
  return answer.body.output.token as string
}

/** Returns true when any returned member entry includes an `email` field. */
function anyHasEmail(items: readonly { readonly email?: unknown }[]): boolean {
  for (const item of items) if (item.email !== undefined) return true
  return false
}

describe('organization membership, invites and workspace pagination', () => {
  it('allows another owner to remove the founder from a promoted team tenant', async () => {
    /** Fixture where owner invites second user, promotes tenant and makes second user owner. */
    const org = await openOrg()
    const coOwner = await org.member('co@x.io')
    await org.h.call(
      'org.setMemberRole',
      { idempotencyKey: key(), principal: coOwner.id, role: 'owner' },
      { session: org.owner.session, tenant: org.tenant }
    )
    const removed = await org.h.call(
      'org.removeMember',
      { idempotencyKey: key(), principal: org.owner.id },
      { session: coOwner.session, tenant: org.tenant }
    )
    expect(removed.status).toBe(200)
    expect(removed.body.output).toEqual({ removed: true })
  })

  it('rejects duplicate emails within one org.invite batch', async () => {
    /** Fixture for duplicate invite batch test. */
    const org = await openOrg()
    const beforeMail = (await org.h.outbox()).length
    const answer = await org.h.call(
      'org.invite',
      {
        idempotencyKey: key(),
        invites: [
          { email: 'dup@x.io', role: 'member' },
          { email: 'DUP@X.IO', role: 'member' }
        ]
      },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(answer.status).toBe(409)
    expect(codeOf(answer)).toBe('INVITE_PENDING')
    expect((await org.h.outbox()).length).toBe(beforeMail)
  })

  it('advances past a deleted cursor in listWorkspaces and reports invalid workspace ids accurately', async () => {
    /** Fixture with multiple workspaces in lexicographic order. */
    const org = await openOrg()
    for (const id of ['alpha', 'beta', 'gamma'])
      await org.h.call(
        'org.createWorkspace',
        { idempotencyKey: key(), id, title: id },
        { session: org.owner.session, tenant: org.tenant }
      )

    // Invalid workspace id message must not say "already exists".
    const badWs = await org.h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: '1Bad', title: 'bad' },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(codeOf(badWs)).toBe('COMMAND_INPUT_INVALID')
    expect(badWs.body.issues[0].message).not.toContain('already exists')

    // Page 1 returns ['alpha', 'beta'] with cursor 'beta'; remove 'beta' before page 2.
    const page1 = await org.h.call(
      'org.listWorkspaces',
      { limit: 2 },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(page1.body.output.items.map((item: { id: string }) => item.id)).toEqual([
      'alpha',
      'beta'
    ])
    await org.h.store.kv.remove(StoreKey.tenant.workspace(org.tenant, 'beta'))

    const page2 = await org.h.call(
      'org.listWorkspaces',
      { limit: 2, cursor: page1.body.output.next },
      { session: org.owner.session, tenant: org.tenant }
    )
    // Must advance past 'beta' to 'gamma', not reset to 'alpha'.
    expect(page2.body.output.items.map((item: { id: string }) => item.id)).toEqual(['gamma', 'ops'])
  })

  it('removes an agent and revokes its tokens on an unpromoted personal tenant', async () => {
    /** Unpromoted personal-tenant fixture (no invites sent). */
    const org = await openOrg()
    /** Agent granted read on `shop`. */
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'read' }])
    expect(
      (await org.h.call('org.listWorkspaces', {}, { bearer: agent.token, tenant: org.tenant }))
        .status
    ).toBe(200)

    /** Removal response for the agent on the personal tenant. */
    const removed = await org.h.call(
      'org.removeMember',
      { idempotencyKey: key(), principal: agent.id },
      { session: org.owner.session, tenant: org.tenant }
    )
    expect(removed.status).toBe(200)
    expect(removed.body.output).toEqual({ removed: true })
    expect(
      codeOf(
        await org.h.call('org.listWorkspaces', {}, { bearer: agent.token, tenant: org.tenant })
      )
    ).toBe('AUTH_REQUIRED')
  })

  it('hides member emails in org.members from workspace- and project-narrowed admin PATs', async () => {
    /** Fixture with an invited member granted access on `shop/site`. */
    const org = await openOrg()
    await org.member('member@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Unnarrowed owner PAT. */
    const widePat = await issuePat(org, org.owner.session, { label: 'wide', access: 'read' })
    /** Workspace-narrowed owner PAT. */
    const wsPat = await issuePat(org, org.owner.session, {
      label: 'ws',
      access: 'read',
      scope: { workspace: 'shop' }
    })
    /** Project-narrowed owner PAT. */
    const projPat = await issuePat(org, org.owner.session, {
      label: 'proj',
      access: 'read',
      scope: { workspace: 'shop', project: 'site' }
    })

    /** Tenant-wide member list for unnarrowed PAT includes emails. */
    const wideList = await org.h.call('org.members', {}, { bearer: widePat, tenant: org.tenant })
    expect(wideList.status).toBe(200)
    expect(anyHasEmail(wideList.body.output.items)).toBe(true)

    /** Workspace-narrowed PAT must not see emails in tenant-wide or scoped listings. */
    const wsTenant = await org.h.call('org.members', {}, { bearer: wsPat, tenant: org.tenant })
    expect(wsTenant.status).toBe(200)
    expect(anyHasEmail(wsTenant.body.output.items)).toBe(false)
    const wsScoped = await org.h.call(
      'org.members',
      { scope: { workspace: 'shop' } },
      { bearer: wsPat, tenant: org.tenant }
    )
    expect(wsScoped.status).toBe(200)
    expect(anyHasEmail(wsScoped.body.output.items)).toBe(false)

    /** Project-narrowed PAT must not see emails in tenant-wide or project-scoped listings. */
    const projTenant = await org.h.call('org.members', {}, { bearer: projPat, tenant: org.tenant })
    expect(projTenant.status).toBe(200)
    expect(anyHasEmail(projTenant.body.output.items)).toBe(false)
    const projScoped = await org.h.call(
      'org.members',
      { scope: { workspace: 'shop', project: 'site' } },
      { bearer: projPat, tenant: org.tenant }
    )
    expect(projScoped.status).toBe(200)
    expect(anyHasEmail(projScoped.body.output.items)).toBe(false)
  })
})
