import { afterEach, describe, expect, it } from 'vitest'
import { PrincipalResolver } from '../../src/auth.ts'
import { codeOf, key, NOTE, Org } from '../org.ts'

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

/** Creates a fragment descriptor whose root node renders `tag`. */
function fragmentDescriptor(id: string, tag = 'ui.box@1') {
  return { kind: 'fragment', id, fragment: { node: { tag } } }
}

/** Issues a personal access token for `session` with optional narrowing scope. */
async function issuePat(
  org: Org,
  session: string,
  options: {
    readonly label: string
    readonly access: 'read' | 'write'
    readonly scope?: { readonly workspace: string; readonly project?: string }
  }
): Promise<string> {
  /** Creation response. */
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

/** Extracts command names from a commands.list response. */
function commandNames(answer: { body: { output?: { commands?: { name: string }[] } } }): string[] {
  return (answer.body.output?.commands ?? []).map((entry) => entry.name)
}

/** Returns the `can` capability flags of the summary entry with `id`. */
function canOf(
  items: readonly { readonly id: string; readonly can: Record<string, boolean> }[],
  id: string
): Record<string, boolean> | undefined {
  for (const item of items) if (item.id === id) return item.can
  return undefined
}

/** Workspace ids a bearer sees through `org.listWorkspaces`. */
async function listedWorkspaces(org: Org, bearer: string): Promise<string[]> {
  /** Workspace summary rows returned by `org.listWorkspaces`. */
  const items = (await org.h.call('org.listWorkspaces', {}, { bearer, tenant: org.tenant })).body
    .output.items as readonly { readonly id: string }[]
  /** Extracted workspace ids. */
  const ids: string[] = []
  for (const item of items) ids.push(item.id)
  return ids
}

/** Issues an agent token with optional narrowing scope. */
async function issueAgentToken(
  org: Org,
  agentId: string,
  label: string,
  scope?: { readonly workspace: string; readonly project?: string }
): Promise<string> {
  /** Issuance response. */
  const answer = await org.h.call(
    'org.issueToken',
    {
      principal: agentId,
      label,
      expiresInDays: 1,
      ...(scope === undefined ? {} : { scope })
    },
    { session: org.owner.session, tenant: org.tenant }
  )
  if (answer.status !== 200) throw new Error(`agent token issue failed: ${answer.text}`)
  return answer.body.output.token as string
}

describe('token scope narrowing, command listing alignment and PAT rights', () => {
  it('blocks project-narrowed tokens from workspace/tenant writes while keeping allowed reads', async () => {
    /** Fixture with two projects and a workspace material. */
    const org = await openOrg()
    await org.project('p2')
    await org.ok('material.create', {
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: fragmentDescriptor('w-shop.shared@1')
    })

    /** Project-narrowed PAT of owner scoped only to shop/site. */
    const projectPat = await issuePat(org, org.owner.session, {
      label: 'proj-only',
      access: 'write',
      scope: { workspace: 'shop', project: 'site' }
    })
    /** Workspace-narrowed PAT of owner scoped only to shop. */
    const wsPat = await issuePat(org, org.owner.session, {
      label: 'ws-only',
      access: 'write',
      scope: { workspace: 'shop' }
    })

    // Project-narrowed PAT can still read org.listProjects (filtered) and workspace materials.
    const listedProjects = await org.read('org.listProjects', {}, { bearer: projectPat })
    expect(listedProjects.items.map((item: { id: string }) => item.id)).toEqual(['site'])
    expect(
      (await org.cmd('material.get', { id: 'w-shop.shared@1' }, { bearer: projectPat })).status
    ).toBe(200)

    // Project-narrowed PAT must not pass workspace-wide write/admin commands or workspace material writes.
    expect(
      codeOf(
        await org.cmd(
          'org.setRuleSeverity',
          { idempotencyKey: key(), rule: 'aria.idref-exists', severity: 'off' },
          { bearer: projectPat }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await org.cmd(
          'material.create',
          {
            idempotencyKey: key(),
            scope: { level: 'workspace', id: 'shop' },
            note: NOTE,
            descriptor: fragmentDescriptor('w-shop.esc@1')
          },
          { bearer: projectPat }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(
        await org.cmd(
          'material.create',
          {
            idempotencyKey: key(),
            scope: { level: 'tenant', id: org.tenant },
            note: NOTE,
            descriptor: fragmentDescriptor(`t-${org.tenant}.esc@1`)
          },
          { bearer: projectPat }
        )
      )
    ).toBe('AUTH_FORBIDDEN')

    // Workspace-narrowed PAT must not pass tenant-level writes or tenant-admin reads.
    expect(
      codeOf(
        await org.cmd(
          'material.create',
          {
            idempotencyKey: key(),
            scope: { level: 'tenant', id: org.tenant },
            note: NOTE,
            descriptor: fragmentDescriptor(`t-${org.tenant}.ws-esc@1`)
          },
          { bearer: wsPat }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      codeOf(await org.h.call('org.listInvites', {}, { bearer: wsPat, tenant: org.tenant }))
    ).toBe('AUTH_FORBIDDEN')
    // Workspace-narrowed PAT still passes tenant member reads and workspace material writes.
    expect(
      (await org.h.call('org.listWorkspaces', {}, { bearer: wsPat, tenant: org.tenant })).status
    ).toBe(200)
    expect(
      (
        await org.cmd(
          'material.create',
          {
            idempotencyKey: key(),
            scope: { level: 'workspace', id: 'shop' },
            note: NOTE,
            descriptor: fragmentDescriptor('w-shop.ok@1')
          },
          { bearer: wsPat }
        )
      ).status
    ).toBe(200)

    // Project-narrowed agent token cannot write workspace materials, can write bound project materials.
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'write' }])
    const narrowAgentToken = (
      await org.h.call(
        'org.issueToken',
        {
          principal: agent.id,
          label: 'p-only',
          scope: { workspace: 'shop', project: 'site' },
          expiresInDays: 1
        },
        { session: org.owner.session, tenant: org.tenant }
      )
    ).body.output.token as string
    expect(
      codeOf(
        await org.cmd(
          'material.create',
          {
            idempotencyKey: key(),
            scope: { level: 'workspace', id: 'shop' },
            note: NOTE,
            descriptor: fragmentDescriptor('w-shop.agent-esc@1')
          },
          { bearer: narrowAgentToken }
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    expect(
      (
        await org.cmd(
          'material.create',
          {
            idempotencyKey: key(),
            scope: { level: 'project', id: 'site' },
            note: NOTE,
            descriptor: fragmentDescriptor('p-site.agent-ok@1')
          },
          { bearer: narrowAgentToken }
        )
      ).status
    ).toBe(200)
  })

  it('shows a workspace to a project-narrowed token only while the narrowed project stays visible', async () => {
    /** Fixture with a sibling project next to `site`. */
    const org = await openOrg()
    await org.project('p2')
    /** Member granted read on both `shop/site` and `shop/p2`. */
    const member = await org.member('narrow@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' },
      { scope: { workspace: 'shop', project: 'p2' }, access: 'read' }
    ])
    /** Member token narrowed to `shop/site`. */
    const pat = await issuePat(org, member.session, {
      label: 'site-only',
      access: 'read',
      scope: { workspace: 'shop', project: 'site' }
    })
    expect(await listedWorkspaces(org, pat)).toEqual(['shop'])
    // Revoking the narrowed project's grant hides the workspace, although the sibling grant remains.
    const revoked = await org.h.call(
      'org.revoke',
      {
        idempotencyKey: key(),
        principal: member.id,
        scope: { workspace: 'shop', project: 'site' },
        access: 'read'
      },
      { session: org.owner.session, tenant: org.tenant, workspace: 'shop' }
    )
    expect(revoked.status).toBe(200)
    expect(await listedWorkspaces(org, pat)).toEqual([])
    // The listing agrees with a direct workspace read through the same token.
    expect(codeOf(await org.cmd('org.listProjects', {}, { bearer: pat }))).toBe('SCOPE_NOT_FOUND')
    // PermissionChecker.listable('authenticated') also agrees with check() on the workspace scope.
    /** Resolved principal for the revoked project-narrowed PAT. */
    const resolved = await new PrincipalResolver(
      org.h.store,
      org.h.service.identity.sessions,
      () => org.h.now
    ).principalOf(
      new Request('http://local/', { headers: { 'ts-authorization': `Bearer ${pat}` } })
    )
    expect(
      await org.h.service.identity.checker.listable(
        org.h.store.kv,
        resolved,
        { kind: 'authenticated' },
        { level: 'workspace', tenant: org.tenant, workspace: 'shop' }
      )
    ).toBe(false)
  })

  it('accurately lists release, material, versionTarget, project and projectDelete commands', async () => {
    /** Fixture with read-only and publish-only project grantees. */
    const org = await openOrg()
    const reader = await org.member('r@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    const publisher = await org.member('pub@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'publish' }
    ])

    // Narrowed to project: publish-only grantee sees release.* and does not see write commands.
    const pubNarrow = await org.cmd(
      'commands.list',
      { scope: { workspace: 'shop', project: 'site' } },
      publisher.session
    )
    const pubNarrowNames = commandNames(pubNarrow)
    expect(pubNarrowNames).toContain('release.publish')
    expect(pubNarrowNames).toContain('release.promote')
    expect(pubNarrowNames).not.toContain('draft.save')
    expect(pubNarrowNames).not.toContain('material.create')
    expect(pubNarrowNames).not.toContain('history.annotate')
    expect(pubNarrowNames).not.toContain('org.deleteProject')

    // Workspace-level (no project narrow): read-only project grantee does not see write/delete/versionTarget commands.
    const readerWs = await org.cmd('commands.list', {}, reader.session)
    const readerWsNames = commandNames(readerWs)
    expect(readerWsNames).toContain('draft.get')
    expect(readerWsNames).toContain('material.list')
    expect(readerWsNames).not.toContain('draft.save')
    expect(readerWsNames).not.toContain('material.create')
    expect(readerWsNames).not.toContain('history.annotate')
    expect(readerWsNames).not.toContain('release.publish')
    expect(readerWsNames).not.toContain('org.deleteProject')

    // Workspace-level (no project narrow): publish-only project grantee sees release.publish.
    const pubWs = await org.cmd('commands.list', {}, publisher.session)
    const pubWsNames = commandNames(pubWs)
    expect(pubWsNames).toContain('release.publish')
    expect(pubWsNames).not.toContain('draft.save')
  })

  it('denies delete right to all PATs and clamps projectCan for read-only PATs', async () => {
    /** Fixture with read and write PATs of owner. */
    const org = await openOrg()
    await org.project('del-me')
    const readPat = await issuePat(org, org.owner.session, { label: 'ro', access: 'read' })
    const writePat = await issuePat(org, org.owner.session, { label: 'rw', access: 'write' })

    // Read-only PAT gets all mutation flags false in projectCan.
    const roList = await org.read('org.listProjects', {}, { bearer: readPat })
    const roSite = roList.items.find((item: { id: string }) => item.id === 'site')
    expect(roSite.can).toEqual({
      write: false,
      publish: false,
      admin: false,
      archive: false,
      delete: false
    })

    // Write PAT of owner gets delete: false.
    const rwList = await org.read('org.listProjects', {}, { bearer: writePat })
    const rwSite = rwList.items.find((item: { id: string }) => item.id === 'site')
    expect(rwSite.can.delete).toBe(false)

    // Soft-deleted project is invisible to PATs (even owner's write PAT).
    await org.ok('org.deleteProject', { project: 'del-me', confirm: 'del-me' })
    expect(codeOf(await org.cmd('draft.get', { project: 'del-me' }, { bearer: writePat }))).toBe(
      'SCOPE_NOT_FOUND'
    )
  })

  it('aligns projectCan and listWorkspaces capability flags for PATs, agents and narrowed tokens', async () => {
    /** Fixture with read/write/narrowed PATs and unnarrowed/narrowed admin agents. */
    const org = await openOrg()
    /** Owner read-only PAT. */
    const readPat = await issuePat(org, org.owner.session, { label: 'ro', access: 'read' })
    /** Owner unnarrowed write PAT. */
    const writePat = await issuePat(org, org.owner.session, { label: 'rw', access: 'write' })
    /** Owner project-narrowed write PAT. */
    const projPat = await issuePat(org, org.owner.session, {
      label: 'proj-rw',
      access: 'write',
      scope: { workspace: 'shop', project: 'site' }
    })
    /** Agent granted workspace admin on `shop`. */
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'admin' }])
    /** Project-narrowed token for the same admin agent. */
    const projAgentToken = await issueAgentToken(org, agent.id, 'agent-site', {
      workspace: 'shop',
      project: 'site'
    })

    // Read-only PAT cannot write or admin workspaces.
    const roWsCan = canOf(
      (await org.h.call('org.listWorkspaces', {}, { bearer: readPat, tenant: org.tenant })).body
        .output.items,
      'shop'
    )
    expect(roWsCan).toEqual({ read: true, write: false, admin: false })

    // Unnarrowed write PAT can write workspace materials, cannot run org admin/archive commands.
    const rwWsCan = canOf(
      (await org.h.call('org.listWorkspaces', {}, { bearer: writePat, tenant: org.tenant })).body
        .output.items,
      'shop'
    )
    expect(rwWsCan).toEqual({ read: true, write: true, admin: false })
    const rwProjCan = canOf(
      (await org.read('org.listProjects', {}, { bearer: writePat })).items,
      'site'
    )
    expect(rwProjCan).toEqual({
      write: true,
      publish: true,
      admin: false,
      archive: false,
      delete: false
    })

    // Project-narrowed write PAT cannot write or admin the workspace, still writes/publishes its project.
    const projPatWsCan = canOf(
      (await org.h.call('org.listWorkspaces', {}, { bearer: projPat, tenant: org.tenant })).body
        .output.items,
      'shop'
    )
    expect(projPatWsCan).toEqual({ read: true, write: false, admin: false })
    const projPatItemCan = canOf(
      (await org.read('org.listProjects', {}, { bearer: projPat })).items,
      'site'
    )
    expect(projPatItemCan).toEqual({
      write: true,
      publish: true,
      admin: false,
      archive: false,
      delete: false
    })

    // Admin agent can write workspace materials, cannot run org admin/archive commands.
    const agentWsCan = canOf(
      (await org.h.call('org.listWorkspaces', {}, { bearer: agent.token, tenant: org.tenant })).body
        .output.items,
      'shop'
    )
    expect(agentWsCan).toEqual({ read: true, write: true, admin: false })
    const agentProjCan = canOf(
      (await org.read('org.listProjects', {}, { bearer: agent.token })).items,
      'site'
    )
    expect(agentProjCan).toEqual({
      write: true,
      publish: true,
      admin: false,
      archive: false,
      delete: false
    })

    // Project-narrowed admin agent cannot write or admin the workspace.
    const projAgentWsCan = canOf(
      (await org.h.call('org.listWorkspaces', {}, { bearer: projAgentToken, tenant: org.tenant }))
        .body.output.items,
      'shop'
    )
    expect(projAgentWsCan).toEqual({ read: true, write: false, admin: false })
  })
})
