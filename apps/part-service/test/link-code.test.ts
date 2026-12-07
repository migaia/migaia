/**
 * Unit tests covering upstream `governance.sync` (dry-run + apply), `project.applyScaffold` (custom
 * library + main.css + customScripts + repository + locked Org overrides; an app scaffold keeps the
 * dependencies of the plugins the project enables), and `link.mintCode` / `POST /link/redeem`
 * (single-use + `LINK_CODE_CONSUMED` + `LINK_CODE_EXPIRED`).
 */
import { afterEach, describe, expect, test } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { ProjectTreeStore } from '../src/project-tree/index.ts'
import { IdentityHeader, StoreKey } from '../src/text.ts'
import { Harness, type IAnswer, key } from './identity/harness.ts'

/** Open harnesses closed after each test. */
const open: Harness[] = []

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** Sends one JSON POST request through the test harness. */
function postJson(
  h: Harness,
  session: string,
  path: string,
  body: unknown,
  auth = true
): Promise<IAnswer> {
  return h.request('POST', path, body, auth ? { session } : { origin: null })
}

/** Dependencies of the project's current `package.json`. */
async function packageDependencies(
  h: Harness,
  trees: ProjectTreeStore,
  prefix: string
): Promise<Record<string, string>> {
  /** Committed project head. */
  const head = await trees.readHead(h.store.kv, prefix)
  /** Serialized package.json bytes. */
  const bytes = await trees.readBlob(h.store.kv, prefix, head.files['package.json']!.hash)
  return (JSON.parse(new TextDecoder().decode(bytes!)) as { dependencies: Record<string, string> })
    .dependencies
}

/** Opens a fresh catalog harness and creates one owner user, workspace, and starter project. */
async function setupProject() {
  /** Catalog test harness. */
  const h = await Harness.open({ catalogFacts: true })
  open.push(h)
  /** Owner signup response. */
  const signup = await h.call(
    'auth.signup',
    {
      email: 'owner@acme.test',
      displayName: 'Acme Owner',
      password: 'strong-password-1234'
    },
    {}
  )
  expect(signup.status).toBe(200)
  /** Owner session token. */
  const session = signup.headers.get(IdentityHeader.sessionSet)!
  /** Authenticated identity snapshot. */
  const me = await h.call('auth.me', {}, { session })
  /** Tenant slug. */
  const tenant = (
    me.body as { readonly output: { readonly tenants: readonly { readonly id: string }[] } }
  ).output.tenants[0]!.id
  /** Workspace slug. */
  const workspace = 'ws-main'
  /** Project slug. */
  const project = 'orders-app'
  /** Workspace creation response. */
  const wsRes = await h.call(
    'org.createWorkspace',
    { idempotencyKey: key(), id: workspace, title: 'Main' },
    { session, tenant }
  )
  expect(wsRes.status).toBe(200)
  /** Project creation response. */
  const projRes = await h.call(
    'org.createProject',
    { idempotencyKey: key(), id: project, title: 'Orders App', preset: 'tianshu-web' },
    { session, tenant, workspace }
  )
  expect(projRes.status).toBe(200)

  return { h, session, tenant, workspace, project }
}

