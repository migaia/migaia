/**
 * Live browser end-to-end test for the launched `apps/part-editor` editing loop: launches the
 * editor via a real console `editor.launch` ticket, connects it to a live Vite `partCodegen` dev
 * server, drags a part from the Parts panel onto the canvas, edits one prop, one aria attribute,
 * and one event-chain step in the Inspect panel, and verifies live preview updates and on-disk
 * `pages/home.json` persistence with no save action.
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectProjectMessageTables, scanProject } from '@migaia/part-host'
import { partCodegen } from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { chromium, type Page } from 'playwright'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleServer } from '../src/server.ts'

/** Repository workspace root resolved from this test file. */
const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

/** Entry script of `apps/part-service`. */
const CATALOG_MAIN = resolve(REPO_ROOT, 'apps/part-service/src/main.ts')

/** Entry script of `apps/part-editor`. */
const EDITOR_MAIN = resolve(REPO_ROOT, 'apps/part-editor/src/main.ts')

/** Node require rooted at the workspace root to load Vite without adding extra deps. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Node require rooted at `@migaia/part-plugin-react` to resolve workspace React copies. */
const reactRequire = createRequire(join(REPO_ROOT, 'packages/part-plugin-react/package.json'))

/** Running servers, child processes, and temporary directories cleaned up after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** Handle for the live multi-process editor stack started per test. */
type ILiveEditorStack = {
  readonly consoleUrl: string
  readonly editorUrl: string
  readonly pageJsonPath: string
}

/** Minimal persisted page JSON shape inspected on disk. */
type IPersistedPage = {
  readonly id: string
  readonly root: IPersistedNode
}

/** Minimal persisted node JSON shape inspected on disk. */
type IPersistedNode = {
  readonly id: string
  readonly part: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly on?: Readonly<
    Record<string, { readonly steps: readonly Readonly<Record<string, unknown>>[] }>
  >
  readonly children?: readonly IPersistedNode[]
}

/** Minimal Vite dev server handle returned by `vite.createServer`. */
type IViteServer = {
  listen(port?: number): Promise<void>
  close(): Promise<void>
}

/** Reserves an ephemeral free TCP port on `127.0.0.1`. */
function pickFreePort(): number {
  /** Temporary loopback server used solely to discover an unused port. */
  const probe = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => new Response(null)
  })
  /** Assigned ephemeral port. */
  const port = probe.port as number
  probe.stop(true)
  return port
}

/** Writes a UTF-8 file inside `root`, creating parent directories automatically. */
function writeProjectFile(root: string, rel: string, content: string): void {
  /** Target absolute path. */
  const full = join(root, rel)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content, 'utf8')
}

/** Builds ordered Vite resolve aliases for temp-dir projects referencing workspace packages. */
function buildViteAliases(): readonly { readonly find: string; readonly replacement: string }[] {
  /** Resolved `react` package directory. */
  const reactDir = dirname(reactRequire.resolve('react/package.json'))
  /** Resolved `react-dom` package directory. */
  const reactDomDir = dirname(reactRequire.resolve('react-dom/package.json'))
  return [
    { find: 'react/jsx-dev-runtime', replacement: join(reactDir, 'jsx-dev-runtime.js') },
    { find: 'react/jsx-runtime', replacement: join(reactDir, 'jsx-runtime.js') },
    { find: 'react-dom/client', replacement: join(reactDomDir, 'client.js') },
    { find: 'react-dom', replacement: join(reactDomDir, 'index.js') },
    { find: 'react', replacement: join(reactDir, 'index.js') },
    {
      find: '@migaia/part-host',
      replacement: join(REPO_ROOT, 'packages/part-host/dist/define.js')
    },
    {
      find: '@migaia/part-runtime/shell',
      replacement: join(REPO_ROOT, 'packages/part-runtime/dist/shell/index.js')
    },
    {
      find: '@migaia/part-runtime',
      replacement: join(REPO_ROOT, 'packages/part-runtime/dist/index.js')
    },
    {
      find: '@migaia/part-plugin-dom',
      replacement: join(REPO_ROOT, 'packages/part-plugin-dom/dist/index.js')
    },
    {
      find: '@migaia/part-plugin-react/runtime',
      replacement: join(REPO_ROOT, 'packages/part-plugin-react/dist/runtime/index.js')
    },
    {
      find: '@migaia/part-plugin-react/shell',
      replacement: join(REPO_ROOT, 'packages/part-plugin-react/dist/shell/index.js')
    }
  ]
}

