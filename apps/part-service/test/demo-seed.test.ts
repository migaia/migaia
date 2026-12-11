/**
 * Integration test for `partom demo seed` (`seedDemoCatalog`):
 *
 * - Pushes all 5 playground projects (`acme/product-admin`, `acme/orders-app`, `acme/ui-lib`,
 *   `platform/studio`, `platform/presets`) via the real `partom push` (`syncPush`) HTTP path;
 * - Builds each project and points `dev` at a succeeded build;
 * - Verifies idempotency on a second run;
 * - Verifies a newly signed-up dev user automatically sees `Demo` with read-only access (200 on
 *   project map / builds / copy to personal tenant; 403 on write to `Demo`).
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { seedDemoCatalog } from '@migaia/partom-cli'
import type { IProjectMapResponse } from '../src/project-map.ts'
import { CONSOLE, Harness, key } from './identity/harness.ts'

/** Workspace root containing `examples/` and `apps/`. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Address the Demo is seeded for; not the default one written in the example source. */
const SERVICE = 'http://127.0.0.1:4555'

/** Open catalog harnesses closed after each test. */
const open: Harness[] = []

/** Build an in-process `fetch` adapter routing HTTP requests straight to `h.service.server.handle`. */
function createLocalFetch(h: Harness): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const req = new Request(url, init)
    return h.service.server.handle(req, '127.0.0.1')
  }) as typeof fetch
}

/** Temporary repository roots removed after each test. */
const roots: string[] = []

/** Directories the seed reads from the repository root. */
const DEMO_SOURCE_DIRS = [
  'examples/ui-lib',
  'examples/product-admin',
  'examples/orders-app',
  'examples/presets',
  'apps/part-editor/metadata'
] as const

/** Generated output and installed packages never belong in a Demo source copy. */
const SKIPPED_COPY_DIRS: ReadonlySet<string> = new Set([
  'node_modules',
  '.generated',
  '.part',
  'dist'
])

/**
 * Copy the Demo sources into a fresh directory so a test can change one without touching the
 * repository.
 */
