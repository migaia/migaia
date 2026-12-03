/**
 * Real-Chromium acceptance for `EditorServer` in server mode (NO `--dev-server`): proves that
 * console-launched projects materialize from the catalog tree, populate the outline and live styled
 * preview without waiting for a production build, persist edits back to `PUT /t/:t/w/:w/p/:p/tree`,
 * and enforce read-only mode on Demo projects.
 */
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Cleanup callbacks disposed after each test. */
const cleanups: (() => Promise<void> | void)[] = []

/** Shared headless Chromium browser reused across test cases. */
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

/** Computes lowercase hex SHA-256 of UTF-8 text. */
function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** Minimal valid Tianshu starter project files stored in the stub catalog tree. */
function buildStarterFiles(): Map<string, string> {
  return new Map<string, string>([
    ['part.config.ts', `export default { name: 'orders-admin' }\n`],
    [
      'parts/box/index.tsx',
      `import type { ReactNode } from 'react'\nimport { definePart, type IRootProps } from '@migaia/part-host'\nexport default definePart({ component: 'Box', container: true, props: {} })\nexport function Box(props: { readonly children?: ReactNode } & IRootProps) { return <section {...(props.attrs as object)} style={props.style} className="p-6">{props.children}</section> }\n`
    ],
    [
      'parts/hero-btn/index.tsx',
      `import { definePart, type IRootProps } from '@migaia/part-host'\nexport default definePart({ component: 'HeroBtn', props: { label: 'string' } })\nexport function HeroBtn(props: { readonly label?: string } & IRootProps) { return <button {...(props.attrs as object)} style={props.style} type="button" data-testid="preview-hero-btn" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">{props.label ?? 'Action'}</button> }\n`
    ],
    [
      'pages/home.json',
      JSON.stringify(
        {
          id: 'home',
          route: '/',
          title: 'Orders Admin',
          root: {
            id: 'home-root',
            part: 'box',
            children: [
              {
                id: 'hero-cta',
                part: 'hero-btn',
                props: { label: 'Create Order' }
              }
            ]
          }
        },
        null,
        2
      )
    ]
  ])
}

/** Reads full UTF-8 request body. */
function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

/** Starts a stub catalog server exposing tree read/blob/push, auth, org.listProjects, and commands. */
async function startCatalogTreeServer(options: { readonly readOnly: boolean }): Promise<{
  readonly url: string
  readonly pushedUpdates: Array<{ readonly path: string; readonly content: string }>
}> {
  const files = buildStarterFiles()
  let rev = 1
  const pushedUpdates: Array<{ readonly path: string; readonly content: string }> = []

  const srv = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '/'
    if (url === '/cmd/editor.redeem') {
      res.writeHead(200, {
        'content-type': 'application/json',
        'part-session-set': 'sess-tree-1',
        'part-session-max-age': '3600'
      })
      res.end(
        JSON.stringify({
          ok: true,
          output: {
            tenant: 't-raw-tenant-1234',
            workspace: 'shop',
            project: 'orders-admin',
            access: options.readOnly ? 'read' : 'write'
          }
        })
      )
      return
    }
    if (url === '/cmd/auth.me') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          ok: true,
          output: {
            user: { id: 'u1', displayName: 'Alice' },
            editor: {
              tenant: 't-raw-tenant-1234',
              workspace: 'shop',
              project: 'orders-admin',
              access: options.readOnly ? 'read' : 'write'
            }
          }
        })
      )
      return
    }
    if (url.endsWith('/cmd/org.listProjects')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          ok: true,
          output: { projects: [{ id: 'orders-admin', name: 'Orders Admin' }] }
        })
      )
      return
    }
    if (url.endsWith('/commands')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          commands: options.readOnly
            ? [{ name: 'org.listProjects' }]
            : [{ name: 'org.listProjects' }, { name: 'draft.save' }, { name: 'build.trigger' }]
        })
      )
      return
    }
    if (url.endsWith('/tree') && req.method === 'GET') {
      const entries = [...files.entries()].map(([path, content]) => ({
        path,
        hash: sha256Text(content),
        size: Buffer.byteLength(content, 'utf8')
      }))
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ rev, files: entries, deleted: [] }))
      return
    }
    if (url.includes('/tree/blobs/') && req.method === 'GET') {
      const hash = url.split('/tree/blobs/')[1] ?? ''
      for (const content of files.values()) {
        if (sha256Text(content) === hash) {
          res.writeHead(200, { 'content-type': 'application/octet-stream' })
          res.end(Buffer.from(content, 'utf8'))
          return
        }
      }
      res.writeHead(404)
      res.end()
      return
    }
    if (url.endsWith('/tree') && req.method === 'PUT') {
      if (options.readOnly) {
        res.writeHead(403, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: { code: 'AUTH_FORBIDDEN' } }))
        return
      }
      const body = JSON.parse(await readBody(req)) as {
        readonly base: number
        readonly changes: readonly { readonly path: string; readonly content: string }[]
      }
      rev = body.base + 1
      for (const ch of body.changes) {
        files.set(ch.path, ch.content)
        pushedUpdates.push(ch)
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          ok: true,
          output: { rev, changed: body.changes.map((c) => c.path), deleted: [] }
        })
      )
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, output: { url: null } }))
  })

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()))
  const addr = srv.address()
  const port = typeof addr === 'object' && addr !== null ? addr.port : 0
  cleanups.push(() => new Promise<void>((resolve) => srv.close(() => resolve())))
  return { url: `http://127.0.0.1:${port}`, pushedUpdates }
}