/** Seeds a minimal live-editable project with container, button, status badge, store, and effect. */
function seedEditableProject(tempRoot: string): {
  readonly projectsRoot: string
  readonly outDir: string
  readonly pageJsonPath: string
} {
  /** Directory containing `<org>/<project>` roots for `partCodegen`. */
  const projectsRoot = join(tempRoot, 'projects')
  /** Codegen output root consumed by the Vite preview entry. */
  const outDir = join(tempRoot, 'gen')
  /** Single demo project root. */
  const projectRoot = join(projectsRoot, 'acme', 'demo-app')

  writeProjectFile(
    projectRoot,
    'part.project.json',
    `${JSON.stringify({ org: 'acme', project: 'demo-app', title: 'Demo App' }, null, 2)}\n`
  )
  writeProjectFile(
    projectRoot,
    'parts/box.tsx',
    `import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

export function Box(props: { readonly title?: string; readonly children?: ReactNode } & IRootProps) {
  return (
    <section
      {...(props.attrs as object)}
      style={{ padding: '24px', minHeight: '240px', display: 'flex', flexDirection: 'column', gap: '12px', fontFamily: 'system-ui, sans-serif', ...props.style }}
    >
      <h2 style={{ margin: 0, fontSize: '18px' }}>{props.title ?? 'Workspace'}</h2>
      {props.children}
    </section>
  )
}

export default definePart({
  component: 'Box',
  container: true,
  props: { title: { type: 'string', default: 'Workspace' } },
  events: []
})
`
  )
  writeProjectFile(
    projectRoot,
    'parts/status-badge.tsx',
    `import { definePart, type IRootProps } from '@migaia/part-host'

export function StatusBadge(props: { readonly text?: string } & IRootProps) {
  return (
    <div
      {...(props.attrs as object)}
      style={{ padding: '6px 10px', borderRadius: '6px', background: '#f1f5f9', width: 'fit-content', fontSize: '13px', ...props.style }}
    >
      {props.text ?? ''}
    </div>
  )
}

export default definePart({
  component: 'StatusBadge',
  props: { text: { type: 'string', default: 'idle' } },
  events: []
})
`
  )
  writeProjectFile(
    projectRoot,
    'parts/action-btn.tsx',
    `import { definePart, type IRootProps } from '@migaia/part-host'

export function ActionBtn(
  props: { readonly label?: string; readonly onClick?: (detail: string) => void } & IRootProps
) {
  return (
    <button
      type="button"
      {...(props.attrs as object)}
      style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #0f172a', background: '#0f172a', color: '#ffffff', width: 'fit-content', cursor: 'pointer', ...props.style }}
      onClick={() => props.onClick?.('fired')}
    >
      {props.label ?? 'Click me'}
    </button>
  )
}

export default definePart({
  component: 'ActionBtn',
  props: { label: { type: 'string', default: 'Click me' } },
  events: ['click']
})
`
  )
  writeProjectFile(
    projectRoot,
    'stores/demo.ts',
    `import { defineStore } from '@migaia/part-host'

export const initial = { status: 'idle', clicks: 0 }

export default defineStore({ initial: 'initial', scope: 'app' })
`
  )
  writeProjectFile(
    projectRoot,
    'effects/mark-triggered.ts',
    `import { defineEffect, type IEffectContext } from '@migaia/part-host'

export async function markTriggered(ctx: IEffectContext): Promise<void> {
  ctx.stores.demo.update((current: { readonly status: string; readonly clicks: number }) => ({
    status: 'triggered',
    clicks: current.clicks + 1
  }))
}

export default defineEffect({
  run: 'markTriggered',
  writes: ['demo']
})
`
  )
  writeProjectFile(
    projectRoot,
    'pages/home.json',
    `${JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: {
          id: 'root',
          part: 'box',
          props: { title: 'Live Preview Workspace' },
          children: [
            {
              id: 'status-label',
              part: 'status-badge',
              bind: { text: { store: 'demo', select: 'status' } }
            }
          ]
        }
      },
      null,
      2
    )}\n`
  )
  writeProjectFile(
    tempRoot,
    'index.html',
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Live Preview</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`
  )
  writeProjectFile(
    tempRoot,
    'src/main.tsx',
    `import { createRoot } from 'react-dom/client'
import { App } from '../gen/acme/demo-app/app.tsx'

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<App />)
`
  )

  return {
    projectsRoot,
    outDir,
    pageJsonPath: join(projectRoot, 'pages', 'home.json')
  }
}

/** Spawns a JSON-line HTTP server child process and resolves its `{ url }` once ready. */
function startJsonLineServer(
  label: string,
  args: readonly string[],
  env?: Readonly<Record<string, string | undefined>>
): Promise<string> {
  /** Deferred startup promise resolved with the server URL. */
  const deferred = Promise.withResolvers<string>()
  /** Spawned server child process. */
  const child = spawn(process.execPath, [...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: env === undefined ? process.env : { ...process.env, ...env }
  })
  /** Accumulated stdout buffer until the `{ url }` line arrives. */
  let stdoutBuffer = ''
  /** Accumulated stderr diagnostics for startup failures. */
  let stderrBuffer = ''
  /** Whether startup already settled. */
  let settled = false

  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    if (settled) return
    stdoutBuffer += chunk
    const newline = stdoutBuffer.indexOf('\n')
    if (newline === -1) return
    settled = true
    const parsed = JSON.parse(stdoutBuffer.slice(0, newline).trim()) as { readonly url: string }
    deferred.resolve(parsed.url.replace(/\/$/, ''))
  })
  child.stderr?.on('data', (chunk: string) => {
    stderrBuffer += chunk
  })
  child.on('exit', (code) => {
    if (!settled) {
      settled = true
      deferred.reject(new Error(`${label} exited early (${String(code)}): ${stderrBuffer}`))
    }
  })
  cleanups.push(() => {
    child.kill('SIGTERM')
  })
  return deferred.promise
}

/** Creates an app client credential via `part-service app-client create`. */
function createAppClient(dataDir: string, app: 'console' | 'editor'): string {
  /** CLI result creating the credential. */
  const result = spawnSync(
    process.execPath,
    [CATALOG_MAIN, 'app-client', 'create', '--data', dataDir, '--app', app],
    { encoding: 'utf8' }
  )
  expect(result.status).toBe(0)
  /** Issued credential string. */
  const credential = result.stdout.trim()
  expect(credential.length).toBeGreaterThan(0)
  return credential
}

/** Starts Vite `partCodegen`, `part-service`, `ConsoleServer`, and `part-editor` together. */
async function startLiveEditorStack(): Promise<ILiveEditorStack> {
  /** Temporary directory for catalog SQLite data. */
  const dataDir = mkdtempSync(join(tmpdir(), 'part-editor-live-catalog-'))
  /** Temporary directory for the editable Vite project. */
  const projectWorkspace = mkdtempSync(join(tmpdir(), 'part-editor-live-project-'))
  cleanups.push(() => {
    rmSync(dataDir, { recursive: true, force: true })
    rmSync(projectWorkspace, { recursive: true, force: true })
  })

  /** Seeded project paths. */
  const seeded = seedEditableProject(projectWorkspace)
  /** Ephemeral port assigned to Vite. */
  const vitePort = pickFreePort()
  /** Ephemeral port assigned to `ConsoleServer`. */
  const consolePort = pickFreePort()
  /** Ephemeral port assigned to `EditorServer`. */
  const editorPort = pickFreePort()
  /** Vite dev server URL. */
  const viteUrl = `http://127.0.0.1:${vitePort}`
  /** Console server origin. */
  const consoleOrigin = `http://127.0.0.1:${consolePort}`
  /** Editor server origin. */
  const editorOrigin = `http://127.0.0.1:${editorPort}`

  /** Vite module loaded from workspace root. */
  const viteMod = rootRequire('vite') as {
    createServer(config: Record<string, unknown>): Promise<IViteServer>
  }
  /** Live Vite dev server running `partCodegen` with HMR. */
  const viteServer = await viteMod.createServer({
    root: projectWorkspace,
    configFile: false,
    logLevel: 'silent',
    server: {
      host: '127.0.0.1',
      port: vitePort,
      strictPort: true,
      cors: { origin: editorOrigin },
      hmr: { host: '127.0.0.1', port: vitePort, clientPort: vitePort },
      fs: { allow: [REPO_ROOT, projectWorkspace] }
    },
    resolve: { alias: buildViteAliases() },
    plugins: [
      partCodegen({
        projectsRoot: seeded.projectsRoot,
        outDir: seeded.outDir,
        target: reactTarget,
        defaultProject: 'acme/demo-app'
      })
    ]
  })
  await viteServer.listen(vitePort)
  cleanups.push(() => viteServer.close())

  /** Issued console app client credential. */
  const consoleClient = createAppClient(dataDir, 'console')
  /** Issued editor app client credential. */
  const editorClient = createAppClient(dataDir, 'editor')

  /** Running `part-service` server URL. */
  const catalogUrl = await startJsonLineServer('part-service', [
    CATALOG_MAIN,
    'serve',
    '--data',
    dataDir,
    '--app-origin',
    `console=${consoleOrigin}`,
    '--app-origin',
    `editor=${editorOrigin}`,
    '--dev',
    '--port',
    '0'
  ])

  /** Running `ConsoleServer` instance. */
  const consoleServer = new ConsoleServer({
    service: catalogUrl,
    appClient: consoleClient,
    dev: true
  })
  /** Running console URL. */
  const consoleUrl = (await consoleServer.start(consolePort)).replace(/\/$/, '')
  cleanups.push(() => consoleServer.stop())

  /** Running `apps/part-editor` server proxying Vite `partCodegen`. */
  const editorUrl = await startJsonLineServer(
    'part-editor',
    [
      EDITOR_MAIN,
      'serve',
      '--service',
      catalogUrl,
      '--editor-origin',
      editorOrigin,
      '--dev-server',
      viteUrl,
      '--port',
      String(editorPort)
    ],
    { PART_APP_CLIENT: editorClient }
  )

  return {
    consoleUrl,
    editorUrl,
    pageJsonPath: seeded.pageJsonPath
  }
}

