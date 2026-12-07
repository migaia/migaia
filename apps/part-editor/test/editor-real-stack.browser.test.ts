/**
 * Real-stack Chromium acceptance test for Addendum 15 F-R1:
 *
 * Spawns the EXACT documented catalog CLI (`bun apps/part-service/src/main.ts serve --dev`, which
 * automatically runs `seedDemoCatalog`) + real `EditorServer` (without `--dev-server`) and drives
 * both cases in headless Chromium:
 *
 * 1. Demo `product-admin` (with sibling library `ui-lib`): zero toolbar errors, full outline
 *    populated, live styled dashboard preview rendered in the iframe (never `"Project preview not
 *    running"`), read-only badge active, write rejected with 403.
 * 2. Fresh console-created preset project (`orders-admin` via `org.createProject` with `preset:
 *    'nova-zinc'`, the console admin card): zero toolbar errors, outline populated, live styled
 *    preview rendered in the iframe, and editing a prop persists via `PUT /t/:t/w/:w/p/:p/tree` and
 *    updates the rendered preview.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Monorepo root resolved relative to this test file. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** Entrypoint of the real `part-service` CLI. */
const CATALOG_MAIN = join(REPO_ROOT, 'apps', 'part-service', 'src', 'main.ts')

/** Cleanup callbacks disposed after each test case. */
const cleanups: (() => Promise<void> | void)[] = []

/** Shared headless Chromium browser reused across test cases in this file. */
let sharedBrowser: Browser | undefined

/** Launches or reuses headless Chromium. */
async function getBrowser(): Promise<Browser> {
  if (sharedBrowser === undefined) {
    sharedBrowser = await chromium.launch({ headless: true })
  }
  return sharedBrowser
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()
    if (fn !== undefined) await fn()
  }
})

afterAll(async () => {
  if (sharedBrowser !== undefined) {
    await sharedBrowser.close()
    sharedBrowser = undefined
  }
})

/** Runs a one-shot `part-service` CLI subcommand and returns trimmed stdout. */
async function runCatalogCli(args: readonly string[]): Promise<string> {
  return new Promise<string>((resolveOut, rejectOut) => {
    const proc = spawn('bun', [CATALOG_MAIN, ...args], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let out = ''
    let err = ''
    proc.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8')
    })
    proc.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString('utf8')
    })
    proc.on('error', rejectOut)
    proc.on('exit', (code) => {
      if (code === 0) resolveOut(out.trim())
      else rejectOut(new Error(`part-service ${args.join(' ')} exited ${code}: ${err}`))
    })
  })
}

/** Spawns `part-service serve --dev` and resolves once it prints `{ "url": "..." }`. */
async function spawnCatalogDevServer(
  dataDir: string,
  consoleOrigin: string,
  editorOrigin: string
): Promise<{ readonly serviceUrl: string; readonly proc: ChildProcess }> {
  return new Promise((resolveReady, rejectReady) => {
    const proc = spawn(
      'bun',
      [
        CATALOG_MAIN,
        'serve',
        '--dev',
        '--data',
        dataDir,
        '--port',
        '0',
        '--app-origin',
        `console=${consoleOrigin}`,
        '--app-origin',
        `editor=${editorOrigin}`,
        '--allow-origin',
        consoleOrigin,
        '--allow-origin',
        editorOrigin
      ],
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    let stdoutBuf = ''
    let stderrBuf = ''
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        proc.kill('SIGTERM')
        rejectReady(new Error(`Timed out waiting for part-service serve --dev:\n${stderrBuf}`))
      }
    }, 30_000)

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8')
      for (const line of stdoutBuf.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('{')) continue
        try {
          const parsed = JSON.parse(trimmed) as { readonly url?: string }
          if (typeof parsed.url === 'string' && parsed.url.startsWith('http://')) {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolveReady({ serviceUrl: parsed.url, proc })
            }
            return
          }
        } catch {
          // Wait for complete JSON line.
        }
      }
    })
    proc.stderr.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8')
    })
    proc.on('error', (err) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        rejectReady(err)
      }
    })
    proc.on('exit', (code) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        rejectReady(new Error(`part-service serve --dev exited early (${code}):\n${stderrBuf}`))
      }
    })
  })
}

