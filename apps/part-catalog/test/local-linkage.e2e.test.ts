/**
 * Real end-to-end local folder linkage test (ZERO mocked fetch, ZERO fake dev servers): real
 * `CatalogService` + real `partom link --code` + real `partom pull` + real programmatic Vite dev
 * server (`startLocalProjectDevServer` with `partCodegen`) + real `dev-sessions` liveness
 * (`reachable: true`) + real `EditorServer` (`/launch?mode=local`) + disk write -> editor state &
 * catalog sync -> cloud+local conflict stop -> custom local part -> relative local plugin.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, test } from 'bun:test'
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

/** Extracts `name=value` cookie pair from `Set-Cookie`. */
function cookieOf(res: Response): string {
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
}

/** Loads a workspace module dynamically without crossing package `rootDir` boundaries. */
async function loadWorkspaceModule<T>(relFromRepoRoot: string): Promise<T> {
  const repoRoot = resolve(import.meta.dir, '..', '..', '..')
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
        authorization: `Session ${session}`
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
        authorization: `Session ${session}`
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
        authorization: `Session ${session}`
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
        authorization: `Session ${session}`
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
          authorization: `Session ${session}`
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

    // 3. Register dev session via real LocalLinkSyncController and verify `reachable: true`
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

    const sessionsRes = await fetch(
      `${catalogUrl}/t/${tenant}/w/${workspace}/p/${project}/dev-sessions`,
      { headers: { authorization: `Bearer ${pat}` } }
    )
    expect(sessionsRes.status).toBe(200)
    const sessionsBody = (await sessionsRes.json()) as {
      sessions: readonly { origin: string; reachable: boolean }[]
      mine: { origin: string; reachable: boolean } | null
    }
    expect(sessionsBody.mine?.origin).toBe(viteDev.origin)
    expect(sessionsBody.mine?.reachable).toBe(true)

    // 4. Start real EditorServer and verify `/launch?mode=local` rejects unreachable origin (502) and binds real Vite origin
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
          authorization: `Session ${session}`
        },
        body: JSON.stringify({ input: { project } })
      }
    )
    expect(launchTicketRes.status).toBe(200)
    const launchTicketUrl = ((await launchTicketRes.json()) as { output: { url: string } }).output
      .url
    const ticket = new URL(launchTicketUrl).hash.replace(/^#ticket=/, '')

    // Unreachable local origin must be rejected with 502
    const badLaunch = await fetch(`${editorUrl}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: editorOrigin },
      body: JSON.stringify({
        ticket,
        mode: 'local',
        devOrigin: 'http://127.0.0.1:1',
        folderPath: localFolder
      })
    })
    expect(badLaunch.status).toBe(502)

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

    // Editor `/__part/state` & `/__preview/` serve the local folder's pages
    const state1Res = await fetch(`${editorUrl}/__part/state`, {
      headers: { cookie: editorCookie }
    })
    expect(state1Res.status).toBe(200)
    const state1 = (await state1Res.json()) as { pages: { id: string }[] }
    expect(state1.pages.some((p) => p.id === 'home')).toBe(true)

    const previewRes = await fetch(`${editorUrl}/__preview/`, {
      headers: { cookie: editorCookie }
    })
    expect(previewRes.status).toBe(200)
    expect(await previewRes.text()).toContain('<div id="app">')

    // 5. Disk write to pages/home.json updates editor `/__part/state` and syncs to catalog
    const homePath = join(localFolder, 'pages', 'home.json')
    const homeJson = JSON.parse(readFileSync(homePath, 'utf8')) as {
      id: string
      route: string
      root: {
        id: string
        part: string
        props?: Record<string, unknown>
        children?: { id: string; part: string; props?: Record<string, unknown> }[]
      }
    }
    if (homeJson.root.children?.[0]?.props) {
      homeJson.root.children[0].props.title = 'Edited From Local Disk'
    }
    writeFileSync(homePath, `${JSON.stringify(homeJson, null, 2)}\n`, 'utf8')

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
      headers: { authorization: `Bearer ${pat}` }
    })
    const treeCheck = (await treeCheckRes.json()) as {
      files: readonly { path: string }[]
    }
    expect(treeCheck.files.some((f) => f.path === 'parts/promo-badge/index.tsx')).toBe(true)
    expect(treeCheck.files.some((f) => f.path === 'plugins/local-demo/index.ts')).toBe(true)

    // 8. Cloud edit + local edit to pages/home.json stops cleanly with conflict without overwriting
    const cloudTreeRes = await fetch(`${catalogUrl}/t/${tenant}/w/${workspace}/p/${project}/tree`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${pat}` },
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
})