/** Registers a pageerror collector on `page` without nesting callbacks inside tests. */
function collectPageErrors(page: Page, bucket: string[]): void {
  page.on('pageerror', (err) => {
    bucket.push(err.message)
  })
}

/** Issues a same-origin JSON request inside an authenticated browser page. */
async function browserJson(
  page: Page,
  path: string,
  method: 'GET' | 'POST',
  body?: unknown
): Promise<{ readonly status: number; readonly data: Record<string, unknown> }> {
  return page.evaluate(
    async ({ path: reqPath, method: reqMethod, body: reqBody }) => {
      const init: RequestInit =
        reqBody === undefined
          ? { method: reqMethod, credentials: 'same-origin' }
          : {
              method: reqMethod,
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(reqBody)
            }
      const response = await fetch(reqPath, init)
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
      return { status: response.status, data }
    },
    { path, method, body }
  )
}

/** Drags a palette part onto the canvas overlay via HTML5 drag events. */
async function dragPalettePartToCanvas(page: Page, partId: string): Promise<void> {
  await page.evaluate((id) => {
    const item = document.querySelector<HTMLElement>(`[data-palette-part="${id}"]`)
    if (!item) throw new Error(`missing palette item ${id}`)
    const dt = new DataTransfer()
    dt.setData('text/part', id)
    item.dispatchEvent(
      new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })
    )
  }, partId)

  await page.locator('[data-testid="drop-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })

  await page.evaluate((id) => {
    const overlay = document.querySelector<HTMLElement>('[data-testid="drop-overlay"]')
    if (!overlay) throw new Error('missing drop-overlay')
    const rect = overlay.getBoundingClientRect()
    const clientX = Math.round(rect.left + rect.width / 2)
    const clientY = Math.round(rect.top + rect.height / 2)
    const dt = new DataTransfer()
    dt.setData('text/part', id)
    overlay.dispatchEvent(
      new DragEvent('dragover', {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
        dataTransfer: dt
      })
    )
    overlay.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
        dataTransfer: dt
      })
    )
  }, partId)
}