/** JSON command helper calling `part-service` over HTTP with console app-client headers. */
async function catalogCmd(
  serviceUrl: string,
  path: string,
  body: Record<string, unknown>,
  headers: Record<string, string>
): Promise<{
  readonly status: number
  readonly body: Record<string, unknown>
  readonly headers: Headers
}> {
  const res = await fetch(`${serviceUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ input: body })
  })
  const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { status: res.status, body: parsed, headers: res.headers }
}

/** Boots the real `part-service serve --dev` process + real `EditorServer` (no `--dev-server`). */
async function startRealStack(): Promise<{
  readonly serviceUrl: string
  readonly editorUrl: string
  readonly consoleOrigin: string
  readonly consoleClient: string
  readonly editorOrigin: string
}> {
  /** Isolated temp directory for SQLite catalog storage. */
  const dataDir = realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-real-stack-')))
  cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }))
  mkdirSync(dataDir, { recursive: true })

  /** Ephemeral console origin matching `part-service serve --dev`. */
  const consoleOrigin = 'http://127.0.0.1:5173'
  /** Pick an ephemeral port for `EditorServer` before starting `part-service`. */
  const editorPortProbe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() })
  const editorPort = editorPortProbe.port as number
  await editorPortProbe.stop(true)
  const editorOrigin = `http://127.0.0.1:${editorPort}`

  /** Create real console and editor app clients using the real CLI. */
  const consoleClient = await runCatalogCli([
    'app-client',
    'create',
    '--data',
    dataDir,
    '--app',
    'console'
  ])
  const editorClient = await runCatalogCli([
    'app-client',
    'create',
    '--data',
    dataDir,
    '--app',
    'editor'
  ])

  /** Start the real `part-service serve --dev` (automatically runs `seedDemoCatalog`). */
  const { serviceUrl, proc } = await spawnCatalogDevServer(dataDir, consoleOrigin, editorOrigin)
  cleanups.push(async () => {
    proc.kill('SIGTERM')
    await new Promise<void>((resolveExit) => {
      const killTimer = setTimeout(() => {
        proc.kill('SIGKILL')
        resolveExit()
      }, 3_000)
      proc.once('exit', () => {
        clearTimeout(killTimer)
        resolveExit()
      })
    })
  })

  /** Start real `EditorServer` (NO `--dev-server` — exercises `CatalogWorkspaceManager`). */
  const editorServer = new EditorServer({
    service: serviceUrl,
    editorOrigin,
    appClient: editorClient
  })
  const editorUrl = await editorServer.start(editorPort)
  cleanups.push(() => editorServer.stop())

  return {
    serviceUrl,
    editorUrl,
    consoleOrigin,
    consoleClient,
    editorOrigin
  }
}

/** Extracts the one-time ticket from an `editor.launch` `{ output: { url } }` response. */
function extractLaunchTicket(body: Record<string, unknown>): string {
  const output = body.output as { readonly url?: string; readonly ticket?: string } | undefined
  if (typeof output?.ticket === 'string') return output.ticket
  if (typeof output?.url === 'string') {
    const hash = new URL(output.url).hash.replace(/^#/, '')
    const params = new URLSearchParams(hash)
    const ticket = params.get('ticket')
    if (ticket !== null && ticket.length > 0) return ticket
  }
  throw new Error(`editor.launch returned no ticket: ${JSON.stringify(body)}`)
}

/** Redeems a real `editor.launch` ticket in Chromium and navigates to the bound editor URL. */
async function openEditorWithTicket(
  page: Page,
  editorOrigin: string,
  ticket: string
): Promise<string> {
  await page.goto(`${editorOrigin}/nonexistent-bootstrap-page`, { waitUntil: 'domcontentloaded' })
  const launchedUrl = await page.evaluate(
    async ({ origin, t }) => {
      const res = await fetch(`${origin}/launch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ticket: t })
      })
      if (!res.ok) throw new Error(`launch failed: ${res.status}`)
      const data = (await res.json()) as { readonly url: string }
      return data.url
    },
    { origin: editorOrigin, t: ticket }
  )
  // The Demo preview keeps an order event stream open, so the network never goes idle.
  await page.goto(`${editorOrigin}${launchedUrl}`, { waitUntil: 'load' })
  return launchedUrl
}

describe('Addendum 15 F-R1: real catalog + editor stack in Chromium', () => {
  it('loads Demo product-admin (with sibling ui-lib) and fresh preset orders-admin with live previews and persistence', async () => {
    const stack = await startRealStack()
    const consoleHeaders = {
      origin: stack.consoleOrigin,
      'ts-app-client': stack.consoleClient
    }

    /** 1. Sign up a real user in the catalog (same as first-run console user). */
    const bootRes = await catalogCmd(
      stack.serviceUrl,
      '/cmd/auth.signup',
      { email: 'alice@example.com', displayName: 'Alice', password: 'password-123456' },
      consoleHeaders
    )
    expect(bootRes.status).toBe(200)
    const sessionId = bootRes.headers.get('ts-session-set') ?? ''
    expect(sessionId.length).toBeGreaterThan(0)
    const authedConsoleHeaders = {
      ...consoleHeaders,
      'ts-authorization': `Session ${sessionId}`
    }

    /**
     * 2. Read tenants from `auth.me` to find both Demo (`acme/product-admin`) and Alice's personal
     *    tenant.
     */
    const meRes = await catalogCmd(stack.serviceUrl, '/cmd/auth.me', {}, authedConsoleHeaders)
    expect(meRes.status).toBe(200)
    const tenants =
      (
        meRes.body as {
          readonly output?: {
            readonly tenants?: readonly {
              readonly id: string
              readonly name?: string
              readonly role?: string
            }[]
          }
        }
      ).output?.tenants ?? []
    const demoTenant = tenants.find((t) => t.name === 'Demo' || t.role === 'member')
    const userTenant = tenants.find((t) => t.id !== demoTenant?.id)
    expect(demoTenant).toBeDefined()
    expect(userTenant).toBeDefined()

    const browser = await getBrowser()

    // ─────────────────────────────────────────────────────────────────────
    // Case A: Demo `acme/product-admin` (sibling `ui-lib`, read-only)
    // ─────────────────────────────────────────────────────────────────────
    const demoTicketRes = await catalogCmd(
      stack.serviceUrl,
      `/t/${demoTenant!.id}/w/acme/cmd/editor.launch`,
      { project: 'product-admin' },
      authedConsoleHeaders
    )
    expect(demoTicketRes.status).toBe(200)
    const demoTicket = extractLaunchTicket(demoTicketRes.body)

    const demoContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    cleanups.push(() => demoContext.close())
    const demoPage = await demoContext.newPage()
    const demoConsoleErrors: string[] = []
    demoPage.on('pageerror', (err) => demoConsoleErrors.push(err.message))

    await openEditorWithTicket(demoPage, stack.editorOrigin, demoTicket!)

    /** Verify `/__part/state` reports zero errors and full product-admin pages/units. */
    const demoState = await demoPage.evaluate(async () => {
      const res = await fetch('/__part/state')
      return {
        status: res.status,
        body: (await res.json().catch(() => ({}))) as {
          readonly error?: string
          readonly readOnly?: boolean
          readonly pages?: readonly { readonly id: string }[]
          readonly units?: readonly unknown[]
        }
      }
    })
    expect(demoState.status, `state=${JSON.stringify(demoState.body)}`).toBe(200)
    expect(demoState.body.error).toBeUndefined()
    expect(demoState.body.readOnly).toBe(true)
    expect((demoState.body.pages ?? []).length).toBeGreaterThanOrEqual(5)
    expect((demoState.body.units ?? []).length).toBeGreaterThan(20)

    /** Wait for editor UI to render the populated outline. */
    await demoPage.waitForFunction(
      () => {
        const text = document.body.innerText
        return !text.includes('No nodes loaded') && text.length > 100
      },
      { timeout: 15_000 }
    )

    /** Verify toolbar has NO error messages (no "ui-lib directory not found", no TypeError). */
    const demoBodyText = await demoPage.evaluate(() => document.body.innerText)
    expect(demoBodyText).not.toContain('library "ui-lib" directory not found')
    expect(demoBodyText).not.toContain('undefined is not an object')
    expect(demoBodyText).not.toContain('No nodes loaded')

    /**
     * Verify preview iframe renders the live product-admin dashboard (NOT "Project preview not
     * running").
     */
    const demoIframeHandle = await demoPage.waitForSelector('iframe', { timeout: 15_000 })
    const demoFrame = await demoIframeHandle.contentFrame()
    expect(demoFrame).not.toBeNull()
    await demoFrame!.waitForFunction(
      () => {
        const root = document.getElementById('app')
        return root !== null && root.innerText.trim().length > 20
      },
      { timeout: 25_000 }
    )
    const demoPreviewText = await demoFrame!.evaluate(() => document.body.innerText)
    expect(demoPreviewText).not.toContain('Project preview not running')
    expect(demoPreviewText.trim().length).toBeGreaterThan(20)

    /** Verify read-only write refusal returns 403 on Demo project. */
    const demoWriteStatus = await demoPage.evaluate(async () => {
      const res = await fetch('/__part/edit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ command: 'setProps', payload: {} })
      })
      return res.status
    })
    expect(demoWriteStatus).toBe(403)

    /** Verify 4-scope palette groups + Material Center detail links on Demo product-admin. */
    await demoPage.getByTestId('palette-group-project').waitFor({ state: 'visible', timeout: 5000 })
    await demoPage
      .getByTestId('palette-group-workspace-library')
      .waitFor({ state: 'visible', timeout: 5000 })
    await demoPage
      .getByTestId('palette-group-tenant-library')
      .waitFor({ state: 'visible', timeout: 5000 })
    await demoPage
      .getByTestId('palette-group-platform')
      .waitFor({ state: 'visible', timeout: 5000 })
    const materialLinkHref = await demoPage
      .locator('[data-palette-material-link]')
      .first()
      .getAttribute('href')
    expect(materialLinkHref ?? '').toContain('/materials?address=part%3A')

    /**
     * Verify 3D Graph panel (`graphics:graph-map-3d` + toolbar + inspector + focus-glow +
     * transition).
     */
    await demoPage.getByRole('tab', { name: /Graph|关系图/ }).click()
    const demoGraph3d = demoPage.getByTestId('editor-graph-map')
    await demoGraph3d.waitFor({ state: 'visible', timeout: 10_000 })
    expect(['webgl2', 'canvas2d']).toContain(await demoGraph3d.getAttribute('data-graph3d-mode'))
    expect(Number(await demoGraph3d.getAttribute('data-graph3d-total-nodes'))).toBeGreaterThan(0)
    await demoPage
      .getByTestId('editor-graph-focus-glow')
      .waitFor({ state: 'attached', timeout: 5000 })
    await demoPage
      .getByTestId('editor-panel-transition')
      .waitFor({ state: 'attached', timeout: 5000 })
    const inspectorAside = demoPage.getByTestId('editor-graph-inspector')
    await inspectorAside.waitFor({ state: 'visible', timeout: 5000 })
    const inspectorText = (await inspectorAside.textContent()) ?? ''
    expect(inspectorText).toContain('Open in editor')

    expect(demoConsoleErrors).toEqual([])

    // ─────────────────────────────────────────────────────────────────────
    // Case B: Fresh console-created preset project (`orders-admin`)
    // ─────────────────────────────────────────────────────────────────────
    const wsRes = await catalogCmd(
      stack.serviceUrl,
      `/t/${userTenant!.id}/cmd/org.createWorkspace`,
      { idempotencyKey: 'ws-main-1', id: 'main', title: 'Main Workspace' },
      authedConsoleHeaders
    )
    expect([200, 409]).toContain(wsRes.status)

    const createProjRes = await catalogCmd(
      stack.serviceUrl,
      `/t/${userTenant!.id}/w/main/cmd/org.createProject`,
      {
        idempotencyKey: 'proj-orders-1',
        id: 'orders-admin',
        title: 'Orders Admin',
        preset: 'nova-zinc'
      },
      authedConsoleHeaders
    )
    expect(createProjRes.status).toBe(200)

    const userTicketRes = await catalogCmd(
      stack.serviceUrl,
      `/t/${userTenant!.id}/w/main/cmd/editor.launch`,
      { project: 'orders-admin' },
      authedConsoleHeaders
    )
    expect(userTicketRes.status).toBe(200)
    const userTicket = extractLaunchTicket(userTicketRes.body)

    const userContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    cleanups.push(() => userContext.close())
    const userPage = await userContext.newPage()
    const userConsoleErrors: string[] = []
    userPage.on('pageerror', (err) => userConsoleErrors.push(err.message))

    await openEditorWithTicket(userPage, stack.editorOrigin, userTicket!)

    await userPage.waitForFunction(
      () => {
        const text = document.body.innerText
        return !text.includes('No nodes loaded') && text.length > 100
      },
      { timeout: 25_000 }
    )

    /** Verify `/__part/state` reports zero errors, writable (`readOnly: false`), and starter page. */
    const userState = await userPage.evaluate(async () => {
      const res = await fetch('/__part/state')
      return (await res.json()) as {
        readonly error?: string
        readonly readOnly?: boolean
        readonly pages?: readonly {
          readonly id: string
          readonly root: {
            readonly id: string
            readonly children?: readonly { readonly id: string }[]
          }
        }[]
      }
    })
    expect(userState.error).toBeUndefined()
    expect(userState.readOnly).toBe(false)
    expect((userState.pages ?? []).length).toBeGreaterThanOrEqual(1)

    const userBodyText = await userPage.evaluate(() => document.body.innerText)
    expect(userBodyText).not.toContain('undefined is not an object')
    expect(userBodyText).not.toContain('No nodes loaded')

    /** Verify preview iframe renders the live starter HeroCard with project title. */
    const userIframeHandle = await userPage.waitForSelector('iframe', { timeout: 15_000 })
    const userFrame = await userIframeHandle.contentFrame()
    expect(userFrame).not.toBeNull()
    await userFrame!.waitForFunction(
      () => {
        const root = document.getElementById('app')
        return root !== null && root.innerText.includes('Orders Admin')
      },
      { timeout: 25_000 }
    )
    const initialPreviewText = await userFrame!.evaluate(() => document.body.innerText)
    expect(initialPreviewText).not.toContain('Project preview not running')
    expect(initialPreviewText).not.toContain('Partom Devtools')
    expect(await userFrame!.locator('[data-testid="partom-devtools-toggle"]').count()).toBe(0)
    expect(initialPreviewText).toContain('Orders Admin')

    /**
     * Find the first always-shown starter node carrying a string `title` or `text` prop, edit it
     * via `/__part/edit`, and verify persistence + live preview update. Nodes with a `when`
     * condition, such as the empty-search notice, may stay hidden, so the search skips them.
     */
    const homePage =
      userState.pages!.find((p) => p.id === 'home' || (p as { route?: string }).route === '/') ??
      userState.pages![0]!
    const pageId = homePage.id
    type IStarterNode = {
      readonly id: string
      readonly props?: Readonly<Record<string, unknown>>
      readonly when?: unknown
      readonly children?: readonly IStarterNode[]
    }
    const queue: IStarterNode[] = [homePage.root as unknown as IStarterNode]
    let targetNodeId = queue[0]!.id
    let targetPropName: 'title' | 'text' = 'title'
    while (queue.length > 0) {
      const cur = queue.shift()!
      if (cur.when !== undefined) continue
      if (cur.props?.title !== undefined) {
        targetNodeId = cur.id
        targetPropName = 'title'
        break
      }
      if (cur.props?.text !== undefined) {
        targetNodeId = cur.id
        targetPropName = 'text'
        break
      }
      if (Array.isArray(cur.children)) queue.push(...cur.children)
    }
    const editResult = await userPage.evaluate(
      async ({ pId, nId, propName }) => {
        const res = await fetch('/__part/edit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            command: 'set-prop',
            payload: { page: pId, nodeId: nId, name: propName, value: 'Orders Admin Updated' }
          })
        })
        return {
          status: res.status,
          body: (await res.json()) as { readonly ok?: boolean; readonly rev?: number }
        }
      },
      { pId: pageId, nId: targetNodeId, propName: targetPropName }
    )
    expect(editResult.status).toBe(200)
    expect(editResult.body.ok).toBe(true)
    expect(typeof editResult.body.rev).toBe('number')

    /** Reload preview iframe and confirm updated prop is rendered from the persisted catalog tree. */
    await userFrame!.goto(`${stack.editorOrigin}/__preview/`, { waitUntil: 'networkidle' })
    await userFrame!.waitForFunction(
      () => {
        const root = document.getElementById('app')
        return root !== null && root.innerText.includes('Orders Admin Updated')
      },
      { timeout: 15_000 }
    )

    /** Verify Data tab renders live Project Integrations + derived package.json from catalog. */
    await userPage.getByRole('tab', { name: /Data|数据/ }).click()
    await userPage
      .getByTestId('editor-integrations-section')
      .waitFor({ state: 'visible', timeout: 10_000 })
    const derivedPkgText = await userPage.getByTestId('editor-derived-package-json').textContent()
    expect(derivedPkgText ?? '').toContain('react')

    expect(userConsoleErrors).toEqual([])
  }, 120_000)
})
