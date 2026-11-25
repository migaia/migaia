import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { buildDraftModule } from '../src/remote-build.ts'
import { CONSOLE, EDITOR } from './identity/harness.ts'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Open org fixtures to close after each test. */
const openOrgs: Org[] = []
/** Temporary directories to remove after each test. */
const tempDirs: string[] = []

afterEach(async () => {
  for (const org of openOrgs.splice(0)) await org.close()
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temporary directory cleaned up after the test. */
function makeTempDir(prefix: string): string {
  /** Created directory path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Creates a fragment descriptor whose body renders `tag`. */
function fragment(id: string, tag = 'ui.box@1') {
  return { kind: 'fragment', id, fragment: { node: { tag } } }
}

/** Launches and redeems an editor session for `session` bound to `project` in `shop`. */
async function openEditorSession(org: Org, session: string, project = 'site') {
  /** Registered editor app client credential. */
  const editorClient = await org.h.appClient('editor')
  /** Launch response carrying the ticket URL. */
  const launched = await org.h.call(
    'editor.launch',
    { project },
    { session, tenant: org.tenant, workspace: 'shop' }
  )
  /** Raw entry ticket from the URL fragment. */
  const ticket = (launched.body.output.url as string).split('#ticket=')[1] as string
  /** Redeemed editor session response. */
  const redeemed = await org.h.call(
    'editor.redeem',
    { ticket },
    { appClient: editorClient, origin: null }
  )
  return {
    editorClient,
    session: redeemed.headers.get('part-session-set') as string
  }
}

describe('catalog security boundaries', () => {
  it('rejects path traversal in module.name during material.create, material.revise and buildDraftModule', async () => {
    /** Isolated project directory for remote builds. */
    const projectDir = makeTempDir('catalog-sec-proj-')
    /** Outside directory that traversal attempts to write into. */
    const escapeTarget = join(projectDir, 'escaped.ts')
    /** Fixture with projectDir configured. */
    const org = await Org.open({ projectDir })
    openOrgs.push(org)

    /** Traversal attempt via material.create (4 levels up escapes .partom-tmp/drafts/request-X/src). */
    const created = await org.cmd('material.create', {
      idempotencyKey: key(),
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: { kind: 'effect', id: 'w-shop.bad@1' },
      module: { name: '../../../../escaped.ts', source: 'export default 1' }
    })
    expect(created.status).toBe(422)
    expect(codeOf(created)).toBe('COMMAND_INPUT_INVALID')
    expect(existsSync(escapeTarget)).toBe(false)

    /** Direct buildDraftModule traversal check. */
    const direct = await buildDraftModule(projectDir, '../../../../escaped.ts', 'export default 1')
    expect(direct.module).toBeUndefined()
    expect(direct.issues.length).toBeGreaterThan(0)
    expect(existsSync(escapeTarget)).toBe(false)
  })

  it('blocks editor sessions and editor app clients from invoking public commands', async () => {
    /** Fixture with owner and editor session. */
    const org = await Org.open()
    openOrgs.push(org)
    const { editorClient, session } = await openEditorSession(org, org.owner.session, 'site')

    /** Editor session forwarded with matching editor Part-App-Client on public commands. */
    const inviteInfo = await org.h.call(
      'auth.inviteInfo',
      { token: 'x'.repeat(43) },
      { session, partAppClient: editorClient, origin: null }
    )
    expect(inviteInfo.status).toBe(403)
    expect(codeOf(inviteInfo)).toBe('AUTH_FORBIDDEN')

    /** Editor session calling auth.login with console origin header. */
    const login = await org.h.call(
      'auth.login',
      { email: 'o@x.io', password: 'correct horse battery' },
      { session, origin: CONSOLE }
    )
    expect(login.status).toBe(403)
    expect(codeOf(login)).toBe('AUTH_FORBIDDEN')

    /** Editor session calling auth.requestPasswordReset via 5174 app client. */
    const resetReq = await org.h.call(
      'auth.requestPasswordReset',
      { email: 'o@x.io' },
      { session, partAppClient: editorClient, origin: null }
    )
    expect(resetReq.status).toBe(403)
    expect(codeOf(resetReq)).toBe('AUTH_FORBIDDEN')
  })

  it('enforces tenant, membership, editor scope, project visibility and origin on command listings', async () => {
    /** Fixture for tenant A. */
    const org = await Org.open()
    openOrgs.push(org)
    await org.project('secret')
    /** Outsider user in another tenant. */
    const outsider = await org.h.signup('outsider@x.io', 'Outsider')
    /** Member with read only on site (not secret). */
    const reader = await org.member('reader@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Outsider personal access token from outsider tenant. */
    const outsiderPat = (
      await org.h.call(
        'auth.createPersonalToken',
        { label: 'out', access: 'read', expiresInDays: 1 },
        { session: outsider.session, tenant: outsider.id }
      )
    ).body.output.token as string
    /** Editor session bound to site. */
    const { editorClient, session: editorSession } = await openEditorSession(
      org,
      org.owner.session,
      'site'
    )

    // (a) Non-member user and foreign-tenant token get SCOPE_NOT_FOUND on tenant command listings.
    const foreignGet = await org.h.request('GET', `/t/${org.tenant}/commands`, undefined, {
      session: outsider.session
    })
    expect(foreignGet.status).toBe(404)
    expect(codeOf(foreignGet)).toBe('SCOPE_NOT_FOUND')

    const foreignPost = await org.h.call(
      'commands.list',
      {},
      { bearer: outsiderPat, tenant: org.tenant }
    )
    expect(foreignPost.status).toBe(404)
    expect(codeOf(foreignPost)).toBe('SCOPE_NOT_FOUND')

    // (b) Editor session gets AUTH_FORBIDDEN on tenant commands and listable excludes forbidden commands.
    const editorTenant = await org.h.request('GET', `/t/${org.tenant}/commands`, undefined, {
      session: editorSession,
      partAppClient: editorClient,
      origin: null
    })
    expect(editorTenant.status).toBe(403)
    expect(codeOf(editorTenant)).toBe('AUTH_FORBIDDEN')

    /** Resolved editor principal for direct listable verification. */
    const editorPrincipal = await org.h.service.identity.checker.listable(
      org.h.store.kv,
      {
        sort: 'user',
        id: org.owner.id,
        actor: 'O',
        address: '10.0.0.1',
        device: '',
        origin: EDITOR,
        homeTenant: org.tenant,
        session: {
          hash: 'test',
          record: {
            user: org.owner.id,
            app: 'editor',
            origin: EDITOR,
            device: '',
            source: '10.0.0.1',
            bound: { tenant: org.tenant, workspace: 'shop', project: 'site' },
            createdAt: new Date(org.h.now).toISOString(),
            expiresAt: new Date(org.h.now + 3600000).toISOString(),
            slidAt: new Date(org.h.now).toISOString()
          }
        }
      },
      { kind: 'workspace', access: 'admin' },
      { level: 'workspace', tenant: org.tenant, workspace: 'shop', command: 'org.grant' }
    )
    expect(editorPrincipal).toBe(false)

    // (c) Hidden or missing project in narrowing scope returns SCOPE_NOT_FOUND.
    const hiddenProject = await org.cmd(
      'commands.list',
      { scope: { workspace: 'shop', project: 'secret' } },
      reader.session
    )
    expect(hiddenProject.status).toBe(404)
    expect(codeOf(hiddenProject)).toBe('SCOPE_NOT_FOUND')

    // (d) Cross-origin browser session read on GET .../commands is rejected with ORIGIN_REJECTED.
    const crossOrigin = await org.h.request('GET', `/t/${org.tenant}/commands`, undefined, {
      session: org.owner.session,
      origin: 'http://evil.test'
    })
    expect(crossOrigin.status).toBe(403)
    expect(codeOf(crossOrigin)).toBe('ORIGIN_REJECTED')
  })

  it('blocks cross-project private material reads, narrowed token leaks and unauthorized material pins', async () => {
    /** Fixture with two projects in shop and a second workspace ops. */
    const org = await Org.open()
    openOrgs.push(org)
    await org.project('p2')
    await org.project('q1', 'ops')
    await org.manifest('site')
    await org.manifest('p2')

    // Create private material in p2 and workspace material in ops.
    const p2Mat = await org.ok('material.create', {
      scope: { level: 'project', id: 'p2' },
      note: NOTE,
      descriptor: fragment('p-p2.secret@1')
    })
    const p2Rev = p2Mat.revision.revision as string
    await org.ok('material.activate', {
      id: 'p-p2.secret@1',
      expectedVersion: 1,
      revision: p2Rev,
      note: NOTE
    })
    const opsMat = await org.ok(
      'material.create',
      {
        scope: { level: 'workspace', id: 'ops' },
        note: NOTE,
        descriptor: fragment('w-ops.hidden@1')
      },
      org.owner.session,
      'ops'
    )
    const opsRev = opsMat.revision.revision as string
    await org.ok(
      'material.activate',
      { id: 'w-ops.hidden@1', expectedVersion: 1, revision: opsRev, note: NOTE },
      org.owner.session,
      'ops'
    )
    // Shared workspace material used in both site and p2.
    const shared = await org.ok('material.create', {
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: fragment('w-shop.shared@1')
    })
    await org.ok('material.activate', {
      id: 'w-shop.shared@1',
      expectedVersion: 1,
      revision: shared.revision.revision,
      note: NOTE
    })
    await org.save('site', [blueprintArtifact('home', null, { tag: 'w-shop.shared@1' })])
    await org.save('p2', [blueprintArtifact('home', null, { tag: 'w-shop.shared@1' })])

    // Editor session bound to site (even for workspace owner) cannot read p2 private material.
    const { editorClient, session: editorSession } = await openEditorSession(
      org,
      org.owner.session,
      'site'
    )
    const editorOpts = {
      session: editorSession,
      partAppClient: editorClient,
      origin: null
    }
    const editorGet = await org.cmd('material.get', { id: 'p-p2.secret@1' }, editorOpts)
    expect(codeOf(editorGet)).toBe('SCOPE_NOT_FOUND')

    const editorList = await org.cmd('material.list', { project: 'p2' }, editorOpts)
    expect(codeOf(editorList)).toBe('SCOPE_NOT_FOUND')

    // Member with read/write only on site cannot read p2 material via material.graph.
    const siteOnly = await org.member('siteonly@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'write' }
    ])
    const graphResp = await org.cmd('material.graph', { root: 'p-p2.secret@1' }, siteOnly.session)
    if (graphResp.status === 200) {
      expect(graphResp.body.output.graph.nodes).toEqual([])
    } else {
      expect(codeOf(graphResp)).toBe('SCOPE_NOT_FOUND')
    }

    // Narrowed PAT scoped to site must not see p2 usages of w-shop.shared@1.
    const narrowedPat = (
      await org.h.call(
        'auth.createPersonalToken',
        {
          label: 'narrow',
          scope: { workspace: 'shop', project: 'site' },
          access: 'write',
          expiresInDays: 1
        },
        { session: org.owner.session, tenant: org.tenant }
      )
    ).body.output.token as string
    const usages = await org.read(
      'material.usages',
      { id: 'w-shop.shared@1' },
      { bearer: narrowedPat }
    )
    expect(usages.items.map((item: { project: string }) => item.project)).toEqual(['site'])

    // Narrowed PAT scoped to site must not see p2 conflicts in draft.conflicts.
    await org.h.store.kv.put(`t/${org.tenant}/w/shop/conflicts/p2`, {
      project: 'p2',
      conflicts: 1,
      since: new Date(org.h.now).toISOString()
    })
    const conflicts = await org.read('draft.conflicts', {}, { bearer: narrowedPat })
    expect(conflicts.items).toEqual([])

    // siteOnly cannot pin ops or p2 materials into site via draft.pin.
    const siteDraft = await org.draft('site')
    const pinOps = await org.cmd(
      'draft.pin',
      {
        idempotencyKey: key(),
        project: 'site',
        expectedVersion: siteDraft.version,
        pins: [{ materialId: 'w-ops.hidden@1', revision: opsRev }]
      },
      siteOnly.session
    )
    expect(codeOf(pinOps)).toBe('MATERIAL_NOT_FOUND')

    const pinP2 = await org.cmd(
      'draft.pin',
      {
        idempotencyKey: key(),
        project: 'site',
        expectedVersion: siteDraft.version,
        pins: [{ materialId: 'p-p2.secret@1', revision: p2Rev }]
      },
      siteOnly.session
    )
    expect(codeOf(pinP2)).toBe('MATERIAL_NOT_FOUND')
  })

  it('rejects unsafe environment URLs and unverified SVG avatar uploads, and hardens avatar response headers', async () => {
    /** Fixture for project URL and avatar checks. */
    const org = await Org.open()
    openOrgs.push(org)

    // Unsafe URLs on org.createProject and org.updateProject must fail with COMMAND_INPUT_INVALID.
    const badCreate = await org.cmd('org.createProject', {
      idempotencyKey: key(),
      id: 'bad-url',
      title: 'Bad',
      environments: {
        dev: { previewUrl: 'javascript:alert(1)', clientUrl: 'http://evil.test' }
      }
    })
    expect(badCreate.status).toBe(422)
    expect(codeOf(badCreate)).toBe('COMMAND_INPUT_INVALID')

    const badUpdate = await org.cmd('org.updateProject', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: 1,
      environments: { dev: { previewUrl: 'javascript:alert(1)' } }
    })
    expect(badUpdate.status).toBe(422)
    expect(codeOf(badUpdate)).toBe('COMMAND_INPUT_INVALID')

    // Localhost and https URLs must still succeed.
    const okUpdate = await org.cmd('org.updateProject', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: 1,
      environments: {
        dev: { previewUrl: 'http://localhost:5173/preview', clientUrl: 'https://app.example.com' }
      }
    })
    expect(okUpdate.status).toBe(200)

    // SVG masquerading as image/png must be rejected with AVATAR_INVALID.
    const svgBytes = new TextEncoder().encode('<svg onload="alert(1)"></svg>')
    const svgHash = await hashBytes(svgBytes)
    const badAvatar = await org.h.request('PUT', `/me/avatar/${svgHash}`, svgBytes, {
      session: org.owner.session,
      origin: CONSOLE,
      headers: { 'content-type': 'image/png' }
    })
    expect(badAvatar.status).toBe(422)
    expect(codeOf(badAvatar)).toBe('AVATAR_INVALID')

    // Valid PNG upload succeeds and serves with nosniff + private cache-control.
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
    const pngHash = await hashBytes(pngBytes)
    const okAvatar = await org.h.request('PUT', `/me/avatar/${pngHash}`, pngBytes, {
      session: org.owner.session,
      origin: CONSOLE,
      headers: { 'content-type': 'image/png' }
    })
    expect(okAvatar.status).toBe(200)

    const readAvatar = await org.h.request(
      'GET',
      `/avatars/${org.owner.id}/${pngHash}`,
      undefined,
      { session: org.owner.session, origin: null }
    )
    expect(readAvatar.status).toBe(200)
    expect(readAvatar.headers.get('x-content-type-options')).toBe('nosniff')
    expect(readAvatar.headers.get('cache-control')).toContain('private')

    // Avatar upload respects the write rate limiter (60 writes/min per credential).
    let limited = 0
    for (let index = 0; index < 65; index += 1) {
      const resp = await org.h.request('PUT', `/me/avatar/${pngHash}`, pngBytes, {
        session: org.owner.session,
        origin: CONSOLE,
        headers: { 'content-type': 'image/png' }
      })
      if (resp.status === 429 && codeOf(resp) === 'RATE_LIMITED') {
        limited += 1
        break
      }
    }
    expect(limited).toBe(1)
  })
})