describe('governance.sync, project.applyScaffold, and one-time linkCode', () => {
  test('governance.sync dry-run and apply upgrades an existing project tree when Org ships a new version', async () => {
    const { h, session, tenant, workspace, project } = await setupProject()
    /** First Org model source. */
    const v1Source = [
      "import { defineModel } from '@migaia/part-host'",
      'export default defineModel({ fields: { id: { type: "string" } } })'
    ].join('\n')
    /** First Org governance upsert response. */
    const upsert1 = await postJson(h, session, `/t/${tenant}/cmd/governance.upsert`, {
      input: { id: 'org-policy', scope: 'org', name: 'Org Policy', source: v1Source }
    })
    expect(upsert1.status).toBe(200)

    // Dry-run reports added file without advancing rev
    /** Dry-run sync response. */
    const dryRes = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/governance.sync`,
      { input: { apply: false } }
    )
    expect(dryRes.status).toBe(200)
    /** Parsed dry-run result. */
    const dry = dryRes.body as {
      applied: boolean
      rev: number
      added: string[]
      updated: string[]
    }
    expect(dry.applied).toBe(false)
    expect(dry.rev).toBe(1)
    expect(dry.added).toEqual(['models/org-policy.ts'])

    // Apply commits rev 2
    /** Apply sync response. */
    const applyRes = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/governance.sync`,
      { input: { apply: true } }
    )
    expect(applyRes.status).toBe(200)
    /** Parsed apply result. */
    const applied = applyRes.body as {
      applied: boolean
      rev: number
      added: string[]
    }
    expect(applied.applied).toBe(true)
    expect(applied.rev).toBe(2)
    expect(applied.added).toEqual(['models/org-policy.ts'])

    // Org updates asset -> sync upgrades project tree to rev 3
    /** Second Org model source. */
    const v2Source = [
      "import { defineModel } from '@migaia/part-host'",
      'export default defineModel({ fields: { id: { type: "string" }, level: { type: "number" } } })'
    ].join('\n')
    /** Second Org governance upsert response. */
    const upsert2 = await postJson(h, session, `/t/${tenant}/cmd/governance.upsert`, {
      input: { id: 'org-policy', scope: 'org', name: 'Org Policy', source: v2Source }
    })
    expect(upsert2.status).toBe(200)

    /** Upgrade sync response. */
    const upRes = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/governance.sync`,
      { input: { apply: true } }
    )
    expect(upRes.status).toBe(200)
    /** Parsed upgrade result. */
    const upgraded = upRes.body as {
      applied: boolean
      rev: number
      updated: string[]
    }
    expect(upgraded.applied).toBe(true)
    expect(upgraded.rev).toBe(3)
    expect(upgraded.updated).toEqual(['models/org-policy.ts'])
  })

  test('project.applyScaffold writes custom library package.json, main.css, scripts, repository, and locked Org overrides', async () => {
    const { h, session, tenant, workspace, project } = await setupProject()
    /** Scaffold application response. */
    const res = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/project.applyScaffold`,
      {
        input: {
          presetId: 'tianshu-web',
          projectKind: 'library',
          themeStrategy: {
            mode: 'global-style',
            entryCss: 'main.css',
            tokenCss: 'token.css',
            importTokensInEntry: true
          },
          private: false,
          sideEffects: ['*.css'],
          repository: 'https://github.com/acme/orders-lib',
          customScripts: { storybook: 'storybook dev' },
          projectOverrides: { lodash: '^4.17.21' }
        }
      }
    )
    expect(res.status).toBe(200)
    /** Parsed scaffold result. */
    const body = res.body as { rev: number; files: string[] }
    expect(body.rev).toBe(2)
    expect(body.files).toContain('package.json')
    expect(body.files).toContain('themes/token.css')
    expect(body.files).toContain('themes/main.css')

    /** Project tree store reader. */
    const trees = new ProjectTreeStore()
    /** Project scope prefix. */
    const prefix = StoreKey.projectScope(tenant, workspace, project)
    /** Committed project head. */
    const head = await trees.readHead(h.store.kv, prefix)
    /** Serialized package.json bytes. */
    const pkgBytes = await trees.readBlob(h.store.kv, prefix, head.files['package.json']!.hash)
    /** Parsed package.json manifest. */
    const pkg = JSON.parse(new TextDecoder().decode(pkgBytes!)) as Record<string, unknown>
    expect(pkg.private).toBe(false)
    expect(pkg.repository).toEqual({ type: 'git', url: 'https://github.com/acme/orders-lib' })
    expect(pkg.exports).toBeDefined()
    expect(Array.isArray(pkg.files)).toBe(true)
    expect((pkg.scripts as Record<string, string>).storybook).toBe('storybook dev')
    // Project override preserved with no hardcoded esbuild override
    expect((pkg.overrides as Record<string, string>).esbuild).toBeUndefined()
    expect((pkg.overrides as Record<string, string>).lodash).toBe('^4.17.21')

    /** Serialized themes/main.css bytes. */
    const mainCssBytes = await trees.readBlob(
      h.store.kv,
      prefix,
      head.files['themes/main.css']!.hash
    )
    expect(new TextDecoder().decode(mainCssBytes!)).toContain("@import './token.css'")
  })

  test('project.applyScaffold keeps the dependencies of the plugins the project enables', async () => {
    const { h, session, tenant, workspace, project } = await setupProject()
    /** Project tree store reader. */
    const trees = new ProjectTreeStore()
    /** Project scope prefix. */
    const prefix = StoreKey.projectScope(tenant, workspace, project)
    /** Dependencies of the starter's package.json, derived from the preset's plugins. */
    const starter = await packageDependencies(h, trees, prefix)
    expect(Object.keys(starter)).toContain('react-router')
    /** Scaffold application response, as the console sends it after creating the project. */
    const res = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/project.applyScaffold`,
      { input: { presetId: 'tianshu-web', projectKind: 'app' } }
    )
    expect(res.status).toBe(200)
    expect(await packageDependencies(h, trees, prefix)).toEqual(starter)
  })

  test('project.applyScaffold names the package with the chosen scope and applies the theme mode', async () => {
    const { h, session, tenant, workspace, project } = await setupProject()
    /** Scaffold application response, in the shape the console sends. */
    const res = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/project.applyScaffold`,
      {
        input: {
          presetId: 'admin',
          projectKind: 'app',
          packageScope: '@acme',
          themeStrategy: { mode: 'hybrid', entryCss: 'main.css' }
        }
      }
    )
    expect(res.status).toBe(200)
    expect((res.body as { files: string[] }).files).toContain('themes/main.css')
    /** Project tree store reader. */
    const trees = new ProjectTreeStore()
    /** Project scope prefix. */
    const prefix = StoreKey.projectScope(tenant, workspace, project)
    /** Committed project head. */
    const head = await trees.readHead(h.store.kv, prefix)
    /** Serialized package.json bytes. */
    const bytes = await trees.readBlob(h.store.kv, prefix, head.files['package.json']!.hash)
    expect((JSON.parse(new TextDecoder().decode(bytes!)) as { name: string }).name).toBe(
      `@acme/${project}`
    )
  })

  test('link.mintCode -> POST /link/redeem succeeds once, rejects replay with LINK_CODE_CONSUMED, and rejects expired with LINK_CODE_EXPIRED', async () => {
    const { h, session, tenant, workspace, project } = await setupProject()
    /** Mint code response. */
    const mintRes = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/link.mintCode`,
      { input: {} }
    )
    expect(mintRes.status).toBe(200)
    /** Parsed mint result. */
    const minted = mintRes.body as {
      code: string
      expiresAt: string
      command: string
    }
    expect(minted.code.startsWith('ptm_lnk_')).toBe(true)
    expect(minted.command).toContain(`--code ${minted.code}`)

    // First redeem succeeds
    /** First redeem response. */
    const redeem1 = await postJson(h, session, '/link/redeem', { code: minted.code }, false)
    expect(redeem1.status).toBe(200)
    /** Bound project coordinates. */
    const bound = redeem1.body as { org: string; workspace: string; project: string }
    expect(bound.org).toBe(tenant)
    expect(bound.workspace).toBe(workspace)
    expect(bound.project).toBe(project)

    // Second redeem fails with 409 LINK_CODE_CONSUMED
    /** Replayed redeem response. */
    const redeem2 = await postJson(h, session, '/link/redeem', { code: minted.code }, false)
    expect(redeem2.status).toBe(409)
    expect(redeem2.body.error?.code).toBe(PartCatalogErrorCode.linkCodeConsumed)

    // Expired code fails with 410 LINK_CODE_EXPIRED
    /** Second mint response for expiry check. */
    const mint2Res = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/link.mintCode`,
      { input: {} }
    )
    /** Second minted code payload. */
    const minted2 = mint2Res.body as { code: string }
    h.advance(6 * 60_000)
    /** Expired redeem response. */
    const redeemExp = await postJson(h, session, '/link/redeem', { code: minted2.code }, false)
    expect(redeemExp.status).toBe(410)
    expect(redeemExp.body.error?.code).toBe(PartCatalogErrorCode.linkCodeExpired)
  })

  test('governance.sync detects 3-way conflicts, honours decisions & lockedVersions, and dev-sessions tracks TTL expiry', async () => {
    const { h, session, tenant, workspace, project } = await setupProject()
    const v1 = [
      "import { defineModel } from '@migaia/part-host'",
      'export default defineModel({ fields: { id: { type: "string" } } })'
    ].join('\n')
    expect(
      (
        await postJson(h, session, `/t/${tenant}/cmd/governance.upsert`, {
          input: { id: 'shared-m', scope: 'org', name: 'Shared', version: '1.0.0', source: v1 }
        })
      ).status
    ).toBe(200)

    // Initial apply records baseHash in sync-lock
    const first = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/governance.sync`,
      { input: { apply: true } }
    )
    expect(first.status).toBe(200)
    expect((first.body as { applied: boolean }).applied).toBe(true)

    // Local project edits models/shared-m.ts directly in tree -> rev 3
    const trees = new ProjectTreeStore()
    const prefix = StoreKey.projectScope(tenant, workspace, project)
    const head = await trees.readHead(h.store.kv, prefix)
    const localEdit = [
      "import { defineModel } from '@migaia/part-host'",
      'export default defineModel({ fields: { id: { type: "string" }, localOnly: { type: "boolean" } } })'
    ].join('\n')
    await h.store.transaction((tx) =>
      trees.putTree(tx, prefix, {
        base: head.rev,
        changes: [{ path: 'models/shared-m.ts', bytes: new TextEncoder().encode(localEdit) }],
        actor: 'user:local',
        now: '2026-11-30T00:00:00Z',
        reason: 'local-edit'
      })
    )

    // Upstream Org ships v2 -> dry-run default reports 3-way conflict without mutating
    const v2 = [
      "import { defineModel } from '@migaia/part-host'",
      'export default defineModel({ fields: { id: { type: "string" }, upstream: { type: "number" } } })'
    ].join('\n')
    await postJson(h, session, `/t/${tenant}/cmd/governance.upsert`, {
      input: { id: 'shared-m', scope: 'org', name: 'Shared', version: '2.0.0', source: v2 }
    })
    const conflictRes = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/governance.sync`,
      { input: {} }
    )
    expect(conflictRes.status).toBe(200)
    const conflictBody = conflictRes.body as {
      applied: boolean
      dryRun: boolean
      conflicts: readonly { path: string; baseHash: string; theirsHash: string; oursHash: string }[]
    }
    expect(conflictBody.applied).toBe(false)
    expect(conflictBody.dryRun).toBe(true)
    expect(conflictBody.conflicts).toHaveLength(1)
    expect(conflictBody.conflicts[0]?.path).toBe('models/shared-m.ts')

    // Version lock prevents overwrite even when apply=true
    const lockedRes = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/governance.sync`,
      { input: { apply: true, lockedVersions: { 'model:shared-m': '1.0.0' } } }
    )
    expect((lockedRes.body as { applied: boolean; locked: string[] }).applied).toBe(false)
    expect((lockedRes.body as { locked: string[] }).locked).toEqual(['models/shared-m.ts'])

    // Explicit accept decision resolves the conflict cleanly
    const acceptRes = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/cmd/governance.sync`,
      { input: { apply: true, decisions: { 'models/shared-m.ts': 'accept' } } }
    )
    expect((acceptRes.body as { applied: boolean; updated: string[] }).applied).toBe(true)
    expect((acceptRes.body as { updated: string[] }).updated).toEqual(['models/shared-m.ts'])

    // Per-project, per-user dev-sessions registration, listing, and TTL expiry
    const reg = await postJson(
      h,
      session,
      `/t/${tenant}/w/${workspace}/p/${project}/dev-sessions`,
      { origin: 'http://127.0.0.1:5179', folderPath: '/workspace/orders', pid: 4242, ttlMs: 10_000 }
    )
    expect(reg.status).toBe(200)
    const list1 = await h.request(
      'GET',
      `/t/${tenant}/w/${workspace}/p/${project}/dev-sessions`,
      undefined,
      { session }
    )
    expect(list1.status).toBe(200)
    expect(
      (list1.body as { sessions: unknown[]; mine: { origin: string } | null }).sessions
    ).toHaveLength(1)
    expect((list1.body as { mine: { origin: string } | null }).mine?.origin).toBe(
      'http://127.0.0.1:5179'
    )

    // Advance past TTL -> session expires cleanly
    h.advance(15_000)
    const list2 = await h.request(
      'GET',
      `/t/${tenant}/w/${workspace}/p/${project}/dev-sessions`,
      undefined,
      { session }
    )
    expect((list2.body as { sessions: unknown[]; mine: unknown }).sessions).toHaveLength(0)
    expect((list2.body as { mine: unknown }).mine).toBeNull()
  })
})
