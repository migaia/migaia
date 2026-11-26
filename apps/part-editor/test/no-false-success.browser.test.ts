/**
 * No-false-success real-Chromium test for `apps/part-editor`: Forces mutating editor endpoints
 * (`POST /__part/page/:id`, `POST /__part/store/:id`, `POST /__part/agent/focus`) to fail with HTTP
 * 401 / 500 and asserts:
 *
 * - Error state is surfaced visibly;
 * - Zero false "Saved" / "已同步" success state appears;
 * - Reloading reflects server truth with zero optimistic leftovers.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Cleanup callbacks disposed after each test case. */
const cleanups: (() => Promise<void> | void)[] = []

/** Shared headless Chromium browser instance. */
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

/** Starts an HTTP server on an ephemeral loopback port and registers cleanup. */
async function startStubServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void
): Promise<string> {
  const srv = createServer(handler)
  await new Promise<void>((resolveListen) => {
    srv.listen(0, '127.0.0.1', () => resolveListen())
  })
  const addr = srv.address()
  const port = typeof addr === 'object' && addr !== null ? addr.port : 0
  cleanups.push(
    () =>
      new Promise<void>((resolveClose) => {
        srv.close(() => resolveClose())
      })
  )
  return `http://127.0.0.1:${port}`
}

/** Minimal authenticated stub catalog server. */
function handleCatalog(req: IncomingMessage, res: ServerResponse): void {
  const url = req.url ?? '/'
  if (url === '/cmd/editor.redeem') {
    res.writeHead(200, {
      'content-type': 'application/json',
      'part-session-set': 'sess-nfs-1',
      'part-session-max-age': '3600'
    })
    res.end(
      JSON.stringify({
        ok: true,
        output: { tenant: 'acme', workspace: 'prod', project: 'demo-app' }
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
          user: { id: 'u1', displayName: 'Operator' },
          editor: { tenant: 'acme', workspace: 'prod', project: 'demo-app' }
        }
      })
    )
    return
  }
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: true, output: { url: null } }))
}

/** Stub dev server where reads succeed but EVERY mutating POST returns 500 or 401. */
function handleFailingMutateDevServer(req: IncomingMessage, res: ServerResponse): void {
  const url = req.url ?? '/'
  if (req.method === 'POST') {
    const status = url.includes('/agent/focus') ? 401 : 500
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: `forced failure ${status}` }))
    return
  }
  if (url.startsWith('/__part/projects')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        defaultProject: 'acme/demo-app',
        projects: [
          {
            id: 'acme/demo-app',
            org: 'acme',
            project: 'demo-app',
            title: 'Demo App',
            isStudio: false,
            previewUrl: '/'
          }
        ]
      })
    )
    return
  }
  if (url.startsWith('/__part/state')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        project: 'acme/demo-app',
        previewUrl: '/',
        graph: {
          nodes: [
            { key: 'store:orders', kind: 'store', id: 'orders', path: 'stores/orders.ts' },
            { key: 'node:home/cta-1', kind: 'node', id: 'cta-1', path: 'pages/home.json' }
          ],
          edges: []
        },
        pages: [
          {
            id: 'home',
            root: {
              id: 'page-root',
              part: 'box',
              children: [{ id: 'cta-1', part: 'action-btn', props: { label: 'Original' } }]
            }
          }
        ],
        units: [
          {
            kind: 'part',
            id: 'box',
            path: 'parts/box/index.tsx',
            config: { container: true, props: {} }
          },
          {
            kind: 'part',
            id: 'action-btn',
            path: 'parts/action-btn/index.tsx',
            config: { props: { label: 'string' } }
          }
        ],
        storeShapes: { orders: ['status'] }
      })
    )
    return
  }
  if (url.startsWith('/__part/node-code')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ metadata: { id: 'cta-1' }, code: '<ActionBtn />' }))
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end('<!doctype html><html><body><div data-node="cta-1">Original</div></body></html>')
}

describe('apps/part-editor no-false-success acceptance', () => {
  it('surfaces error state with zero false Saved toast when page write and store write fail', async () => {
    const devUrl = await startStubServer(handleFailingMutateDevServer)
    const catalogUrl = await startStubServer(handleCatalog)
    const probe = new EditorServer({
      service: catalogUrl,
      editorOrigin: 'http://127.0.0.1:0',
      appClient: 'test-nfs-client',
      devServer: devUrl
    })
    const probeUrl = await probe.start(0)
    const editorOrigin = new URL(probeUrl).origin
    const editorPort = Number(new URL(probeUrl).port)
    await probe.stop()

    const editorServer = new EditorServer({
      service: catalogUrl,
      editorOrigin,
      appClient: 'test-nfs-client',
      devServer: devUrl
    })
    const editorUrl = await editorServer.start(editorPort)
    cleanups.push(() => editorServer.stop())

    const browser = await getBrowser()
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()

    await page.goto(`${editorUrl}launch#ticket=nfs-ticket-1`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="target-switch"]', { timeout: 15000 })

    /** Trigger a node duplicate (calls POST /__part/page/home which returns 500). */
    await page.getByTestId('btn-node-copy').click()
    await page.waitForTimeout(350)

    /** Header status badge must surface error state and NEVER report Saved/已同步. */
    const headerText = (await page.locator('header').textContent()) ?? ''
    expect(headerText).not.toContain('Saved')
    expect(headerText).not.toContain('已同步')
    expect(headerText.toLowerCase()).toMatch(/error|失败|500/)

    /** Trigger store creation (calls POST /__part/store/bad-store which returns 500). */
    await page.getByRole('tab', { name: /Data|数据/ }).click()
    const newStoreInput = page.locator('aside input').last()
    await newStoreInput.fill('bad-store')
    await page.getByRole('button', { name: /\+ Store|\+ 新建仓库/ }).click()
    await page.waitForTimeout(250)
    const dataText = (await page.locator('aside').last().textContent()) ?? ''
    expect(dataText).toMatch(/forced failure 500|error|失败/i)

    /** Reloading restores server truth (`cta-1` only, zero optimistic duplicate leftover). */
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('[data-outline-node="cta-1"]', { timeout: 10000 })
    expect(await page.locator('[data-outline-node^="cta-1-"]').count()).toBe(0)
  }, 30000)
})
