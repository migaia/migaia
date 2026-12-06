import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { CONSOLE } from './identity/harness.ts'
import { codeOf, Org } from './org.ts'

/** Open fixtures closed after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Opens an `Org` fixture and registers it for teardown. */
async function openOrg(): Promise<Org> {
  /** Fresh fixture with owner, workspaces `shop`/`ops`, and project `site`. */
  const org = await Org.open()
  open.push(org)
  return org
}

/** Encodes UTF-8 text into base64 for `PUT /tree` payloads. */
function b64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64')
}

describe('catalog delivery HTTP routes (tree, copy, builds, env delivery, presets)', () => {
  it('syncs project trees via GET/PUT /tree and GET /tree/blobs/:hash with 409 conflict and auth guards', async () => {
    /** Tenant fixture with owner and read-only member. */
    const org = await openOrg()
    /** Member holding only read access on project `site`. */
    const reader = await org.member('reader@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Outsider in another personal tenant. */
    const outsider = await org.h.signup('outsider@x.io', 'Outsider')
    /** Read-only personal access token of the owner. */
    const readPat = await org.pat(org.owner, 'read')
    /** Project base HTTP path. */
    const base = `/t/${org.tenant}/w/shop/p/site`

    // Unauthenticated request -> 401 AUTH_REQUIRED; stale session also emits Part-Session-Clear.
    const unauth = await org.h.request('GET', `${base}/tree`, undefined, { origin: null })
    expect(unauth.status).toBe(401)
    expect(codeOf(unauth)).toBe(PartCatalogErrorCode.authRequired)

    const stale = await org.h.request('GET', `${base}/tree`, undefined, {
      session: 'expired-session-token',
      origin: CONSOLE
    })
    expect(stale.status).toBe(401)
    expect(codeOf(stale)).toBe(PartCatalogErrorCode.authRequired)
    expect(stale.headers.get('part-session-clear')).toBe('1')

    // Outsider cannot probe project tree existence -> 404 SCOPE_NOT_FOUND.
    const hidden = await org.h.request('GET', `${base}/tree`, undefined, {
      session: outsider.session
    })
    expect(hidden.status).toBe(404)
    expect(codeOf(hidden)).toBe(PartCatalogErrorCode.scopeNotFound)

    // Initial GET /tree returns rev 0 and empty lists.
    const initial = await org.h.request('GET', `${base}/tree`, undefined, {
      session: org.owner.session
    })
    expect(initial.status).toBe(200)
    expect(initial.body).toEqual({ rev: 0, files: [], deleted: [] })

    // Bad Origin on session PUT /tree -> 403 ORIGIN_REJECTED.
    const badOrigin = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: [{ path: 'a.json', bytesBase64: b64('{}') }] },
      { session: org.owner.session, origin: 'http://evil.example' }
    )
    expect(badOrigin.status).toBe(403)
    expect(codeOf(badOrigin)).toBe(PartCatalogErrorCode.originRejected)

    // Reader member and read-only PAT cannot PUT /tree -> 403 AUTH_FORBIDDEN.
    const readerPut = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: [{ path: 'a.json', bytesBase64: b64('{}') }] },
      { session: reader.session }
    )
    expect(readerPut.status).toBe(403)
    expect(codeOf(readerPut)).toBe(PartCatalogErrorCode.authForbidden)

    const patPut = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: [{ path: 'a.json', bytesBase64: b64('{}') }] },
      { bearer: readPat, origin: null }
    )
    expect(patPut.status).toBe(403)
    expect(codeOf(patPut)).toBe(PartCatalogErrorCode.authForbidden)

    // Owner pushes rev 0 -> rev 1.
    const push1 = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 0,
        changes: [
          { path: 'pages/home.json', bytesBase64: b64('{"id":"home"}') },
          { path: 'stores/ui.ts', content: 'export const tab = "all"' }
        ]
      },
      { session: org.owner.session }
    )
    expect(push1.status).toBe(200)
    expect(push1.body.rev).toBe(1)
    expect(push1.body.changed).toEqual(['pages/home.json', 'stores/ui.ts'])

    // Reader and read-only PAT can GET /tree and GET /tree/blobs/:hash.
    const pull1 = await org.h.request('GET', `${base}/tree`, undefined, {
      bearer: readPat,
      origin: null
    })
    expect(pull1.status).toBe(200)
    expect(pull1.body.rev).toBe(1)
    /** Hash of `pages/home.json`. */
    const homeEntry = (pull1.body.files as { path: string; hash: string }[]).find(
      (f) => f.path === 'pages/home.json'
    )
    expect(homeEntry).toBeDefined()

    const blob = await org.h.request(
      'GET',
      `${base}/tree/blobs/${encodeURIComponent(homeEntry?.hash ?? '')}`,
      undefined,
      { session: reader.session }
    )
    expect(blob.status).toBe(200)
    expect(blob.text).toBe('{"id":"home"}')

    // Push rev 1 -> rev 2 modifying home.json and deleting stores/ui.ts.
    const push2 = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 1,
        changes: [{ path: 'pages/home.json', bytesBase64: b64('{"id":"home","v":2}') }],
        deletes: ['stores/ui.ts']
      },
      { session: org.owner.session }
    )
    expect(push2.status).toBe(200)
    expect(push2.body.rev).toBe(2)

    // Invalid `?since` query parameter returns 400 REQUEST_INVALID.
    const badSince = await org.h.request('GET', `${base}/tree?since=abc`, undefined, {
      session: reader.session
    })
    expect(badSince.status).toBe(400)
    expect(codeOf(badSince)).toBe(PartCatalogErrorCode.requestInvalid)

    // Incremental pull ?since=1 returns only changed & deleted entries.
    const delta = await org.h.request('GET', `${base}/tree?since=1`, undefined, {
      session: reader.session
    })
    expect(delta.status).toBe(200)
    expect(delta.body.rev).toBe(2)
    expect((delta.body.files as { path: string }[]).map((f) => f.path)).toEqual(['pages/home.json'])
    expect(delta.body.deleted).toEqual(['stores/ui.ts'])

    // Stale push from base 1 fails with 409 PROJECT_REVISION_CONFLICT and conflict paths.
    const conflict = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 1,
        changes: [{ path: 'pages/home.json', bytesBase64: b64('{"id":"home","v":99}') }]
      },
      { session: org.owner.session }
    )
    expect(conflict.status).toBe(409)
    expect(codeOf(conflict)).toBe(PartCatalogErrorCode.projectRevisionConflict)
    expect(conflict.body.currentRev).toBe(2)
    expect(conflict.body.conflicts).toEqual(['pages/home.json'])

    // Archived project rejects PUT /tree with 409 PROJECT_ARCHIVED.
    await org.ok('org.archiveProject', { project: 'site' })
    const archivedPut = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 2, changes: [{ path: 'x.txt', content: 'hi' }] },
      { session: org.owner.session }
    )
    expect(archivedPut.status).toBe(409)
    expect(codeOf(archivedPut)).toBe(PartCatalogErrorCode.projectArchived)
  })

  it('copies projects atomically via POST /copy with permission enforcement and upstream tracking', async () => {
    /** Tenant fixture with source project tree. */
    const org = await openOrg()
    /** Member who can read `shop/site` and write in workspace `ops`, but cannot write in `shop`. */
    const member = await org.member('copier@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' },
      { scope: { workspace: 'ops' }, access: 'write' }
    ])
    /** Source project base path. */
    const srcBase = `/t/${org.tenant}/w/shop/p/site`

    // Seed source project tree including `part.libs.lock.json`.
    const seeded = await org.h.request(
      'PUT',
      `${srcBase}/tree`,
      {
        base: 0,
        changes: [
          { path: 'pages/index.json', content: '{"id":"index"}' },
          { path: 'part.libs.lock.json', content: '{"libs":{"acme/ui":2}}' }
        ]
      },
      { session: org.owner.session }
    )
    expect(seeded.status).toBe(200)

    // Member lacking write access on target workspace `shop` is refused with 403 AUTH_FORBIDDEN.
    const forbidden = await org.h.request(
      'POST',
      `${srcBase}/copy`,
      { name: 'site-copy', title: 'Site Copy', workspace: 'shop' },
      { session: member.session }
    )
    expect(forbidden.status).toBe(403)
    expect(codeOf(forbidden)).toBe(PartCatalogErrorCode.authForbidden)

    // Same member copying into workspace `ops` (where they hold write) succeeds.
    const copied = await org.h.request(
      'POST',
      `${srcBase}/copy`,
      { name: 'site-fork', title: 'Site Fork', workspace: 'ops' },
      { session: member.session }
    )
    expect(copied.status).toBe(200)
    expect(copied.body.copiedFiles).toBe(2)
    expect((copied.body.project as { upstream?: unknown }).upstream).toEqual({
      tenant: org.tenant,
      workspace: 'shop',
      project: 'site',
      rev: 1
    })

    // Copied project tree is readable immediately via GET /tree.
    const dstTree = await org.h.request(
      'GET',
      `/t/${org.tenant}/w/ops/p/site-fork/tree`,
      undefined,
      {
        session: org.owner.session
      }
    )
    expect(dstTree.status).toBe(200)
    expect(dstTree.body.rev).toBe(1)
    expect((dstTree.body.files as { path: string }[]).map((f) => f.path).sort()).toEqual([
      'pages/index.json',
      'part.libs.lock.json'
    ])

    // Self-copy (source === target) does not deadlock and returns 409 PROJECT_EXISTS.
    const selfCopy = await org.h.request(
      'POST',
      `${srcBase}/copy`,
      { name: 'site', title: 'Same', workspace: 'shop' },
      { session: org.owner.session }
    )
    expect(selfCopy.status).toBe(409)
    expect(codeOf(selfCopy)).toBe(PartCatalogErrorCode.projectExists)

    // Duplicate target copy fails with 409 PROJECT_EXISTS.
    const duplicate = await org.h.request(
      'POST',
      `${srcBase}/copy`,
      { name: 'site-fork', title: 'Duplicate', workspace: 'ops' },
      { session: org.owner.session }
    )
    expect(duplicate.status).toBe(409)
    expect(codeOf(duplicate)).toBe(PartCatalogErrorCode.projectExists)
  })

  it('runs isolated builds, publishes, promotes, and rolls back with release permission boundaries', async () => {
    /** Tenant fixture with writer (no publish) and publisher members. */
    const org = await openOrg()
    /** Member with `write` only (may build and publish `dev`, NOT `staging`/`prod`). */
    const writer = await org.member('writer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'write' }
    ])
    /** Member with `read` only. */
    const reader = await org.member('viewer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Project base HTTP path. */
    const base = `/t/${org.tenant}/w/shop/p/site`

    // Seed tree file so isolated build materializes rev 1.
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 0,
        changes: [{ path: 'part.project.json', content: '{"org":"x","project":"site"}' }]
      },
      { session: writer.session }
    )
    expect(pushed.status).toBe(200)

    // Reader cannot trigger builds -> 403 AUTH_FORBIDDEN.
    const readerBuild = await org.h.request(
      'POST',
      `${base}/builds`,
      {},
      {
        session: reader.session
      }
    )
    expect(readerBuild.status).toBe(403)
    expect(codeOf(readerBuild)).toBe(PartCatalogErrorCode.authForbidden)

    // Writer triggers build 1 and publishes to `dev`.
    const b1Res = await org.h.request('POST', `${base}/builds`, {}, { session: writer.session })
    expect(b1Res.status).toBe(200)
    /** First succeeded build record. */
    const b1 = b1Res.body.build as { id: string; status: string; artifactHash: string; rev: number }
    expect(b1.status).toBe('succeeded')
    expect(b1.rev).toBe(1)
    expect(b1.artifactHash).toBeTruthy()

    const pubDev1 = await org.h.request(
      'POST',
      `${base}/env/dev/publish`,
      { buildId: b1.id },
      { session: writer.session }
    )
    expect(pubDev1.status).toBe(200)
    expect(pubDev1.body.buildId).toBe(b1.id)
    expect(pubDev1.body.artifactHash).toBe(b1.artifactHash)

    // Writer cannot publish or promote to `prod` -> 403 AUTH_FORBIDDEN.
    const writerProdPub = await org.h.request(
      'POST',
      `${base}/env/prod/publish`,
      { buildId: b1.id },
      { session: writer.session }
    )
    expect(writerProdPub.status).toBe(403)
    expect(codeOf(writerProdPub)).toBe(PartCatalogErrorCode.authForbidden)

    const writerProdPromote = await org.h.request(
      'POST',
      `${base}/env/prod/promote`,
      { from: 'dev' },
      { session: writer.session }
    )
    expect(writerProdPromote.status).toBe(403)
    expect(codeOf(writerProdPromote)).toBe(PartCatalogErrorCode.authForbidden)

    // Rollback with no previous build -> 409 ENV_NO_PREVIOUS_BUILD.
    const noPrev = await org.h.request('POST', `${base}/env/dev/rollback`, undefined, {
      session: writer.session
    })
    expect(noPrev.status).toBe(409)
    expect(codeOf(noPrev)).toBe(PartCatalogErrorCode.envNoPreviousBuild)

    // Trigger build 2, publish to dev, owner promotes dev -> prod (same artifactHash), rollback dev -> b1.
    const b2Res = await org.h.request('POST', `${base}/builds`, {}, { session: org.owner.session })
    expect(b2Res.status).toBe(200)
    /** Second succeeded build record. */
    const b2 = b2Res.body.build as { id: string; artifactHash: string }
    expect(b2.id).not.toBe(b1.id)

    const pubDev2 = await org.h.request(
      'POST',
      `${base}/env/dev/publish`,
      { buildId: b2.id },
      { session: org.owner.session }
    )
    expect(pubDev2.status).toBe(200)

    const promoted = await org.h.request(
      'POST',
      `${base}/env/prod/promote`,
      { from: 'dev' },
      { session: org.owner.session }
    )
    expect(promoted.status).toBe(200)
    expect(promoted.body.buildId).toBe(b2.id)
    expect(promoted.body.artifactHash).toBe(b2.artifactHash)

    // Rollback with empty body (as `partom rollback` sends) restores b1.
    const rolled = await org.h.request('POST', `${base}/env/dev/rollback`, undefined, {
      session: writer.session
    })
    expect(rolled.status).toBe(200)
    expect(rolled.body.buildId).toBe(b1.id)
    expect(rolled.body.artifactHash).toBe(b1.artifactHash)

    // `PUT /env/dev` (used by `partom publish dev`) builds and publishes in one request.
    const putPub = await org.h.request(
      'PUT',
      `${base}/env/dev`,
      { rev: 1 },
      { session: writer.session }
    )
    expect(putPub.status).toBe(200)
    expect(putPub.body.buildId).toBeTruthy()
    expect(putPub.body.artifactHash).toBeTruthy()
    // Roll back dev back to b1 so env pointer assertions below remain deterministic.
    const rolledAfterPut = await org.h.request('POST', `${base}/env/dev/rollback`, undefined, {
      session: writer.session
    })
    expect(rolledAfterPut.status).toBe(200)
    expect(rolledAfterPut.body.buildId).toBe(b1.id)

    // GET /builds and console command POST /t/:t/w/:w/cmd/delivery.listBuilds both return builds & pointers.
    const listedGet = await org.h.request('GET', `${base}/builds`, undefined, {
      session: reader.session
    })
    expect(listedGet.status).toBe(200)
    expect((listedGet.body.builds as { id: string }[]).map((b) => b.id)).toContain(b1.id)
    expect((listedGet.body.builds as { id: string }[]).map((b) => b.id)).toContain(b2.id)
    expect(
      (listedGet.body.envs as { dev?: { buildId: string }; prod?: { buildId: string } }).dev
        ?.buildId
    ).toBe(b1.id)
    expect(
      (listedGet.body.envs as { dev?: { buildId: string }; prod?: { buildId: string } }).prod
        ?.buildId
    ).toBe(b2.id)

    const listedCmd = await org.h.request(
      'POST',
      `/t/${org.tenant}/w/shop/cmd/delivery.listBuilds`,
      { project: 'site' },
      { session: reader.session }
    )
    expect(listedCmd.status).toBe(200)
    expect((listedCmd.body.builds as { id: string }[]).length).toBeGreaterThanOrEqual(2)
    expect(
      (listedCmd.body.output as { builds: { id: string }[] }).builds.length
    ).toBeGreaterThanOrEqual(2)
  })

  it('serves versioned presets over REST GET/POST /t/:t/presets and console commands preset.list/preset.create', async () => {
    /** Tenant fixture with owner and non-admin member. */
    const org = await openOrg()
    /** Regular tenant member (may list presets, may not create them). */
    const member = await org.member('member@x.io')
    /** Outsider in another tenant. */
    const outsider = await org.h.signup('other@x.io', 'Other')

    // Outsider cannot read tenant presets -> 404 SCOPE_NOT_FOUND.
    const hidden = await org.h.request('GET', `/t/${org.tenant}/presets`, undefined, {
      session: outsider.session
    })
    expect(hidden.status).toBe(404)
    expect(codeOf(hidden)).toBe(PartCatalogErrorCode.scopeNotFound)

    // Non-admin member cannot create presets via REST or command -> 403 AUTH_FORBIDDEN.
    const memberRest = await org.h.request(
      'POST',
      `/t/${org.tenant}/presets`,
      { id: 'member-try', name: 'Nope' },
      { session: member.session }
    )
    expect(memberRest.status).toBe(403)
    expect(codeOf(memberRest)).toBe(PartCatalogErrorCode.authForbidden)

    const memberCmd = await org.h.request(
      'POST',
      `/t/${org.tenant}/cmd/preset.create`,
      { id: 'member-try', name: 'Nope', style: 'radix-nova', baseColor: 'zinc', radius: '0.5rem' },
      { session: member.session }
    )
    expect(memberCmd.status).toBe(403)
    expect(codeOf(memberCmd)).toBe(PartCatalogErrorCode.authForbidden)

    // Owner creates preset via REST POST /t/:t/presets.
    const restCreated = await org.h.request(
      'POST',
      `/t/${org.tenant}/presets`,
      {
        id: 'acme-nova',
        name: 'Acme Nova',
        shadcn: {
          style: 'radix-nova',
          base: 'radix',
          baseColor: 'zinc',
          iconLibrary: 'lucide',
          radius: '0.5rem'
        },
        tailwind: {
          lightVars: { '--background': '#ffffff' },
          darkVars: { '--background': '#09090b' }
        },
        components: ['shadcn:card'],
        defaultPlugins: ['router']
      },
      { session: org.owner.session }
    )
    expect(restCreated.status).toBe(200)
    expect((restCreated.body.preset as { id: string; version: number }).id).toBe('acme-nova')
    expect((restCreated.body.preset as { id: string; version: number }).version).toBe(1)

    // Duplicate id fails with 409 MATERIAL_EXISTS.
    const dup = await org.h.request(
      'POST',
      `/t/${org.tenant}/presets`,
      { id: 'acme-nova', name: 'Duplicate' },
      { session: org.owner.session }
    )
    expect(dup.status).toBe(409)
    expect(codeOf(dup)).toBe(PartCatalogErrorCode.materialExists)

    // Owner creates preset via console command POST /t/:t/cmd/preset.create (console-action payload).
    const cmdCreated = await org.h.request(
      'POST',
      `/t/${org.tenant}/cmd/preset.create`,
      {
        id: 'acme-slate',
        name: 'Acme Slate',
        style: 'radix-vega',
        baseColor: 'slate',
        radius: '0.75rem'
      },
      { session: org.owner.session }
    )
    expect(cmdCreated.status).toBe(200)
    expect((cmdCreated.body.preset as { id: string; version: number }).id).toBe('acme-slate')
    expect(
      (cmdCreated.body.output as { preset: { id: string; shadcn: { radius: string } } }).preset
        .shadcn.radius
    ).toBe('0.75rem')

    // Regular member can read presets via both GET /t/:t/presets and POST /t/:t/cmd/preset.list.
    const restList = await org.h.request('GET', `/t/${org.tenant}/presets`, undefined, {
      session: member.session
    })
    expect(restList.status).toBe(200)
    expect((restList.body.presets as { id: string }[]).map((p) => p.id).sort()).toEqual([
      'acme-nova',
      'acme-slate'
    ])

    const cmdList = await org.h.request(
      'POST',
      `/t/${org.tenant}/cmd/preset.list`,
      {},
      {
        session: member.session
      }
    )
    expect(cmdList.status).toBe(200)
    expect((cmdList.body.presets as { id: string }[]).map((p) => p.id).sort()).toEqual([
      'acme-nova',
      'acme-slate'
    ])
    expect(
      (cmdList.body.output as { presets: { id: string }[] }).presets.map((p) => p.id).sort()
    ).toEqual(['acme-nova', 'acme-slate'])
  })
})
