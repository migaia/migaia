/**
 * Real end-to-end local folder linkage test (ZERO mocked fetch, ZERO fake dev servers): real
 * `CatalogService` + real `partom link --code` + real `partom pull` + real programmatic Vite dev
 * server (`startLocalProjectDevServer` with `partCodegen`) + real `dev-sessions` liveness
 * (`reachable: true`) + real `EditorServer` (`/launch?mode=local`) + disk write -> editor state &
 * catalog sync -> cloud+local conflict stop -> custom local part -> relative local plugin.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { createAppClient } from '../src/identity/app-clients.ts'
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

/** Reserves an ephemeral loopback TCP port and returns its port number. */
async function reserveFreePort(): Promise<number> {
  return await new Promise<number>((resolvePort, rejectPort) => {
    const srv = createNetServer()
    srv.once('error', rejectPort)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0
      srv.close(() => resolvePort(port))
    })
  })
}

/** Polls `page.frames()` for a frame under `origin` whose body text contains `expected`. */
async function waitForPreviewFrameText(
  framesProvider: {
    readonly frames: () => readonly {
      url: () => string
      evaluate: <R>(fn: () => R) => Promise<R>
    }[]
  },
  origin: string,
  expected: string,
  timeoutMs = 15_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    for (const frame of framesProvider.frames()) {
      if (frame.url().startsWith(origin)) {
        try {
          const txt = await frame.evaluate(
            () =>
              (globalThis as { document?: { body?: { textContent?: string | null } } }).document
                ?.body?.textContent ?? ''
          )
          if (txt.includes(expected)) return
        } catch {
          /* Frame may be mid-navigation/HMR. */
        }
      }
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(
    `Editor Local preview iframe did not contain "${expected}" within ${timeoutMs}ms (frames=${JSON.stringify(framesProvider.frames().map((f) => f.url()))})`
  )
}

/** Page node shape the starter writes: id, part, props and nested children. */
type IStarterNode = {
  id: string
  part: string
  props?: Record<string, unknown>
  children?: IStarterNode[]
}

/**
 * Sets the title text of the page's first starter card. The starter composes a card as card >
 * header > title, so the visible title lives on the title node's `text` prop. Fails the test when
 * the page lacks that node, so a changed starter fails loudly instead of skipping.
 */
function setFirstCardTitle(root: IStarterNode, text: string): void {
  /** Card title node under the first card's header. */
  const title = root.children?.[0]?.children?.[0]?.children?.[0]
  expect(title).toBeDefined()
  if (title === undefined) return
  title.props = { ...title.props, text }
}

/** Extracts `name=value` cookie pair from `Set-Cookie`. */
function cookieOf(res: Response): string {
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
}

/** Loads a workspace module dynamically without crossing package `rootDir` boundaries. */
async function loadWorkspaceModule<T>(relFromRepoRoot: string): Promise<T> {
  const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
  return (await import(pathToFileURL(join(repoRoot, relFromRepoRoot)).href)) as T
}

describe('Real local folder linkage E2E (Catalog + Vite Dev + Editor + CLI)', () => {
  test('full chain: link -> pull -> Vite dev -> dev-sessions reachable -> editor local launch -> disk edit -> conflict -> custom part -> relative plugin', async () => {
    const { EditorServer } = await loadWorkspaceModule<{
      readonly EditorServer: new (opts: {
        readonly service: string
        readonly editorOrigin: string
        readonly appClient: string
      }) => {
        start: (port: number) => Promise<string>
        stop: () => Promise<void>
      }
    }>('apps/part-editor/src/server.ts')
    const { parseArgs } = await loadWorkspaceModule<{
      readonly parseArgs: (argv: readonly string[]) => unknown
    }>('packages/partom-cli/src/args.ts')
    const { startLocalProjectDevServer } = await loadWorkspaceModule<{
      readonly startLocalProjectDevServer: (opts: {
        readonly projectDir: string
        readonly port?: number
        readonly org?: string
        readonly projectId?: string
      }) => Promise<{ readonly origin: string; readonly close: () => Promise<void> }>
    }>('packages/partom-cli/src/codegen/dev-server.ts')
    const { transportFromArgs } = await loadWorkspaceModule<{
      readonly transportFromArgs: (args: unknown) => unknown
    }>('packages/partom-cli/src/sync/command.ts')
    const { LocalLinkSyncController } = await loadWorkspaceModule<{
      readonly LocalLinkSyncController: new (opts: Record<string, unknown>) => {
        startHeartbeat: () => Promise<void>
        pushOnce: () => Promise<
          | { readonly ok: true; readonly changed: boolean; readonly rev?: number }
          | { readonly ok: false; readonly stopped: true; readonly reason: string }
        >
        stop: () => Promise<void>
      }
    }>('packages/partom-cli/src/sync/dev-link.ts')
    const { syncPull } = await loadWorkspaceModule<{
      readonly syncPull: (opts: {
        readonly cwd: string
        readonly transport: unknown
      }) => Promise<{ readonly conflicts: readonly string[]; readonly rev: number }>
    }>('packages/partom-cli/src/sync/index.ts')
    const { linkCommand } = await loadWorkspaceModule<{
      readonly linkCommand: (args: unknown) => Promise<number>
    }>('packages/partom-cli/src/sync/workspace-config.ts')

    const workDir = mkdtempSync(join(tmpdir(), 'part-local-e2e-'))
    const localFolder = join(workDir, 'local-project')
    mkdirSync(localFolder, { recursive: true })
    cleanups.push(() => rmSync(workDir, { recursive: true, force: true }))

    // 1. Start real CatalogService on an ephemeral loopback port
    const store = await CatalogStore.open(join(workDir, 'catalog.sqlite'))
    cleanups.push(() => store.close())

    const consoleOrigin = 'http://127.0.0.1:5196'
    const editorOrigin = 'http://127.0.0.1:5194'
    const catalog = new CatalogService({
      store,
      identity: {
        origins: { console: consoleOrigin, editor: editorOrigin },
        inviteTtlMs: 7 * 86400000,
        resetTtlMs: 30 * 60000,
        dev: true,
        clock: () => Date.now()
      },
      allowOrigins: [consoleOrigin, editorOrigin],
      publicBase: 'http://127.0.0.1',
      projectDir: undefined,
      log: () => undefined
    })

    const catalogServer = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      idleTimeout: 60,
      fetch: (req, srv) => catalog.server.handle(req, srv.requestIP(req)?.address ?? '127.0.0.1')
    })
    cleanups.push(() => catalogServer.stop(true))
    const catalogUrl = `http://127.0.0.1:${catalogServer.port}`

    // Sign up owner, create workspace, project, personal access token, and editor app client
    const signupRes = await fetch(`${catalogUrl}/cmd/auth.signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: consoleOrigin },
      body: JSON.stringify({
        input: {
          email: 'local-e2e@acme.test',
          displayName: 'Local E2E',
          password: 'strong-password-1234'
        }
      })
    })
    expect(signupRes.status).toBe(200)
    const session = signupRes.headers.get(IdentityHeader.sessionSet)!
    const meRes = await fetch(`${catalogUrl}/cmd/auth.me`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({ input: {} })
    })
    const meJson = (await meRes.json()) as { output: { tenants: { id: string }[] } }
    const tenant = meJson.output.tenants[0]!.id
    const workspace = 'ws-local'
    const project = 'local-app'

    const wsRes = await fetch(`${catalogUrl}/t/${tenant}/cmd/org.createWorkspace`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({
        input: { idempotencyKey: 'key-e2e-ws-001', id: workspace, title: 'Local WS' }
      })
    })
    expect(wsRes.status).toBe(200)

    const projRes = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/cmd/org.createProject`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({
        input: {
          idempotencyKey: 'key-e2e-proj-001',
          id: project,
          title: 'Local App',
          preset: 'tianshu-web'
        }
      })
    })
    expect(projRes.status).toBe(200)

    // Create a personal access token for real CLI auth
    const patRes = await fetch(`${catalogUrl}/t/${tenant}/cmd/auth.createPersonalToken`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({
        input: { label: 'cli-e2e', access: 'write', expiresInDays: 1 }
      })
    })
    expect(patRes.status).toBe(200)
    const patBody = (await patRes.json()) as { output: { token: string } }
    const pat = patBody.output.token

    // Mint a real one-time link code and run real `partom link --code` + `syncPull`
    const mintRes = await fetch(
      `${catalogUrl}/t/${tenant}/w/${workspace}/p/${project}/cmd/link.mintCode`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${session}`
        },
        body: JSON.stringify({ input: {} })
      }
    )
    expect(mintRes.status).toBe(200)
    const minted = (await mintRes.json()) as { code: string }

    const linkExit = await linkCommand(
      parseArgs([
        'link',
        '--root',
        localFolder,
        '--service',
        catalogUrl,
        '--code',
        minted.code,
        '--format',
        'json'
      ])
    )
    expect(linkExit).toBe(0)

    const prevToken = process.env.PARTOM_TOKEN
    process.env.PARTOM_TOKEN = pat
    cleanups.push(() => {
      if (prevToken === undefined) delete process.env.PARTOM_TOKEN
      else process.env.PARTOM_TOKEN = prevToken
    })

    const transport = transportFromArgs(parseArgs(['pull', '--service', catalogUrl]))
    const pulled = await syncPull({ cwd: localFolder, transport })
    expect(pulled.conflicts).toEqual([])
    expect(pulled.rev).toBe(1)

    // 2. Start real programmatic Vite dev server (real `createServer` + `partCodegen`)
    const viteDev = await startLocalProjectDevServer({
      projectDir: localFolder,
      port: 0,
      org: workspace,
      projectId: project
    })
    cleanups.push(() => viteDev.close())

    const graphRes = await fetch(`${viteDev.origin}/__part/graph`)
    expect(graphRes.status).toBe(200)
    const graphJson = (await graphRes.json()) as { ok: boolean; graph: { nodes: unknown[] } }
    expect(graphJson.ok).toBe(true)
    expect(graphJson.graph.nodes.length).toBeGreaterThan(0)

    // 3. Register dev session via real LocalLinkSyncController and verify heartbeat freshness + CORS `/__part/health`
    const errors: string[] = []
    const controller = new LocalLinkSyncController({
      cwd: localFolder,
      transport,
      serviceUrl: catalogUrl,
      ref: { tenant, workspace, project },
      token: pat,
      origin: viteDev.origin,
      heartbeatMs: 60_000,
      onError: (stage: string, msg: string) => errors.push(`${stage}:${msg}`)
    })
    cleanups.push(() => controller.stop())
    await controller.startHeartbeat()
    expect(errors).toEqual([])

    // Constant-time `/__part/health` with workspace-configured Console CORS allowlist
    const healthRes = await fetch(`${viteDev.origin}/__part/health`, {
      headers: { origin: consoleOrigin }
    })
    expect(healthRes.status).toBe(200)
    expect(healthRes.headers.get('access-control-allow-origin')).toBe(consoleOrigin)
    const healthJson = (await healthRes.json()) as { ok: boolean; projectId: string; rev: number }
    expect(healthJson.ok).toBe(true)
    expect(healthJson.rev).toBe(1)

    // Server-side oxc inspection via `governance.inspectSource`
    const inspectRes = await fetch(`${catalogUrl}/t/${tenant}/cmd/governance.inspectSource`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({
        input: {
          source:
            "import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { id: { type: 'string' } } })\n"
        }
      })
    })
    expect(inspectRes.status).toBe(200)
    const inspectBody = (await inspectRes.json()) as { valid: boolean; kind: string }
    expect(inspectBody.valid).toBe(true)
    expect(inspectBody.kind).toBe('model')

    const sessionsRes = await fetch(
      `${catalogUrl}/t/${tenant}/w/${workspace}/p/${project}/dev-sessions`,
      { headers: { 'ts-authorization': `Bearer ${pat}` } }
    )
    expect(sessionsRes.status).toBe(200)
    const sessionsBody = (await sessionsRes.json()) as {
      sessions: readonly { origin: string; lastHeartbeatMs: number }[]
      mine: { origin: string; lastHeartbeatMs: number } | null
    }
    expect(sessionsBody.mine?.origin).toBe(viteDev.origin)
    expect(typeof sessionsBody.mine?.lastHeartbeatMs).toBe('number')

    // 4. Start real EditorServer and bind local mode
    const editorClient = await createAppClient(store.kv, 'editor', new Date().toISOString())
    const editor = new EditorServer({
      service: catalogUrl,
      editorOrigin,
      appClient: editorClient
    })
    const startedEditorUrl = await editor.start(0)
    cleanups.push(() => editor.stop())
    const editorUrl = startedEditorUrl.replace(/\/$/, '')

    const launchTicketRes = await fetch(
      `${catalogUrl}/t/${tenant}/w/${workspace}/cmd/editor.launch`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${session}`
        },
        body: JSON.stringify({ input: { project } })
      }
    )
    expect(launchTicketRes.status).toBe(200)
    const launchTicketUrl = ((await launchTicketRes.json()) as { output: { url: string } }).output
      .url
    const ticket = new URL(launchTicketUrl).hash.replace(/^#ticket=/, '')

    // Reachable real Vite origin succeeds
    const goodLaunch = await fetch(`${editorUrl}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: editorOrigin },
      body: JSON.stringify({
        ticket,
        mode: 'local',
        devOrigin: viteDev.origin,
        folderPath: localFolder
      })
    })
    expect(goodLaunch.status).toBe(200)
    const editorCookie = cookieOf(goodLaunch)

    // Editor `/api/session` returns direct Local-mode coordinates (zero server-side proxy)
    const sessionRes = await fetch(`${editorUrl}/api/session`, {
      headers: { cookie: editorCookie }
    })
    expect(sessionRes.status).toBe(200)
    const sessionJson = (await sessionRes.json()) as {
      mode: string
      localDevOrigin?: string
      previewUrl?: string
    }
    expect(sessionJson.mode).toBe('local')
    expect(sessionJson.localDevOrigin).toBe(viteDev.origin)
    expect(sessionJson.previewUrl).toBe(`${viteDev.origin}/`)

    // Direct CORS fetch from editorOrigin to local Vite `/__part/state` serves the local folder's pages
    const state1Res = await fetch(`${viteDev.origin}/__part/state`, {
      headers: { origin: editorOrigin }
    })
    expect(state1Res.status).toBe(200)
    expect(state1Res.headers.get('access-control-allow-origin')).toBe(editorOrigin)
    const state1 = (await state1Res.json()) as { pages: { id: string }[] }
    expect(state1.pages.some((p) => p.id === 'home')).toBe(true)

    const previewRes = await fetch(`${viteDev.origin}/`)
    expect(previewRes.status).toBe(200)
    expect(await previewRes.text()).toContain('<div id="app">')

    // 5. Disk write to pages/home.json updates live local `/__part/page` and syncs to catalog
    const homePath = join(localFolder, 'pages', 'home.json')
    const homeJson = JSON.parse(readFileSync(homePath, 'utf8')) as {
      id: string
      route: string
      root: IStarterNode
    }
    setFirstCardTitle(homeJson.root, 'Edited From Local Disk')
    writeFileSync(homePath, `${JSON.stringify(homeJson, null, 2)}\n`, 'utf8')

    // Verify local dev server `/__part/state` actually reflects the disk edit via editorOrigin CORS read
    const stateDeadline = Date.now() + 5_000
    let updatedStateText = ''
    while (Date.now() < stateDeadline) {
      const updatedStateRes = await fetch(`${viteDev.origin}/__part/state`, {
        headers: { origin: editorOrigin }
      })
      expect(updatedStateRes.status).toBe(200)
      expect(updatedStateRes.headers.get('access-control-allow-origin')).toBe(editorOrigin)
      updatedStateText = await updatedStateRes.text()
      if (updatedStateText.includes('Edited From Local Disk')) break
      await new Promise((r) => setTimeout(r, 100))
    }
    expect(updatedStateText).toContain('Edited From Local Disk')

    const pushOk = await controller.pushOnce()
    expect(pushOk.ok).toBe(true)
    if (pushOk.ok) expect(pushOk.rev).toBe(2)

    // 6. Add a custom local part (`parts/promo-badge/index.tsx`) -> appears in live `/__part/graph`
    mkdirSync(join(localFolder, 'parts', 'promo-badge'), { recursive: true })
    writeFileSync(
      join(localFolder, 'parts', 'promo-badge', 'index.tsx'),
      [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'PromoBadge', props: { label: 'string' } })",
        'export function PromoBadge(props: { label?: string }) { return <span>{props.label}</span> }',
        ''
      ].join('\n'),
      'utf8'
    )
    const graph2 = (await (await fetch(`${viteDev.origin}/__part/graph`)).json()) as {
      graph: { nodes: { id: string }[] }
    }
    expect(graph2.graph.nodes.some((n) => n.id === 'promo-badge')).toBe(true)

    // 7. Add relative local plugin (`plugins/local-demo/index.ts`) and sync -> pushed cleanly to catalog (never silently dropped)
    mkdirSync(join(localFolder, 'plugins', 'local-demo'), { recursive: true })
    writeFileSync(
      join(localFolder, 'plugins', 'local-demo', 'index.ts'),
      "export const localDemoPlugin = { name: 'local-demo' }\n",
      'utf8'
    )
    const pushWithPartAndPlugin = await controller.pushOnce()
    expect(pushWithPartAndPlugin.ok).toBe(true)
    const treeCheckRes = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/p/${project}/tree`, {
      headers: { 'ts-authorization': `Bearer ${pat}` }
    })
    const treeCheck = (await treeCheckRes.json()) as {
      files: readonly { path: string }[]
    }
    expect(treeCheck.files.some((f) => f.path === 'parts/promo-badge/index.tsx')).toBe(true)
    expect(treeCheck.files.some((f) => f.path === 'plugins/local-demo/index.ts')).toBe(true)

    // 8. Cloud edit + local edit to pages/home.json stops cleanly with conflict without overwriting
    const cloudTreeRes = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/p/${project}/tree`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'ts-authorization': `Bearer ${pat}` },
      body: JSON.stringify({
        base: pushWithPartAndPlugin.ok ? pushWithPartAndPlugin.rev : 3,
        changes: [
          {
            path: 'pages/home.json',
            content: `${JSON.stringify({ ...homeJson, title: 'Cloud Edit' }, null, 2)}\n`
          }
        ],
        deletes: []
      })
    })
    expect(cloudTreeRes.status).toBe(200)

    const localConflictContent = `${JSON.stringify({ ...homeJson, title: 'Local Conflicting Edit' }, null, 2)}\n`
    writeFileSync(homePath, localConflictContent, 'utf8')

    const conflictStep = await controller.pushOnce()
    expect(conflictStep.ok).toBe(false)
    if (!conflictStep.ok) {
      expect(conflictStep.stopped).toBe(true)
      expect(conflictStep.reason).toBe('conflict')
    }
    expect(readFileSync(homePath, 'utf8')).toBe(localConflictContent)
  }, 30_000)

  test('spawns real `partom dev --watch` for TWO linked projects, renders in Chromium with 0 errors, updates DOM via HMR, and auto-syncs via real file watcher', async () => {
    const { chromium } = await loadWorkspaceModule<{
      readonly chromium: {
        launch: (opts?: { readonly headless?: boolean }) => Promise<{
          newPage: () => Promise<{
            on: (event: string, cb: (arg: unknown) => void) => void
            goto: (url: string, opts?: { readonly waitUntil?: string }) => Promise<unknown>
            locator: (sel: string) => {
              count: () => Promise<number>
              textContent: () => Promise<string | null>
            }
            frames: () => readonly {
              url: () => string
              evaluate: <R>(fn: () => R) => Promise<R>
            }[]
            waitForFunction: <A = string>(
              fn: (expected: A) => boolean,
              arg: A,
              opts?: { readonly timeout?: number }
            ) => Promise<unknown>
            evaluate: <R, A = undefined>(fn: (arg: A) => R, arg?: A) => Promise<R>
          }>
          close: () => Promise<void>
        }>
      }
    }>('packages/partom-cli/node_modules/playwright-core/index.mjs')
    const { parseArgs } = await loadWorkspaceModule<{
      readonly parseArgs: (argv: readonly string[]) => unknown
    }>('packages/partom-cli/src/args.ts')
    const { transportFromArgs } = await loadWorkspaceModule<{
      readonly transportFromArgs: (args: unknown) => unknown
    }>('packages/partom-cli/src/sync/command.ts')
    const { syncPull } = await loadWorkspaceModule<{
      readonly syncPull: (opts: {
        readonly cwd: string
        readonly transport: unknown
      }) => Promise<{ readonly conflicts: readonly string[]; readonly rev: number }>
    }>('packages/partom-cli/src/sync/index.ts')
    const { linkCommand } = await loadWorkspaceModule<{
      readonly linkCommand: (args: unknown) => Promise<number>
    }>('packages/partom-cli/src/sync/workspace-config.ts')

    const { ConsoleServer } = await loadWorkspaceModule<{
      readonly ConsoleServer: new (opts: {
        readonly service: string
        readonly appClient: string
        readonly dev: boolean
      }) => {
        readonly start: (port?: number) => Promise<string>
        readonly stop: () => Promise<void>
      }
    }>('apps/part-console/src/server.ts')
    const { EditorServer } = await loadWorkspaceModule<{
      readonly EditorServer: new (opts: {
        readonly service: string
        readonly editorOrigin: string
        readonly appClient: string
      }) => {
        readonly start: (port?: number) => Promise<string>
        readonly stop: () => Promise<void>
      }
    }>('apps/part-editor/src/server.ts')

    const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
    const workDir = mkdtempSync(join(tmpdir(), 'part-cli-chromium-e2e-'))
    const wsRoot = join(workDir, 'workspace')
    const alphaDir = join(wsRoot, 'apps', 'alpha-app')
    const betaDir = join(wsRoot, 'apps', 'beta-app')
    mkdirSync(alphaDir, { recursive: true })
    mkdirSync(betaDir, { recursive: true })
    cleanups.push(() => rmSync(workDir, { recursive: true, force: true }))

    // 1. Start real CatalogService + ConsoleServer + EditorServer + create 2 projects (`alpha-app`, `beta-app`)
    const store = await CatalogStore.open(join(workDir, 'catalog.sqlite'))
    cleanups.push(() => store.close())
    const consolePort = await reserveFreePort()
    const editorPort = await reserveFreePort()
    const consoleOrigin = `http://127.0.0.1:${consolePort}`
    const editorOrigin = `http://127.0.0.1:${editorPort}`
    const catalog = new CatalogService({
      store,
      identity: {
        origins: { console: consoleOrigin, editor: editorOrigin },
        inviteTtlMs: 7 * 86400000,
        resetTtlMs: 30 * 60000,
        dev: true,
        clock: () => Date.now()
      },
      allowOrigins: [consoleOrigin, editorOrigin],
      publicBase: 'http://127.0.0.1',
      projectDir: undefined,
      log: () => undefined
    })
    const catalogServer = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      idleTimeout: 60,
      fetch: (req, srv) => catalog.server.handle(req, srv.requestIP(req)?.address ?? '127.0.0.1')
    })
    cleanups.push(() => catalogServer.stop(true))
    const catalogUrl = `http://127.0.0.1:${catalogServer.port}`

    const consoleClient = await createAppClient(store.kv, 'console', new Date().toISOString())
    const editorClient = await createAppClient(store.kv, 'editor', new Date().toISOString())
    const consoleSrv = new ConsoleServer({
      service: catalogUrl,
      appClient: consoleClient,
      dev: false
    })
    await consoleSrv.start(consolePort)
    cleanups.push(() => consoleSrv.stop())
    const editorSrv = new EditorServer({
      service: catalogUrl,
      editorOrigin,
      appClient: editorClient
    })
    await editorSrv.start(editorPort)
    cleanups.push(() => editorSrv.stop())

    const signupRes = await fetch(`${catalogUrl}/cmd/auth.signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: consoleOrigin },
      body: JSON.stringify({
        input: {
          email: 'two-proj@acme.test',
          displayName: 'Two Proj',
          password: 'strong-password-1234'
        }
      })
    })
    const session = signupRes.headers.get(IdentityHeader.sessionSet)!
    const meJson = (await (
      await fetch(`${catalogUrl}/cmd/auth.me`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${session}`
        },
        body: JSON.stringify({ input: {} })
      })
    ).json()) as { output: { tenants: { id: string }[] } }
    const tenant = meJson.output.tenants[0]!.id
    const workspace = 'ws-two'

    await fetch(`${catalogUrl}/t/${tenant}/cmd/org.createWorkspace`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({
        input: { idempotencyKey: 'key-two-ws-01', id: workspace, title: 'Two' }
      })
    })
    for (const [id, title, key] of [
      ['alpha-app', 'Alpha App', 'key-two-alpha-01'],
      ['beta-app', 'Beta App', 'key-two-beta-01']
    ] as const) {
      const r = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/cmd/org.createProject`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: consoleOrigin,
          'ts-authorization': `Session ${session}`
        },
        body: JSON.stringify({ input: { idempotencyKey: key, id, title, preset: 'tianshu-web' } })
      })
      expect(r.status).toBe(200)
    }

    const patRes = await fetch(`${catalogUrl}/t/${tenant}/cmd/auth.createPersonalToken`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({ input: { label: 'two-cli', access: 'write', expiresInDays: 1 } })
    })
    const pat = ((await patRes.json()) as { output: { token: string } }).output.token
    const prevToken = process.env.PARTOM_TOKEN
    process.env.PARTOM_TOKEN = pat
    cleanups.push(() => {
      if (prevToken === undefined) delete process.env.PARTOM_TOKEN
      else process.env.PARTOM_TOKEN = prevToken
    })

    // Link BOTH projects into one workspace `.partom/config.json` and pull both
    for (const [id, relDir, absDir] of [
      ['alpha-app', './apps/alpha-app', alphaDir],
      ['beta-app', './apps/beta-app', betaDir]
    ] as const) {
      const mint = (await (
        await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/p/${id}/cmd/link.mintCode`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: consoleOrigin,
            'ts-authorization': `Session ${session}`
          },
          body: JSON.stringify({ input: {} })
        })
      ).json()) as { code: string }
      expect(
        await linkCommand(
          parseArgs([
            'link',
            '--root',
            wsRoot,
            '--dir',
            relDir,
            '--metadata',
            relDir,
            '--service',
            catalogUrl,
            '--code',
            mint.code,
            '--format',
            'json'
          ])
        )
      ).toBe(0)
      const transport = transportFromArgs(parseArgs(['pull', '--service', catalogUrl]))
      expect((await syncPull({ cwd: absDir, transport })).conflicts).toEqual([])
    }

    // Register a relative local plugin directory in alpha-app's part.config.ts before starting dev
    mkdirSync(join(alphaDir, 'plugins', 'local-demo'), { recursive: true })
    writeFileSync(
      join(alphaDir, 'plugins', 'local-demo', 'plugin.json'),
      `${JSON.stringify({ name: 'local-demo', entry: './index.ts' }, null, 2)}\n`,
      'utf8'
    )
    writeFileSync(
      join(alphaDir, 'plugins', 'local-demo', 'index.ts'),
      "export default { name: 'local-demo' }\n",
      'utf8'
    )
    const alphaConfigPath = join(alphaDir, 'part.config.ts')
    if (existsSync(alphaConfigPath)) {
      const prevCfg = readFileSync(alphaConfigPath, 'utf8')
      if (!prevCfg.includes('./plugins/local-demo')) {
        writeFileSync(
          alphaConfigPath,
          prevCfg.includes('plugins:')
            ? prevCfg.replace('plugins: [', "plugins: ['./plugins/local-demo', ")
            : prevCfg.replace(
                /export default\s*\{/,
                "export default {\n  plugins: ['./plugins/local-demo'],"
              ),
          'utf8'
        )
      }
    }

    // 2. Spawn the REAL `partom dev --watch` CLI child process for the 2-project workspace
    const cliEntry = join(repoRoot, 'packages', 'partom-cli', 'src', 'cli.ts')
    const child = spawn(
      process.execPath,
      [cliEntry, 'dev', '--watch', '--root', wsRoot, '--port', '0', '--service', catalogUrl],
      {
        cwd: wsRoot,
        env: { ...process.env, PARTOM_TOKEN: pat, PARTOM_SERVICE: catalogUrl },
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
    cleanups.push(() => {
      if (!child.killed) child.kill('SIGTERM')
    })

    const readyServers: { readonly project: string; readonly origin: string }[] = []
    let stdoutBuf = ''
    await new Promise<void>((resolveReady, rejectReady) => {
      const timer = setTimeout(() => {
        rejectReady(
          new Error(`Timed out waiting for 2 dev-server-ready events; got ${readyServers.length}`)
        )
      }, 25_000)
      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuf += chunk.toString('utf8')
        const lines = stdoutBuf.split('\n')
        stdoutBuf = lines.pop() ?? ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed.startsWith('{')) continue
          try {
            const evt = JSON.parse(trimmed) as {
              readonly event?: string
              readonly project?: string
              readonly origin?: string
            }
            if (evt.event === 'dev-server-ready' && evt.project && evt.origin) {
              readyServers.push({ project: evt.project, origin: evt.origin })
              if (readyServers.length >= 2) {
                clearTimeout(timer)
                resolveReady()
              }
            }
          } catch {
            /* Ignore non-JSON log lines. */
          }
        }
      })
      child.once('exit', (exitCode) => {
        if (readyServers.length < 2) {
          clearTimeout(timer)
          rejectReady(new Error(`partom dev exited early with code ${String(exitCode)}`))
        }
      })
    })

    const alphaServer = readyServers.find((s) => s.project.endsWith('/alpha-app'))!
    const betaServer = readyServers.find((s) => s.project.endsWith('/beta-app'))!
    expect(alphaServer).toBeDefined()
    expect(betaServer).toBeDefined()
    expect(alphaServer.origin).not.toBe(betaServer.origin)

    // Verify BOTH projects registered dev sessions with catalog
    for (const [id, expectedOrigin] of [
      ['alpha-app', alphaServer.origin],
      ['beta-app', betaServer.origin]
    ] as const) {
      const sRes = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/p/${id}/dev-sessions`, {
        headers: { 'ts-authorization': `Bearer ${pat}` }
      })
      const sJson = (await sRes.json()) as { mine: { origin: string } | null }
      expect(sJson.mine?.origin).toBe(expectedOrigin)
    }

    // 3. Open `alpha-app` in real Chromium: assert home renders, 0 Vite error overlay, 0 console errors
    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())
    const page = await browser.newPage()
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg: unknown) => {
      const m = msg as { type: () => string; text: () => string }
      if (m.type() === 'error') consoleErrors.push(m.text())
    })
    page.on('pageerror', (err: unknown) => {
      pageErrors.push(err instanceof Error ? err.message : String(err))
    })

    await page.goto(`${alphaServer.origin}/`, { waitUntil: 'networkidle' })
    const initialOverlayCount = await page.locator('vite-error-overlay').count()
    const initialBody = await page.evaluate(() => {
      const doc = (
        globalThis as {
          document?: {
            body?: { textContent?: string | null; innerHTML?: string }
            querySelector?: (sel: string) => { shadowRoot?: { textContent?: string | null } } | null
          }
        }
      ).document
      const overlay = doc?.querySelector?.('vite-error-overlay')
      return {
        text: doc?.body?.textContent ?? '',
        overlayText: overlay?.shadowRoot?.textContent ?? '',
        html: (doc?.body?.innerHTML ?? '').slice(0, 600)
      }
    })
    if (initialOverlayCount > 0 || consoleErrors.length > 0 || pageErrors.length > 0) {
      const stateDiag = await (await fetch(`${alphaServer.origin}/__part/state`)).text()
      const graphDiag = await (await fetch(`${alphaServer.origin}/__part/graph`)).text()
      throw new Error(
        `Chromium render error: overlay=${initialOverlayCount} consoleErrors=${JSON.stringify(consoleErrors)} pageErrors=${JSON.stringify(pageErrors)} state=${stateDiag.slice(0, 600)} graph=${graphDiag.slice(0, 600)} body=${JSON.stringify(initialBody).slice(0, 600)}`
      )
    }
    try {
      await page.waitForFunction(
        (expected: string) =>
          (
            (globalThis as { document?: { body?: { textContent?: string | null } } }).document?.body
              ?.textContent ?? ''
          ).includes(expected),
        'Alpha App',
        { timeout: 10_000 }
      )
    } catch (waitErr) {
      const diag = await page.evaluate(() => {
        const doc = (
          globalThis as {
            document?: { body?: { textContent?: string | null; innerHTML?: string } }
          }
        ).document
        return {
          text: doc?.body?.textContent ?? '',
          html: (doc?.body?.innerHTML ?? '').slice(0, 600)
        }
      })
      throw new Error(
        `waitForFunction('Alpha App') failed: ${String(waitErr)} consoleErrors=${JSON.stringify(consoleErrors)} pageErrors=${JSON.stringify(pageErrors)} diag=${JSON.stringify(diag)}`
      )
    }
    expect(await page.locator('vite-error-overlay').count()).toBe(0)
    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])

    // 3b. Open real Console in Chromium -> verify `"本地 · 运行中"` chip driven by browser `/__part/health` CORS probe
    const consolePage = await browser.newPage()
    await consolePage.goto(`${consoleOrigin}/login`, { waitUntil: 'networkidle' })
    const loginStatus = await consolePage.evaluate(async () => {
      ;(
        globalThis as { localStorage?: { setItem?: (k: string, v: string) => void } }
      ).localStorage?.setItem?.('tianshu:locale', 'zh')
      const res = await fetch('/api/cmd/auth.login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          input: { email: 'two-proj@acme.test', password: 'strong-password-1234' }
        })
      })
      return res.status
    })
    expect(loginStatus).toBe(200)
    await consolePage.goto(`${consoleOrigin}/t/${tenant}/w/${workspace}/p/alpha-app`, {
      waitUntil: 'networkidle'
    })
    try {
      await consolePage.waitForFunction(
        (expected: string) => {
          const doc = (
            globalThis as {
              document?: { querySelector?: (sel: string) => { textContent?: string | null } | null }
            }
          ).document
          const chip = doc?.querySelector?.('[data-testid="project-local-running-chip"]')
          return (chip?.textContent ?? '').includes(expected)
        },
        '本地 · 运行中',
        { timeout: 10_000 }
      )
    } catch (chipErr) {
      const diag = await consolePage.evaluate(() => {
        const g = globalThis as {
          location?: { href?: string }
          document?: {
            body?: { textContent?: string | null }
            querySelector?: (sel: string) => { textContent?: string | null } | null
          }
        }
        return {
          href: g.location?.href ?? '',
          chip: g.document?.querySelector?.('[data-testid="project-local-running-chip"]')
            ?.textContent,
          body: (g.document?.body?.textContent ?? '').slice(0, 400)
        }
      })
      throw new Error(`Console chip wait failed: ${String(chipErr)} diag=${JSON.stringify(diag)}`)
    }
    expect(
      await consolePage.locator('[data-testid="project-local-running-chip"]').textContent()
    ).toContain('本地 · 运行中')

    // 3c. Open real Editor in Local mode (`mode=local&devOrigin=...&lang=zh`) -> verify preview iframe renders zh starter `app.title` (`后台管理`)
    const launchRes = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/cmd/editor.launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: consoleOrigin,
        'ts-authorization': `Session ${session}`
      },
      body: JSON.stringify({ input: { project: 'alpha-app' } })
    })
    expect(launchRes.status).toBe(200)
    const launchUrl = ((await launchRes.json()) as { output: { url: string } }).output.url
    const launchTicket = new URL(launchUrl).hash.replace(/^#ticket=/, '')
    const editorPage = await browser.newPage()
    await editorPage.goto(
      `${editorOrigin}/?mode=local&devOrigin=${encodeURIComponent(alphaServer.origin)}&folderPath=${encodeURIComponent(alphaDir)}&lang=zh#ticket=${launchTicket}`,
      { waitUntil: 'networkidle' }
    )
    await waitForPreviewFrameText(editorPage, alphaServer.origin, '后台管理')

    // 4. Write disk edit to alpha-app/pages/home.json -> verify HMR updates BOTH direct app AND Editor preview iframe AND real file watcher auto-pushes to catalog!
    const alphaHomePath = join(alphaDir, 'pages', 'home.json')
    const alphaHome = JSON.parse(readFileSync(alphaHomePath, 'utf8')) as {
      id: string
      route: string
      root: IStarterNode
    }
    setFirstCardTitle(alphaHome.root, 'Alpha Live HMR Edit')
    writeFileSync(alphaHomePath, `${JSON.stringify(alphaHome, null, 2)}\n`, 'utf8')

    await page.waitForFunction(
      (expected: string) =>
        (
          (globalThis as { document?: { body?: { textContent?: string | null } } }).document?.body
            ?.textContent ?? ''
        ).includes(expected),
      'Alpha Live HMR Edit',
      { timeout: 15_000 }
    )
    await waitForPreviewFrameText(editorPage, alphaServer.origin, 'Alpha Live HMR Edit')
    expect(await page.locator('vite-error-overlay').count()).toBe(0)
    expect(consoleErrors).toEqual([])

    // Poll catalog tree (NO manual pushOnce!) to prove the real file watcher synced rev >= 2
    const watchDeadline = Date.now() + 10_000
    let syncedRev = 1
    while (Date.now() < watchDeadline) {
      const tRes = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/p/alpha-app/tree`, {
        headers: { 'ts-authorization': `Bearer ${pat}` }
      })
      const tJson = (await tRes.json()) as { rev: number }
      if (tJson.rev >= 2) {
        syncedRev = tJson.rev
        break
      }
      await new Promise((r) => setTimeout(r, 150))
    }
    expect(syncedRev).toBeGreaterThanOrEqual(2)
  }, 60_000)
})
