/**
 * Regression suite for catalog Step 2 features:
 *
 * 1. Copying a project from read-only Demo into a user's writable workspace succeeds (HTTP 200).
 * 2. Every starter preset (`admin`, `landing`, `blank`) passes `checkProject(..., { strict: true })`
 *    with 0 errors, uses published semver versions (no `workspace:*`), clean scope (no raw org id),
 *    no `three` in `admin`, and no `esbuild` override.
 * 3. Builds run `checkProject(..., { strict: true })` and fail with findings in `build.logs` on broken
 *    projects.
 * 4. `governance.upsert` persists a new `defineTheme(...)` payload with HTTP 200.
 * 5. Demo audit privacy filters inside the query before `LIMIT`/cursor paging so pages are never short
 *    or empty while `next` claims more.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { afterEach, describe, expect, test } from 'vitest'
import { prefixOf } from '../src/project-core.ts'
import { ProjectTreeStore } from '../src/project-tree/index.ts'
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

/** Signs up a user and returns `{ session, userId, homeTenant }`. */
async function signupUser(
  catalogUrl: string,
  consoleOrigin: string,
  email: string,
  displayName: string
): Promise<{ readonly session: string; readonly userId: string; readonly homeTenant: string }> {
  const res = await fetch(`${catalogUrl}/cmd/auth.signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: consoleOrigin },
    body: JSON.stringify({ input: { email, displayName, password: 'StrongPassword123!' } })
  })
  expect(res.status).toBe(200)
  const session = res.headers.get(IdentityHeader.sessionSet) ?? ''
  expect(session.length).toBeGreaterThan(0)
  const body = (await res.json()) as { output: { user: { id: string } } }
  const meRes = await fetch(`${catalogUrl}/cmd/auth.me`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: consoleOrigin,
      'ts-authorization': `Session ${session}`
    },
    body: JSON.stringify({ input: {} })
  })
  const me = (await meRes.json()) as { output: { tenants: { id: string }[] } }
  return { session, userId: body.output.user.id, homeTenant: me.output.tenants[0]!.id }
}

describe('Catalog Step 2: Demo copy, real presets, strict builds, theme upsert, and Demo audit paging', () => {
  test('verifies Demo copy, 0-error presets, published package.json, strict build failure, theme upsert, and query-level Demo audit paging', async () => {
    const consoleOrigin = 'http://127.0.0.1:5926'
    const store = await CatalogStore.open(':memory:')
    const catalog = new CatalogService({
      store,
      identity: {
        origins: { console: consoleOrigin },
        inviteTtlMs: 3_600_000,
        resetTtlMs: 3_600_000,
        dev: true,
        clock: () => Date.now()
      },
      projectDir: undefined,
      allowOrigins: [consoleOrigin],
      log: () => {}
    })
    const server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      idleTimeout: 60,
      fetch: (req) => catalog.server.handle(req, '127.0.0.1')
    })
    cleanups.push(async () => {
      server.stop(true)
      await store.close()
    })
    const catalogUrl = `http://127.0.0.1:${server.port}`

    // 1. Seed Demo org + workspace + starter project
    const owner = await signupUser(catalogUrl, consoleOrigin, 'seed@example.com', 'Seed Owner')
    const demoOrgRes = await fetch(`${catalogUrl}/cmd/org.createTenant`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${owner.session}`
      },
      body: JSON.stringify({ input: { idempotencyKey: 'a25-demo-org', name: 'Demo' } })
    })
    expect(demoOrgRes.status).toBe(200)
    const demoTenant = ((await demoOrgRes.json()) as { output: { tenant: { id: string } } }).output
      .tenant.id

    const demoWsRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/org.createWorkspace`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${owner.session}`
      },
      body: JSON.stringify({ input: { idempotencyKey: 'a25-demo-ws', id: 'acme', title: 'Acme' } })
    })
    expect(demoWsRes.status).toBe(200)

    const demoProjRes = await fetch(`${catalogUrl}/t/${demoTenant}/w/acme/cmd/org.createProject`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${owner.session}`
      },
      body: JSON.stringify({
        input: { idempotencyKey: 'a25-demo-p', id: 'orders-app', title: 'Orders', preset: 'admin' }
      })
    })
    expect(demoProjRes.status).toBe(200)

    // 2. User B signs up, creates own workspace, and copies from read-only Demo -> HTTP 200
    const userA = await signupUser(catalogUrl, consoleOrigin, 'usera@example.com', 'User A')
    const userB = await signupUser(catalogUrl, consoleOrigin, 'userb@example.com', 'User B')

    const userBWsRes = await fetch(`${catalogUrl}/t/${userB.homeTenant}/cmd/org.createWorkspace`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.session}`
      },
      body: JSON.stringify({
        input: { idempotencyKey: 'a25-ub-ws', id: 'my-space', title: 'My Space' }
      })
    })
    expect(userBWsRes.status).toBe(200)

    const copyRes = await fetch(`${catalogUrl}/t/${demoTenant}/w/acme/p/orders-app/copy`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.session}`
      },
      body: JSON.stringify({
        targetTenantId: userB.homeTenant,
        targetWorkspaceId: 'my-space',
        project: 'orders-copy',
        title: 'Orders Copy'
      })
    })
    expect(copyRes.status).toBe(200)
    const copiedTreeStore = new ProjectTreeStore()
    const copiedPrefix = prefixOf({
      tenant: userB.homeTenant,
      workspace: 'my-space',
      project: 'orders-copy'
    })
    const copiedHead = await copiedTreeStore.readHead(store.kv, copiedPrefix)
    const copiedMetaEntry = copiedHead.files['part.project.json']
    expect(copiedMetaEntry).toBeDefined()
    const copiedMetaBytes = await copiedTreeStore.readBlob(
      store.kv,
      copiedPrefix,
      copiedMetaEntry!.hash
    )
    expect(copiedMetaBytes).not.toBeNull()
    const copiedMeta = JSON.parse(new TextDecoder().decode(copiedMetaBytes!)) as {
      title: string
      project: string
      workspace: string
      org: string
    }
    expect(copiedMeta.title).toBe('Orders Copy')
    expect(copiedMeta.project).toBe('orders-copy')
    expect(copiedMeta.workspace).toBe('my-space')
    expect(copiedMeta.org).toBe(userB.homeTenant)

    // 3. Create one project per preset (`admin`, `landing`, `blank`) and verify 0 strict errors + clean package.json
    for (const preset of ['admin', 'landing', 'blank'] as const) {
      const projId = `preset-${preset}`
      const createRes = await fetch(
        `${catalogUrl}/t/${userB.homeTenant}/w/my-space/cmd/org.createProject`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: consoleOrigin,
            'ts-authorization': `Session ${userB.session}`
          },
          body: JSON.stringify({
            input: {
              idempotencyKey: `a25-preset-${preset}`,
              id: projId,
              title: `My ${preset}`,
              preset
            }
          })
        }
      )
      expect(createRes.status).toBe(200)

      const treeRes = await fetch(
        `${catalogUrl}/t/${userB.homeTenant}/w/my-space/p/${projId}/tree`,
        {
          headers: { origin: consoleOrigin, 'ts-authorization': `Session ${userB.session}` }
        }
      )
      expect(treeRes.status).toBe(200)
      const tree = (await treeRes.json()) as {
        files: readonly { path: string; hash: string }[]
      }
      const treeStore = new ProjectTreeStore()
      const prefix = prefixOf({ tenant: userB.homeTenant, workspace: 'my-space', project: projId })
      const workDir = mkdtempSync(join(tmpdir(), `a25-${preset}-`))
      cleanups.push(() => rmSync(workDir, { recursive: true, force: true }))
      let pkgText = ''
      for (const f of tree.files) {
        const dest = join(workDir, f.path)
        mkdirSync(dirname(dest), { recursive: true })
        const bytes = await treeStore.readBlob(store.kv, prefix, f.hash)
        expect(bytes).not.toBeNull()
        writeFileSync(dest, bytes!)
        if (f.path === 'package.json') pkgText = Buffer.from(bytes!).toString('utf8')
      }
      const scanned = await scanProject(workDir)
      const graph = buildGraph(scanned)
      const strictFindings = checkProject(scanned, { strict: true })
      const errors = strictFindings.filter((item) => item.level === 'error')
      expect(graph.problems, `preset ${preset} graph problems`).toEqual([])
      expect(errors, `preset ${preset} strict errors`).toEqual([])

      expect(pkgText.length).toBeGreaterThan(0)
      expect(pkgText).not.toContain('workspace:*')
      expect(pkgText).not.toContain(userB.homeTenant)
      const pkg = JSON.parse(pkgText) as {
        name: string
        dependencies: Record<string, string>
        devDependencies?: Record<string, string>
        overrides?: Record<string, string>
      }
      const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
      const runtimePkg = JSON.parse(
        readFileSync(join(repoRoot, 'packages', 'part-runtime', 'package.json'), 'utf8')
      ) as { version: string }
      const hostPkg = JSON.parse(
        readFileSync(join(repoRoot, 'packages', 'part-host', 'package.json'), 'utf8')
      ) as { version: string }
      expect(pkg.name).toBe(`@my-space/${projId}`)
      expect(pkg.dependencies['@migaia/part-runtime']).toBe(runtimePkg.version)
      expect(pkg.dependencies['@migaia/part-host']).toBe(hostPkg.version)
      for (const ver of [
        ...Object.values(pkg.dependencies),
        ...Object.values(pkg.devDependencies ?? {})
      ]) {
        expect(/^\d+\.\d+\.\d+$/.test(ver), `non-semver dep version: ${ver}`).toBe(true)
      }
      expect(pkg.overrides?.esbuild).toBeUndefined()
      if (preset === 'admin') {
        expect(pkg.dependencies.three).toBeUndefined()
        expect(scanned.pages.length).toBeGreaterThanOrEqual(2)
        expect(scanned.pages.some((p) => p.id === 'home' && p.route === '/')).toBe(true)
        expect(scanned.units.has('derive:visible-orders')).toBe(true)
        expect(scanned.units.has('effect:set-order-search')).toBe(true)
        /** Starter home page node shape read here: ids, \`$t\` text props and children. */
        type IStarterNode = {
          readonly id?: string
          readonly part?: string
          readonly props?: { readonly text?: { readonly $t?: string } }
          readonly when?: unknown
          readonly children?: readonly IStarterNode[]
        }
        /** Starter home page. */
        const homePageJson = JSON.parse(
          readFileSync(join(workDir, 'pages', 'home.json'), 'utf8')
        ) as { root: IStarterNode }
        /** Orders table composed from header, body, row and cell parts. */
        const tableNode = homePageJson.root.children?.find((c) => c.id === 'orders-table')
        /** Heading cells of the table header row. */
        const heads = tableNode?.children?.[0]?.children?.[0]?.children ?? []
        expect(heads.map((head) => head.props?.text?.$t)).toEqual([
          'app.colOrder',
          'app.colCustomer',
          'app.colStatus',
          'app.colAmount'
        ])
        /** English message module of the starter. */
        const messagesText = readFileSync(join(workDir, 'messages', 'common.ts'), 'utf8')
        for (const header of ['Order', 'Customer', 'Status', 'Amount'])
          expect(messagesText).toContain(`: "${header}"`)
        /** Notice shown instead of rows when the search matches no order. */
        const emptyNode = homePageJson.root.children?.find((c) => c.id === 'orders-empty')
        expect(emptyNode?.part).toBe('shadcn:text')
        expect(emptyNode?.props?.text?.$t).toBe('app.noOrders')
        expect(emptyNode?.when).toEqual({
          $eq: [{ derive: 'visible-orders', select: 'total' }, 0]
        })
        expect(messagesText).toContain(': "No orders match the search."')
        // Prove generated package.json installs cleanly in an empty temp dir with local @migaia/* resolution
        const installDir = mkdtempSync(join(tmpdir(), 'a26-install-'))
        cleanups.push(() => rmSync(installDir, { recursive: true, force: true }))
        const localWorkspaceMap: Record<string, string> = {}
        for (const dirName of readdirSync(join(repoRoot, 'packages'))) {
          const pkgJsonPath = join(repoRoot, 'packages', dirName, 'package.json')
          if (!existsSync(pkgJsonPath)) continue
          const meta = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as { name?: string }
          if (meta.name?.startsWith('@migaia/')) {
            localWorkspaceMap[meta.name] = `file:${join(repoRoot, 'packages', dirName)}`
          }
        }
        const localDeps: Record<string, string> = {}
        for (const [depName, depVer] of Object.entries(pkg.dependencies)) {
          localDeps[depName] = localWorkspaceMap[depName] ?? depVer
        }
        const localDevDeps: Record<string, string> = {}
        for (const [depName, depVer] of Object.entries(pkg.devDependencies ?? {})) {
          localDevDeps[depName] = localWorkspaceMap[depName] ?? depVer
        }
        writeFileSync(
          join(installDir, 'package.json'),
          JSON.stringify(
            {
              ...pkg,
              dependencies: localDeps,
              ...(Object.keys(localDevDeps).length > 0 ? { devDependencies: localDevDeps } : {}),
              overrides: { ...pkg.overrides, ...localWorkspaceMap }
            },
            null,
            2
          )
        )
        const installProc = Bun.spawnSync(
          [process.execPath, 'install', '--ignore-scripts', '--no-progress'],
          { cwd: installDir, stdout: 'pipe', stderr: 'pipe' }
        )
        expect(installProc.exitCode, `bun install failed: ${installProc.stderr.toString()}`).toBe(0)
        const installedRuntimePkg = JSON.parse(
          readFileSync(
            join(installDir, 'node_modules', '@migaia', 'part-runtime', 'package.json'),
            'utf8'
          )
        ) as { version: string }
        expect(installedRuntimePkg.version).toBe(runtimePkg.version)
      }
    }

    // 4. Strict build check: broken project MUST fail build with findings in `build.logs`
    const brokenPush = await fetch(
      `${catalogUrl}/t/${userB.homeTenant}/w/my-space/p/preset-blank/tree`,
      {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${userB.session}`
        },
        body: JSON.stringify({
          base: 1,
          changes: [
            {
              path: 'effects/broken-effect.ts',
              content: [
                "import { defineEffect } from '@migaia/part-host'",
                'export async function runBroken() { return null }',
                "export default defineEffect({ run: 'runBroken', reads: ['nonexistent-store'], writes: [], resources: [] })",
                ''
              ].join('\n')
            }
          ],
          deletes: []
        })
      }
    )
    expect(brokenPush.status).toBe(200)

    const buildRes = await fetch(
      `${catalogUrl}/t/${userB.homeTenant}/w/my-space/p/preset-blank/builds`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${userB.session}`
        },
        body: JSON.stringify({})
      }
    )
    const buildBody = (await buildRes.json()) as {
      ok?: boolean
      build?: { status: string; logs: readonly string[] }
    }
    if (buildRes.status === 200) {
      expect(buildBody.build?.status).toBe('failed')
    }
    const buildsListRes = await fetch(
      `${catalogUrl}/t/${userB.homeTenant}/w/my-space/p/preset-blank/builds`,
      {
        headers: { origin: consoleOrigin, 'ts-authorization': `Session ${userB.session}` }
      }
    )
    expect(buildsListRes.status).toBe(200)
    const buildsList = (await buildsListRes.json()) as {
      builds: readonly { status: string; logs: readonly string[] }[]
    }
    expect(buildsList.builds.length).toBeGreaterThan(0)
    const latestBuild = buildsList.builds.at(-1)!
    expect(latestBuild.status).toBe('failed')
    expect(latestBuild.logs.join('\n')).toContain('nonexistent-store')

    // 5. Governance theme upsert succeeds with HTTP 200
    const themeUpsertRes = await fetch(
      `${catalogUrl}/t/${userB.homeTenant}/cmd/governance.upsert`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${userB.session}`
        },
        body: JSON.stringify({
          input: {
            id: 'brand-theme',
            kind: 'theme',
            scope: 'org',
            name: 'Brand Theme',
            version: '0.1.0',
            source: [
              "import { defineTheme } from '@migaia/part-host'",
              'export default defineTheme({',
              "  default: 'dark',",
              '  system: true,',
              '  tokens: {',
              "    dark: { '--bg': '#0b0e14', '--text': '#f4f6fb' },",
              "    light: { '--bg': '#ffffff', '--text': '#111827' }",
              '  }',
              '})',
              ''
            ].join('\n')
          }
        })
      }
    )
    expect(themeUpsertRes.status).toBe(200)

    // 6. Demo audit privacy filters inside query BEFORE LIMIT/cursor paging
    await store.transaction(async (tx) => {
      for (let i = 0; i < 15; i += 1) {
        await catalog.audit.append(
          tx,
          { tenant: demoTenant, workspace: 'acme', project: 'orders-app' },
          {
            at: `2026-11-30T00:00:${String(i).padStart(2, '0')}.000Z`,
            principal: userA.userId,
            actor: 'User A',
            authorKind: 'human',
            credential: 'session',
            command: 'demo.noise',
            action: 'command',
            outcome: 'ok',
            targets: []
          }
        )
      }
      await catalog.audit.append(
        tx,
        { tenant: demoTenant, workspace: 'acme', project: 'orders-app' },
        {
          at: '2026-11-30T00:01:00.000Z',
          principal: userB.userId,
          actor: 'User B',
          authorKind: 'human',
          credential: 'session',
          command: 'demo.self',
          action: 'command',
          outcome: 'ok',
          targets: []
        }
      )
    })

    const auditPageRes = await fetch(`${catalogUrl}/t/${demoTenant}/cmd/audit.list`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${userB.session}`
      },
      body: JSON.stringify({ input: { limit: 2 } })
    })
    expect(auditPageRes.status).toBe(200)
    const auditPage = (await auditPageRes.json()) as {
      items: readonly { principal: string; command: string }[]
    }
    expect(auditPage.items.length).toBe(2)
    expect(auditPage.items.every((r) => r.principal !== userA.userId)).toBe(true)

    // 7. build.enqueue command alias + real static prod build + /envs/staging serving
    const enqueueRes = await fetch(
      `${catalogUrl}/t/${userB.homeTenant}/w/my-space/cmd/build.enqueue`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${userB.session}`
        },
        body: JSON.stringify({ input: { project: 'preset-admin', env: 'staging' } })
      }
    )
    const enqueueRaw = await enqueueRes.text()
    expect(enqueueRes.status, `build.enqueue failed: ${enqueueRaw}`).toBe(200)
    const enqueueJson = JSON.parse(enqueueRaw) as {
      output: { build: { status: string }; stagedUrl?: string }
    }
    expect(enqueueJson.output.build.status).toBe('succeeded')
    expect(enqueueJson.output.stagedUrl).toBe(
      `/t/${userB.homeTenant}/w/my-space/p/preset-admin/envs/staging`
    )

    const redirectRes = await fetch(`${catalogUrl}${enqueueJson.output.stagedUrl}`, {
      headers: { origin: consoleOrigin, 'ts-authorization': `Session ${userB.session}` },
      redirect: 'manual'
    })
    expect(redirectRes.status).toBe(302)
    expect(redirectRes.headers.get('location')).toBe(`${enqueueJson.output.stagedUrl}/`)

    const stagedHtmlRes = await fetch(`${catalogUrl}${enqueueJson.output.stagedUrl}/`, {
      headers: { origin: consoleOrigin, 'ts-authorization': `Session ${userB.session}` }
    })
    expect(stagedHtmlRes.status).toBe(200)
    expect(stagedHtmlRes.headers.get('content-type')).toContain('text/html')
    const stagedHtml = await stagedHtmlRes.text()
    expect(stagedHtml).not.toContain('<base href=')
    const scriptMatch = /src="\.\/(assets\/[^"]+\.js)"/.exec(stagedHtml)
    expect(scriptMatch?.[1]).toBeDefined()
    const assetRes = await fetch(
      `${catalogUrl}${enqueueJson.output.stagedUrl}/${scriptMatch![1]}`,
      {
        headers: { origin: consoleOrigin, 'ts-authorization': `Session ${userB.session}` }
      }
    )
    expect(assetRes.status).toBe(200)
    expect(assetRes.headers.get('content-type')).toContain('javascript')
    const assetJs = await assetRes.text()
    expect(assetJs).not.toContain('definePart(')
    expect(assetJs).not.toContain('defineStore(')
  }, 60_000)
})