/** Reads and parses `pages/home.json` from disk. */
function readPersistedPage(pageJsonPath: string): IPersistedPage {
  return JSON.parse(readFileSync(pageJsonPath, 'utf8')) as IPersistedPage
}

/** Finds a direct child node by `id` under `page.root`. */
function findChildNode(page: IPersistedPage, id: string): IPersistedNode | undefined {
  for (const child of page.root.children ?? []) {
    if (child.id === id) return child
  }
  return undefined
}

/** Locale the browser context runs in; the preview falls back to it without a `?lang=` override. */
const BROWSER_PREVIEW_LOCALE = 'zh'

/**
 * Reads the persisted catalog value of message `key` in `locale` by scanning the project next to
 * `pages/home.json` (`undefined` until the key exists in that locale).
 */
async function readCatalogValue(
  pageJsonPath: string,
  locale: string,
  key: string | undefined
): Promise<string | undefined> {
  if (key === undefined) return undefined
  /** Freshly scanned project holding the persisted messages units. */
  const project = await scanProject(resolve(dirname(pageJsonPath), '..'), String(Date.now()))
  return collectProjectMessageTables(project).byLocale[locale]?.[key]
}

/** Returns the locale the live preview renders in: its `?lang=` override or the browser locale. */
async function readPreviewLocale(page: Page): Promise<string> {
  /** Preview iframe `src` relative to the editor page. */
  const src = await page.locator('iframe[data-testid="live-preview-iframe"]').getAttribute('src')
  return new URL(src ?? '', page.url()).searchParams.get('lang') ?? BROWSER_PREVIEW_LOCALE
}