/** Starts an `EditorServer` without `--dev-server` bound to its assigned loopback origin. */
async function startServerModeEditor(catalogUrl: string): Promise<string> {
  const probe = new EditorServer({
    service: catalogUrl,
    editorOrigin: 'http://127.0.0.1:0',
    appClient: 'test-tree-client'
  })
  const probeUrl = await probe.start(0)
  const editorOrigin = new URL(probeUrl).origin
  const port = Number(new URL(probeUrl).port)
  await probe.stop()

  const server = new EditorServer({
    service: catalogUrl,
    editorOrigin,
    appClient: 'test-tree-client'
  })
  const url = await server.start(port)
  cleanups.push(() => server.stop())
  return url
}

describe('EditorServer catalog tree mode (editable & read-only)', () => {
  it('materializes editable catalog project without --dev-server, renders live preview, and persists edits to PUT /tree', async () => {
    const catalog = await startCatalogTreeServer({ readOnly: false })
    const editorUrl = await startServerModeEditor(catalog.url)

    const browser = await getBrowser()
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()

    await page.goto(`${editorUrl}launch#ticket=tree-ticket-1`, { waitUntil: 'domcontentloaded' })
    await page
      .getByTestId('target-switch')
      .filter({ hasText: 'Orders Admin' })
      .waitFor({ state: 'visible', timeout: 25000 })

    /** Top bar shows human display title (never raw tenant id `t-raw-tenant-1234`). */
    const crumb = (await page.getByTestId('target-switch').textContent()) ?? ''
    expect(crumb).toBe('Orders Admin')
    expect(crumb).not.toContain('t-raw-tenant-1234')

    /** Outline lists real project nodes (`home-root`, `hero-cta`), never "No nodes loaded". */
    const bodyText = (await page.locator('body').textContent()) ?? ''
    expect(bodyText).toContain('home-root')
    expect(bodyText).toContain('hero-cta')
    expect(bodyText).not.toContain('No nodes loaded')

    /**
     * Live preview iframe renders the real bundled project page without waiting for a production
     * build.
     */
    const frame = page.frameLocator('iframe[title="Live preview"]')
    await frame.getByTestId('preview-hero-btn').waitFor({ state: 'visible', timeout: 15000 })
    expect(await frame.getByTestId('preview-hero-btn').textContent()).toBe('Create Order')

    /**
     * Editing a text prop in Inspect commits via `set-i18n-text`, pushing both the project message
     * catalog (with `'Place Order'`) and `pages/home.json` (with `{ "$t": ... }`) via `PUT /tree`.
     */
    const labelInput = page
      .locator('[data-testid="inspector-section-content"] [data-testid="text-i18n-en"]')
      .first()
    await labelInput.fill('Place Order')
    await labelInput.press('Enter')
    await page.waitForFunction(
      () =>
        document.querySelector('[data-write-phase]')?.getAttribute('data-write-phase') === 'saved',
      { timeout: 10000 }
    )
    expect(catalog.pushedUpdates.length).toBeGreaterThanOrEqual(2)
    const pushedPage = catalog.pushedUpdates.find((u) => u.path === 'pages/home.json')
    const pushedMsg = catalog.pushedUpdates.find((u) => u.path.startsWith('messages/'))
    expect(pushedPage?.content).toContain('"$t"')
    expect(pushedMsg?.content).toContain('Place Order')
    await page.waitForFunction(
      () => {
        const iframe = document.querySelector<HTMLIFrameElement>('iframe[title="Live preview"]')
        return (
          iframe?.contentDocument
            ?.querySelector('[data-testid="preview-hero-btn"]')
            ?.textContent?.trim() === 'Place Order'
        )
      },
      undefined,
      { timeout: 10000 }
    )
  }, 45000)

  it('opens read-only Demo project with outline + live preview, read-only indicator, and rejects writes with 403', async () => {
    const catalog = await startCatalogTreeServer({ readOnly: true })
    const editorUrl = await startServerModeEditor(catalog.url)

    const browser = await getBrowser()
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()

    await page.goto(`${editorUrl}launch#ticket=tree-ticket-ro`, { waitUntil: 'domcontentloaded' })
    await page.getByTestId('editor-readonly-badge').waitFor({ state: 'visible', timeout: 20000 })
    await page.getByTestId('editor-readonly-banner').waitFor({ state: 'visible', timeout: 5000 })

    /** Live preview and outline still populate in read-only mode. */
    const frame = page.frameLocator('iframe[title="Live preview"]')
    await frame.getByTestId('preview-hero-btn').waitFor({ state: 'visible', timeout: 15000 })

    /** Direct write attempt against read-only workspace is rejected with 403. */
    const writeStatus = await page.evaluate(async () => {
      const r = await fetch('/__part/page/home', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}'
      })
      return r.status
    })
    expect(writeStatus).toBe(403)
    expect(catalog.pushedUpdates).toHaveLength(0)
  }, 45000)
})