function copyDemoSources(): string {
  const root = mkdtempSync(join(tmpdir(), 'demo-seed-root-'))
  roots.push(root)
  for (const dir of DEMO_SOURCE_DIRS)
    cpSync(join(REPO_ROOT, dir), join(root, dir), {
      recursive: true,
      filter: (src) => !SKIPPED_COPY_DIRS.has(basename(src))
    })
  return root
}

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('Demo tenant seeding via partom push + dev read-only access', () => {
  it('seeds all 5 projects via syncPush, builds & publishes dev, is idempotent, and grants new dev users read-only Demo access', async () => {
    /** Dev-mode catalog harness backed by in-process `CatalogService`. */
    const h = await Harness.open({ catalogFacts: true, dev: true })
    open.push(h)

    /** In-process `fetch` adapter for this harness. */
    const localFetch = createLocalFetch(h)

    // 0. Pre-existing user created BEFORE Demo is seeded.
    const earlyUser = await h.signup('early@example.com', 'Early User')

    // 1. First seed run pushes all 5 playground projects via real `syncPush` (`PUT .../tree`) + builds + publishes `dev`.
    const first = await seedDemoCatalog({
      serviceUrl: SERVICE,
      origin: CONSOLE,
      repoRoot: REPO_ROOT,
      fetchImpl: localFetch
    })
    expect(first.ok).toBe(true)
    expect(first.workspaces).toEqual(['acme', 'platform'])
    expect(first.projects).toHaveLength(5)
    expect(first.projects.map((p) => `${p.workspace}/${p.project}`)).toEqual([
      'acme/ui-lib',
      'acme/product-admin',
      'acme/orders-app',
      'platform/studio',
      'platform/presets'
    ])
    const ordersTreeRes = await h.request(
      'GET',
      `/t/${first.demoTenantId}/w/acme/p/orders-app/tree`,
      undefined,
      { session: earlyUser.session }
    )
    expect(ordersTreeRes.status).toBe(200)
    const ordersPaths = (
      (ordersTreeRes.body as { readonly files: readonly { readonly path: string }[] }).files ?? []
    ).map((f) => f.path)
    for (const forbidden of [
      'parts/crash-box/index.tsx',
      'parts/dom-button/index.tsx',
      'parts/ctx-currency-badge/index.tsx',
      'parts/ctx-locale-badge/index.tsx',
      'parts/free-canvas/index.tsx',
      'stores/shell-demo.ts',
      'stores/browser-demo.ts',
      'stores/chain-demo.ts',
      'stores/part-counter.ts',
      'stores/upload-ui.ts',
      'stores/section-counter.ts',
      'stores/page-counter.ts',
      'stores/ctx-demo.ts',
      'stores/counter-reducer.ts',
      'stores/queue-list.ts'
    ]) {
      expect(ordersPaths).not.toContain(forbidden)
    }
    expect(first.presets).toEqual(['ecommerce-admin', 'minimal-app'])
    for (const p of first.projects) {
      expect(p.rev).toBeGreaterThanOrEqual(1)
      expect(p.buildId.length).toBeGreaterThan(0)
    }

    // 1b. Pre-existing user IMMEDIATELY sees Demo read-only, > 400 map nodes (no version:rev-*), and styled dev app!
    const earlyMe = await h.call('auth.me', {}, { session: earlyUser.session })
    expect(earlyMe.status).toBe(200)
    const earlyTenants = (
      earlyMe.body as {
        readonly output: {
          readonly tenants: readonly {
            readonly id: string
            readonly name: string
            readonly role: string
          }[]
        }
      }
    ).output.tenants
    expect(
      earlyTenants.some(
        (t) => t.id === first.demoTenantId && t.name === 'Demo' && t.role === 'member'
      )
    ).toBe(true)

    const earlyMapRes = await h.request(
      'GET',
      `/t/${first.demoTenantId}/w/acme/p/product-admin/map`,
      undefined,
      { session: earlyUser.session }
    )
    expect(earlyMapRes.status).toBe(200)
    const earlyMap = earlyMapRes.body as IProjectMapResponse
    expect(earlyMap.nodes.length).toBeGreaterThan(400)
    expect(earlyMap.nodes.some((n) => n.kind === 'version' || n.id.startsWith('version:'))).toBe(
      false
    )

    // Opening the `dev` environment URL in a browser (`Accept: text/html`) serves the styled built app!
    const devAppRes = await h.request(
      'GET',
      `/t/${first.demoTenantId}/w/acme/p/product-admin/env/dev/artifact`,
      undefined,
      { session: earlyUser.session, headers: { accept: 'text/html' } }
    )
    expect(devAppRes.status).toBe(200)
    expect(devAppRes.headers.get('content-type')).toContain('text/html')
    expect(devAppRes.text).toContain('<!DOCTYPE html>')
    expect(devAppRes.text).toContain('oklch(0.165 0.018 262)')
    expect(devAppRes.text).toContain('data-page-tab=')
    // The seeded product admin names the seeding service as its backend, not the address in the repo.
    /** Base path of the seeded product admin. */
    const adminBase = `/t/${first.demoTenantId}/w/acme/p/product-admin`
    const adminTree = await h.request('GET', `${adminBase}/tree`, undefined, {
      session: earlyUser.session
    })
    /** Seeded files by path. */
    const adminFiles = new Map(
      (
        adminTree.body as {
          readonly files: readonly { readonly path: string; readonly hash: string }[]
        }
      ).files.map((file) => [file.path, file.hash])
    )
    for (const path of ['helpers/admin-api.ts', 'pages/products.json']) {
      const blob = await h.request(
        'GET',
        `${adminBase}/tree/blobs/${adminFiles.get(path) ?? 'missing'}`,
        undefined,
        { session: earlyUser.session }
      )
      expect(blob.text, path).toContain(`${SERVICE}/demo/admin`)
      expect(blob.text, path).not.toContain('127.0.0.1:4100')
    }

    // 2. Second seed run is fully idempotent: same tenant, same revs, same buildIds.
    const second = await seedDemoCatalog({
      serviceUrl: SERVICE,
      origin: CONSOLE,
      repoRoot: REPO_ROOT,
      fetchImpl: localFetch
    })
    expect(second.demoTenantId).toBe(first.demoTenantId)
    expect(second.projects).toEqual(first.projects)

    // 3. New user signing up on this dev server automatically sees `Demo` with read-only access.
    const newcomer = await h.signup('newcomer@example.com', 'Newcomer')
    const me = await h.call('auth.me', {}, { session: newcomer.session })
    expect(me.status).toBe(200)
    const tenants = (
      me.body as {
        readonly output: {
          readonly tenants: readonly {
            readonly id: string
            readonly name: string
            readonly role: string
            readonly personal: boolean
          }[]
        }
      }
    ).output.tenants
    const demoEntry = tenants.find((t) => t.id === first.demoTenantId)
    expect(demoEntry).toBeDefined()
    expect(demoEntry?.name).toBe('Demo')
    expect(demoEntry?.personal).toBe(false)
    expect(demoEntry?.role).toBe('member')

    // 3b. `org.members` always includes the owner (both on personal tenant and on Demo).
    const personalMembers = await h.call(
      'org.members',
      {},
      { session: newcomer.session, tenant: newcomer.id }
    )
    expect(personalMembers.status).toBe(200)
    const personalList = (
      personalMembers.body as {
        readonly output: {
          readonly items: readonly { readonly principal: string; readonly role: string }[]
        }
      }
    ).output.items
    expect(personalList.some((m) => m.principal === newcomer.id && m.role === 'owner')).toBe(true)

    const demoMembers = await h.call(
      'org.members',
      {},
      { session: newcomer.session, tenant: first.demoTenantId }
    )
    expect(demoMembers.status).toBe(200)
    const demoList = (
      demoMembers.body as {
        readonly output: {
          readonly items: readonly { readonly principal: string; readonly role: string }[]
        }
      }
    ).output.items
    expect(demoList.some((m) => m.role === 'owner')).toBe(true)
    expect(demoList.some((m) => m.principal === earlyUser.id)).toBe(false)
    expect(demoList.every((m) => m.role === 'owner')).toBe(true)

    // Newcomer can read Demo project map (> 400 nodes!) and builds.
    const mapRes = await h.request(
      'GET',
      `/t/${first.demoTenantId}/w/acme/p/product-admin/map`,
      undefined,
      { session: newcomer.session }
    )
    expect(mapRes.status).toBe(200)
    const map = mapRes.body as IProjectMapResponse
    expect(map.overlay.rev).toBeGreaterThanOrEqual(1)
    expect(map.overlay.envs.dev?.buildId).toBeTruthy()
    expect(map.nodes.length).toBeGreaterThan(400)

    // Newcomer CANNOT mutate Demo -> 403 AUTH_FORBIDDEN.
    const forbiddenWs = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'hack', title: 'Hack' },
      { session: newcomer.session, tenant: first.demoTenantId }
    )
    expect(forbiddenWs.status).toBe(403)

    const forbiddenBuild = await h.request(
      'POST',
      `/t/${first.demoTenantId}/w/acme/p/orders-app/builds`,
      {},
      { session: newcomer.session, origin: CONSOLE }
    )
    expect(forbiddenBuild.status).toBe(403)

    // Newcomer CAN copy a Demo project into their own personal tenant workspace!
    const myWs = await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'mine', title: 'My Workspace' },
      { session: newcomer.session, tenant: newcomer.id }
    )
    expect(myWs.status).toBe(200)

    const copyRes = await h.request(
      'POST',
      `/t/${first.demoTenantId}/w/acme/p/orders-app/copy`,
      {
        tenant: newcomer.id,
        workspace: 'mine',
        project: 'my-orders',
        title: 'My Orders Copy'
      },
      { session: newcomer.session, origin: CONSOLE }
    )
    expect(copyRes.status).toBe(200)
  }, 60_000)

  it('publishes a changed example again when an existing Demo is seeded on restart', async () => {
    /** Dev-mode catalog harness backed by in-process `CatalogService`. */
    const h = await Harness.open({ catalogFacts: true, dev: true })
    open.push(h)
    /** In-process `fetch` adapter for this harness. */
    const localFetch = createLocalFetch(h)
    /** Repository copy whose orders example this test edits between the two seeds. */
    const repoRoot = copyDemoSources()
    const seed = { serviceUrl: SERVICE, origin: CONSOLE, repoRoot, fetchImpl: localFetch }

    const first = await seedDemoCatalog(seed)
    const store = join(repoRoot, 'examples/orders-app/stores/orders.ts')
    writeFileSync(store, `${readFileSync(store, 'utf8')}\n// Edited after the first seed.\n`)
    const second = await seedDemoCatalog(seed)

    const before = first.projects.find((p) => p.project === 'orders-app')
    const after = second.projects.find((p) => p.project === 'orders-app')
    expect(after?.rev).toBeGreaterThan(before?.rev ?? 0)
    expect(after?.buildId).not.toBe(before?.buildId)
    const untouched = (list: typeof first.projects) =>
      list.filter((p) => p.project !== 'orders-app').map((p) => [p.project, p.rev, p.buildId])
    expect(untouched(second.projects)).toEqual(untouched(first.projects))
  }, 120_000)
})
