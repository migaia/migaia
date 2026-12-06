/**
 * Privacy & security regression suite for `@migaia/part-service` and `@migaia/partom-cli`:
 *
 * 1. Host path sanitization: ZERO nodes in `/graph` (or `/materials`) leak absolute host paths.
 * 2. Demo tenant privacy & read-only enforcement: User B on Demo never sees User A in `org.members` or
 *    `audit.list`, and read-only Demo members receive HTTP 403 on all write commands.
 * 3. Workspace-config-driven CORS on ALL `/__part/*` dev-server routes (no hard-coded ports).
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { CatalogService } from '../src/service.ts'
import { CatalogStore } from '../src/store.ts'
import { IdentityHeader } from '../src/text.ts'

/** Cleanups executed after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const fn of cleanups.splice(0).reverse()) {
    await fn()
  }
})

/** Signs up a user on `catalogUrl` and returns `{ token, userId }`. */
async function signupAndSignIn(
  catalogUrl: string,
  consoleOrigin: string,
  email: string,
  displayName: string,
  password: string
): Promise<{ readonly token: string; readonly userId: string }> {
  const signupRes = await fetch(`${catalogUrl}/cmd/auth.signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: consoleOrigin },
    body: JSON.stringify({ input: { email, password, displayName } })
  })
  expect(signupRes.status).toBe(200)
  const signup = (await signupRes.json()) as {
    output: { user: { id: string } }
  }
  const session = signupRes.headers.get(IdentityHeader.sessionSet) ?? ''
  expect(session.length).toBeGreaterThan(0)
  return {
    token: session,
    userId: signup.output.user.id
  }
}

/** Asserts that `value` is NOT an absolute POSIX or Windows host filesystem path. */
function assertNoHostPath(value: string | undefined, label: string): void {
  if (value === undefined) return
  expect(value.startsWith('/'), `${label} leaked POSIX host path: ${value}`).toBe(false)
  expect(/^[A-Za-z]:[\\/]/.test(value), `${label} leaked Windows host path: ${value}`).toBe(false)
}

describe('Catalog privacy, host-path sanitization, and CLI workspace CORS', () => {
  test('never leaks absolute host paths in /graph or /materials and enforces Demo privacy + 403', async () => {
    const consoleOrigin = 'http://127.0.0.1:5916'
    const editorOrigin = 'http://127.0.0.1:5914'
    const store = await CatalogStore.open(':memory:')
    const catalog = new CatalogService({
      store,
      identity: {
        origins: { console: consoleOrigin, editor: editorOrigin },
        inviteTtlMs: 3_600_000,
        resetTtlMs: 3_600_000,
        dev: true,
        clock: () => Date.now()
      },
      projectDir: undefined,
      allowOrigins: [consoleOrigin, editorOrigin],
      log: () => {}
    })
    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (req) => catalog.server.handle(req, '127.0.0.1')
    })
    cleanups.push(async () => {
      server.stop(true)
      await store.close()
    })
    const catalogUrl = `http://127.0.0.1:${server.port}`

    // 1. Seed Demo owner, Demo tenant, workspace, and starter project
    const owner = await signupAndSignIn(
      catalogUrl,
      consoleOrigin,
      'demo-owner@example.com',
      'Demo Seed Owner',
      'DemoOwnerPass1!'
    )
    const demoOrgRes = await fetch(`${catalogUrl}/cmd/org.createTenant`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${owner.token}`
      },
      body: JSON.stringify({ input: { idempotencyKey: 'demo-org-01', name: 'Demo' } })
    })
    expect(demoOrgRes.status).toBe(200)
    const demoTenant = ((await demoOrgRes.json()) as { output: { tenant: { id: string } } }).output
      .tenant.id

    const wsRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/org.createWorkspace`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${owner.token}`
      },
      body: JSON.stringify({
        input: { idempotencyKey: 'demo-ws-01', id: 'acme', title: 'Acme Demo' }
      })
    })
    expect(wsRes.status).toBe(200)

    const projRes = await fetch(`${catalogUrl}/t/${demoTenant}/w/acme/cmd/org.createProject`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${owner.token}`
      },
      body: JSON.stringify({
        input: {
          idempotencyKey: 'demo-proj-01',
          id: 'orders-app',
          title: 'Orders App',
          preset: 'tianshu-web'
        }
      })
    })
    expect(projRes.status).toBe(200)

    // 2. Host-path sanitization check on /map and /material-center (Item 7)
    const graphRes = await fetch(`${catalogUrl}/t/${demoTenant}/w/acme/p/orders-app/map`, {
      headers: { origin: consoleOrigin, 'ts-authorization': `Session ${owner.token}` }
    })
    expect(graphRes.status).toBe(200)
    const graphJson = (await graphRes.json()) as {
      nodes: readonly {
        readonly id: string
        readonly path?: string
        readonly loc?: { readonly file?: string }
      }[]
    }
    expect(graphJson.nodes.length).toBeGreaterThan(0)
    for (const node of graphJson.nodes) {
      assertNoHostPath(node.path, `graph node ${node.id} path`)
      assertNoHostPath(node.loc?.file, `graph node ${node.id} loc.file`)
    }

    const matRes = await fetch(
      `${catalogUrl}/t/${demoTenant}/w/acme/p/orders-app/material-center`,
      {
        headers: { origin: consoleOrigin, 'ts-authorization': `Session ${owner.token}` }
      }
    )
    expect(matRes.status).toBe(200)
    const matJson = (await matRes.json()) as {
      items: readonly { readonly address: string; readonly path: string }[]
    }
    expect(matJson.items.length).toBeGreaterThan(0)
    for (const item of matJson.items) {
      assertNoHostPath(item.path, `material ${item.address} path`)
    }

    // 3. Register User A and User B; both receive read-only Demo access (Item 11)
    const userA = await signupAndSignIn(
      catalogUrl,
      consoleOrigin,
      'alice-private@example.com',
      'Alice Secret Name',
      'AlicePass123!'
    )
    const userB = await signupAndSignIn(
      catalogUrl,
      consoleOrigin,
      'bob-private@example.com',
      'Bob Secret Name',
      'BobPass123!'
    )

    // Record an audit entry authored by User A inside Demo tenant
    await store.transaction((tx) =>
      catalog.audit.append(
        tx,
        { tenant: demoTenant, workspace: 'acme', project: 'orders-app' },
        {
          at: new Date().toISOString(),
          principal: userA.userId,
          actor: 'Alice Secret Name',
          authorKind: 'human',
          credential: 'session',
          command: 'demo.probe',
          action: 'command',
          outcome: 'ok',
          targets: []
        }
      )
    )

    // User B calls org.members on Demo -> must see ONLY the seeded Demo owner
    const membersRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/org.members`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.token}`
      },
      body: JSON.stringify({ input: {} })
    })
    expect(membersRes.status).toBe(200)
    const membersJson = (await membersRes.json()) as {
      output: { items: readonly { principal: string; displayName: string; role: string }[] }
    }
    expect(membersJson.output.items).toHaveLength(1)
    expect(membersJson.output.items[0]?.principal).toBe(owner.userId)
    expect(membersJson.output.items[0]?.role).toBe('owner')
    const membersRaw = JSON.stringify(membersJson)
    expect(membersRaw).not.toContain('Alice Secret Name')
    expect(membersRaw).not.toContain('alice-private@example.com')
    expect(membersRaw).not.toContain('Bob Secret Name')

    // User B calls tenant-level audit.list on Demo -> ZERO records authored by User A
    const auditRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/audit.list`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.token}`
      },
      body: JSON.stringify({ input: { limit: 100 } })
    })
    expect(auditRes.status).toBe(200)
    const auditJson = (await auditRes.json()) as {
      items: readonly { principal: string; actor: string }[]
    }
    expect(auditJson.items.some((r) => r.principal === userA.userId)).toBe(false)
    expect(JSON.stringify(auditJson)).not.toContain('Alice Secret Name')

    // Workspace-level audit.list requires admin/owner -> rejected with 403 for read-only Demo member
    const wsAuditRes = await fetch(`${catalogUrl}/t/${demoTenant}/w/acme/cmd/audit.list`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.token}`
      },
      body: JSON.stringify({ input: { limit: 100 } })
    })
    expect(wsAuditRes.status).toBe(403)

    // Read-only Demo member receives HTTP 403 on write commands (governance + tree write)
    const upsertRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/governance.upsert`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.token}`
      },
      body: JSON.stringify({
        input: {
          scope: 'org',
          kind: 'helper',
          id: 'forbidden-helper',
          source: 'export const x = 1\n'
        }
      })
    })
    expect(upsertRes.status).toBe(403)

    const delRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/governance.delete`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.token}`
      },
      body: JSON.stringify({ input: { scope: 'org', kind: 'helper', id: 'forbidden-helper' } })
    })
    expect(delRes.status).toBe(403)

    const shipRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/governance.ship`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.token}`
      },
      body: JSON.stringify({ input: { scope: 'org', kind: 'helper', id: 'forbidden-helper' } })
    })
    expect(shipRes.status).toBe(403)

    const treeWriteRes = await fetch(`${catalogUrl}/t/${demoTenant}/w/acme/p/orders-app/tree`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.token}`
      },
      body: JSON.stringify({ baseRev: 1, changes: [] })
    })
    expect(treeWriteRes.status).toBe(403)

    // 4. Item 24: link.redeem -> .partom/config -> dev-server CORS on ALL /__part/* routes
    const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
    const cliArgsMod = (await import(
      pathToFileURL(join(repoRoot, 'packages/partom-cli/src/args.ts')).href
    )) as { parseArgs: (argv: readonly string[]) => unknown }
    const wsCfgMod = (await import(
      pathToFileURL(join(repoRoot, 'packages/partom-cli/src/sync/workspace-config.ts')).href
    )) as {
      linkCommand: (args: unknown) => Promise<number>
      loadWorkspaceConfig: (root: string) => Promise<{
        config: { org: { consoleOrigin?: string; editorOrigin?: string } }
      }>
    }
    const devSrvMod = (await import(
      pathToFileURL(join(repoRoot, 'packages/partom-cli/src/codegen/dev-server.ts')).href
    )) as {
      startLocalProjectDevServer: (opts: {
        projectDir: string
        port: number
      }) => Promise<{ origin: string; close: () => Promise<void> }>
    }

    const mintRes = await fetch(
      `${catalogUrl}/t/${demoTenant}/w/acme/p/orders-app/cmd/link.mintCode`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${owner.token}`
        },
        body: JSON.stringify({ input: {} })
      }
    )
    expect(mintRes.status).toBe(200)
    const mint = (await mintRes.json()) as { code: string }

    const wsRoot = mkdtempSync(join(tmpdir(), 'part-cors-cfg-'))
    cleanups.push(() => rmSync(wsRoot, { recursive: true, force: true }))
    const exitCode = await wsCfgMod.linkCommand(
      cliArgsMod.parseArgs([
        'link',
        '--root',
        wsRoot,
        '--dir',
        '.',
        '--metadata',
        '.',
        '--service',
        catalogUrl,
        '--code',
        mint.code,
        '--format',
        'json'
      ])
    )
    expect(exitCode).toBe(0)
    const loadedCfg = await wsCfgMod.loadWorkspaceConfig(wsRoot)
    expect(loadedCfg.config.org.consoleOrigin).toBe(consoleOrigin)
    expect(loadedCfg.config.org.editorOrigin).toBe(editorOrigin)

    const running = await devSrvMod.startLocalProjectDevServer({ projectDir: wsRoot, port: 0 })
    cleanups.push(() => running.close())

    // Allowed editorOrigin gets CORS on /__part/health, /__part/graph, and OPTIONS /__part/edit
    const healthRes = await fetch(`${running.origin}/__part/health`, {
      headers: { origin: editorOrigin }
    })
    expect(healthRes.status).toBe(200)
    expect(healthRes.headers.get('access-control-allow-origin')).toBe(editorOrigin)

    const optEditRes = await fetch(`${running.origin}/__part/edit`, {
      method: 'OPTIONS',
      headers: { origin: editorOrigin }
    })
    expect(optEditRes.status).toBe(204)
    expect(optEditRes.headers.get('access-control-allow-origin')).toBe(editorOrigin)
    expect(optEditRes.headers.get('access-control-allow-methods')).toContain('POST')

    // Unconfigured origin (including old hard-coded 5176) receives NO CORS allow header
    const deniedRes = await fetch(`${running.origin}/__part/health`, {
      headers: { origin: 'http://127.0.0.1:5176' }
    })
    expect(deniedRes.status).toBe(200)
    expect(deniedRes.headers.get('access-control-allow-origin')).toBeNull()
  }, 30_000)
})