/** Extracts the `$t` message key from a persisted prop/aria value, or `undefined` if not bound. */
function readMessageRef(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const key = (value as { readonly $t?: unknown }).$t
  return typeof key === 'string' && key.length > 0 ? key : undefined
}

describe('live editor drag, prop, aria, and event-chain edit flow', () => {
  it('launches part-editor via ticket, drags a part, edits prop/aria/event-chain with live preview sync and disk persistence', async () => {
    /** Running live catalog, console, Vite codegen, and editor servers. */
    const stack = await startLiveEditorStack()
    /** Headless Chromium browser instance. */
    const browser = await chromium.launch({ headless: true })
    cleanups.push(() => browser.close())

    /** Isolated browser context with desktop viewport for full workbench visibility. */
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN'
    })
    /** Active Playwright page. */
    const page = await context.newPage()
    /** Collected uncaught page errors. */
    const pageErrors: string[] = []
    collectPageErrors(page, pageErrors)

    /** Step 1: Sign up in ConsoleServer and obtain a real one-time `editor.launch` ticket. */
    await page.goto(`${stack.consoleUrl}/signup`, { waitUntil: 'networkidle' })
    await page.locator('[data-field-id="signup-email"]').fill('editor-e2e@example.com')
    await page.locator('[data-field-id="signup-display-name"]').fill('Editor Operator')
    await page.locator('[data-field-id="signup-org-name"]').fill('Editor Org')
    await page.getByPlaceholder('请输入密码').fill('editor-pass-12345')
    await page.getByRole('button', { name: '注册' }).click()
    await page.waitForURL((url) => url.pathname.startsWith('/t/'), { timeout: 10_000 })

    /** Authenticated session scope (`auth.me` -> personal tenant id). */
    const me = await browserJson(page, '/api/cmd/auth.me', 'POST', { input: {} })
    expect(me.status).toBe(200)
    const tenantId = decodeURIComponent(new URL(page.url()).pathname.split('/')[2] ?? '')
    expect(tenantId.length).toBeGreaterThan(0)

    /**
     * Create a workspace and project through the real Console UI, then obtain an `editor.launch`
     * ticket.
     */
    await page.locator('[data-testid="tenant-home-primary-btn"]').click()
    await page.getByPlaceholder('例如：商城').fill('Studio Workspace')
    await page.locator('[data-testid="create-workspace-page"] .ts-disclosure-btn').click()
    await page.getByPlaceholder('例如：ws-01').fill('studio')
    await page.locator('[data-testid="create-workspace-submit-btn"]').click()
    await page.getByText('工作空间已创建').first().waitFor({ timeout: 10_000 })

    await page.goto(`${stack.consoleUrl}/t/${encodeURIComponent(tenantId)}/w/studio`, {
      waitUntil: 'networkidle'
    })
    await page.locator('[data-testid="workspace-create-project-btn"]').click()
    await page.getByPlaceholder('例如：会员中心').fill('Demo App')
    await page.getByPlaceholder('例如：app-01').fill('demo-app')
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="wizard-next-btn"]').click()
    await page.locator('[data-testid="create-project-submit-btn"]').click()
    await page.getByText('项目已创建').first().waitFor({ timeout: 10_000 })

    const launchRes = await browserJson(
      page,
      `/api/t/${encodeURIComponent(tenantId)}/w/studio/cmd/editor.launch`,
      'POST',
      { input: { project: 'demo-app' }, idempotencyKey: 'editor-e2e-launch' }
    )
    expect(launchRes.status).toBe(200)
    const launchUrl = (launchRes.data.output as { readonly url: string }).url
    expect(new URL(launchUrl).origin).toBe(stack.editorUrl)
    expect(launchUrl).toContain('ticket=')

    /** Step 2: Navigate to the launched editor URL and confirm live preview iframe boots. */
    await page.goto(launchUrl, { waitUntil: 'domcontentloaded' })
    await page.waitForURL((url) => url.origin === stack.editorUrl && url.pathname.endsWith('/e'), {
      timeout: 15_000
    })
    await page.locator('[data-palette-part="action-btn"]').waitFor({
      state: 'visible',
      timeout: 15_000
    })

    /** Preview iframe locator inside the editor canvas. */
    const previewFrame = page.frameLocator('iframe[data-testid="live-preview-iframe"]')
    await previewFrame.locator('[data-node="status-label"]').waitFor({
      state: 'visible',
      timeout: 15_000
    })
    expect(await previewFrame.locator('[data-node="status-label"]').textContent()).toBe('idle')

    /** Step 3: Drag `action-btn` from Parts panel onto the canvas (no save button). */
    await dragPalettePartToCanvas(page, 'action-btn')

    /** Verify drag persisted immediately to `pages/home.json` on disk. */
    await expect
      .poll(() => findChildNode(readPersistedPage(stack.pageJsonPath), 'action-btn-1')?.part, {
        timeout: 10_000
      })
      .toBe('action-btn')

    /** Newly dropped button inside the live preview iframe. */
    const previewBtn = previewFrame.locator('[data-node="action-btn-1"]')
    await previewBtn.waitFor({ state: 'visible', timeout: 15_000 })
    expect(await previewBtn.textContent()).toBe('Click me')

    /**
     * Step 4: Edit one prop (`label`) via zh/en message inputs and verify live preview + `$t` disk
     * persistence.
     */
    const contentSection = page.locator('[data-testid="inspector-section-content"]')
    const labelZhInput = contentSection.locator('[data-testid="text-i18n-zh"]').first()
    const labelEnInput = contentSection.locator('[data-testid="text-i18n-en"]').first()
    await labelZhInput.waitFor({ state: 'visible', timeout: 10_000 })
    await labelZhInput.fill('运行')
    await labelEnInput.fill('Run Action')
    await labelEnInput.press('Tab')

    /** Typed value per locale; distinct so a locale mix-up cannot pass. */
    const labelValues: Readonly<Record<string, string>> = { zh: '运行', en: 'Run Action' }
    await expect
      .poll(
        () =>
          readMessageRef(
            findChildNode(readPersistedPage(stack.pageJsonPath), 'action-btn-1')?.props?.label
          ),
        { timeout: 10_000 }
      )
      .toBeTruthy()
    /** Message key the label is bound to. */
    const labelKey = readMessageRef(
      findChildNode(readPersistedPage(stack.pageJsonPath), 'action-btn-1')?.props?.label
    )
    await expect
      .poll(() => readCatalogValue(stack.pageJsonPath, 'zh', labelKey), {
        timeout: 10_000,
        message: 'catalog zh value of labelKey'
      })
      .toBe(labelValues.zh)
    await expect
      .poll(() => readCatalogValue(stack.pageJsonPath, 'en', labelKey), {
        timeout: 10_000,
        message: 'catalog en value of labelKey'
      })
      .toBe(labelValues.en)
    /** Locale the live preview renders in. */
    const previewLocale = await readPreviewLocale(page)
    await expect
      .poll(() => previewBtn.textContent(), { timeout: 15_000, message: 'preview label text' })
      .toBe(labelValues[previewLocale])

    /**
     * Step 5: Edit `aria-label` via Accessibility zh/en inputs and verify live preview + `$t` disk
     * persistence.
     */
    const a11ySection = page.locator('[data-testid="inspector-section-accessibility"]')
    const ariaZhInput = a11ySection.locator('[data-testid="aria-label-zh"]')
    const ariaEnInput = a11ySection.locator('[data-testid="aria-label-en"]')
    await ariaZhInput.waitFor({ state: 'visible', timeout: 10_000 })
    await ariaZhInput.fill('触发演示操作')
    await ariaEnInput.fill('Trigger demo action')
    await ariaEnInput.press('Tab')

    /** Typed aria label per locale; distinct so a locale mix-up cannot pass. */
    const ariaValues: Readonly<Record<string, string>> = {
      zh: '触发演示操作',
      en: 'Trigger demo action'
    }
    await expect
      .poll(
        () =>
          readMessageRef(
            findChildNode(readPersistedPage(stack.pageJsonPath), 'action-btn-1')?.aria?.label
          ),
        { timeout: 10_000 }
      )
      .toBeTruthy()
    /** Message key the aria label is bound to. */
    const ariaKey = readMessageRef(
      findChildNode(readPersistedPage(stack.pageJsonPath), 'action-btn-1')?.aria?.label
    )
    await expect
      .poll(() => readCatalogValue(stack.pageJsonPath, 'zh', ariaKey), {
        timeout: 10_000,
        message: 'catalog zh value of ariaKey'
      })
      .toBe(ariaValues.zh)
    await expect
      .poll(() => readCatalogValue(stack.pageJsonPath, 'en', ariaKey), {
        timeout: 10_000,
        message: 'catalog en value of ariaKey'
      })
      .toBe(ariaValues.en)
    /** Live `<button>` rendered inside the dev `[data-node="action-btn-1"]` wrapper. */
    const previewButtonEl = previewBtn.locator('button')
    await expect
      .poll(() => previewButtonEl.getAttribute('aria-label'), {
        timeout: 15_000,
        message: 'preview aria-label'
      })
      .toBe(ariaValues[previewLocale])

    /**
     * Step 6: Add one effect step from the step palette in Inspect panel; the project's only effect
     * (`mark-triggered`) is the default unit of a new effect step.
     */
    const clickChain = page.locator('[data-testid="chain-click"]')
    await clickChain.waitFor({ state: 'visible', timeout: 10_000 })
    await clickChain.locator('[data-testid="step-add"]').click()
    await clickChain.locator('[data-testid="step-palette"] [data-step-type="effect"]').click()

    await expect
      .poll(
        () =>
          findChildNode(readPersistedPage(stack.pageJsonPath), 'action-btn-1')?.on?.click
            ?.steps?.[0]?.effect,
        { timeout: 10_000 }
      )
      .toBe('mark-triggered')

    /** Turn off Select mode so the click reaches the live preview button directly. */
    await page.getByTestId('bar-mode-select').click()
    await page.getByRole('option', { name: /^(交互|Interact) \(/ }).click()
    await page.locator('[data-testid="drop-overlay"]').waitFor({ state: 'hidden', timeout: 5_000 })

    /** Click the button in the live preview iframe once HMR settles to prove the chain executes. */
    await expect
      .poll(
        async () => {
          await previewButtonEl.click()
          return previewFrame.locator('[data-node="status-label"]').textContent()
        },
        { timeout: 15_000, interval: 300 }
      )
      .toBe('triggered')

    /** Optional report screenshot capture outside tracked repo directories. */
    const screenshotPath = process.env.PART_EDITOR_E2E_SCREENSHOT
    if (screenshotPath !== undefined && screenshotPath.length > 0) {
      await page.screenshot({ path: screenshotPath, fullPage: false })
    }

    expect(pageErrors).toEqual([])
  }, 120_000)
})
