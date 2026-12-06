/**
 * Real Chromium test of the order event stream in the production build of `examples/product-admin`
 * against a dev part-service: the orders list follows an advanced order without a page reload, the
 * dashboard feed shows the event, and after the service restarts on the same port the connection
 * goes through `reconnecting` back to `open`, the list shows the newest status, and no event id
 * repeats in the feed.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildProdStaticApp } from '@migaia/part-host'

/** Canonical `examples/product-admin` directory. */
const PRODUCT_ADMIN_DIR = resolve(import.meta.dirname, '..')
/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')
/** Entry of the part-service command line. */
const SERVICE_MAIN = join(REPO_ROOT, 'apps/part-service/src/main.ts')
/** Root require for loading Playwright without extra package deps. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))
/** Address of the back office API the project names; the copy points it at the test service. */
const DEFAULT_ADMIN_API = 'http://127.0.0.1:4100/demo/admin'
/** Project files that name the back office address. */
const ADDRESS_FILES = ['helpers/admin-api.ts', 'pages/products.json']
/** Project folders the copy leaves out. */
const SKIPPED_DIRS = new Set(['node_modules', 'test', '.generated', 'dist'])

/** MIME types of the built files. */
const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8'
}

/** Temp directories removed after the suite. */
const tempDirs: string[] = []

afterAll(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A free loopback port. */
async function freePort(): Promise<number> {
  /** Probe server. */
  const probe = createNetServer()
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done))
  /** Port the system gave. */
  const port = (probe.address() as { port: number }).port
  await new Promise<void>((done) => probe.close(() => done()))
  return port
}

/** Serves `distDir`; unknown paths get `index.html` so client routes load. */
async function startStaticServer(distDir: string): Promise<{ server: Server; origin: string }> {
  /** Static server. */
  const server = createServer((req, res) => {
    /** Requested file. */
    const path = join(distDir, (req.url ?? '/').split('?')[0]?.replace(/^\/+/, '') ?? '')
    /** File to send. */
    const file = existsSync(path) && extname(path) !== '' ? path : join(distDir, 'index.html')
    res.writeHead(200, { 'content-type': MIME_BY_EXT[extname(file)] ?? 'application/octet-stream' })
    res.end(readFileSync(file))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return { server, origin: `http://127.0.0.1:${(server.address() as { port: number }).port}` }
}

/** Starts a dev part-service on `port` over `data`, trusting `origin`; resolves once it serves. */
async function startService(port: number, data: string, origin: string): Promise<ChildProcess> {
  /** Service process. */
  const child = spawn(
    'bun',
    [
      SERVICE_MAIN,
      'serve',
      '--dev',
      '--seed-demo',
      '--data',
      data,
      '--port',
      String(port),
      '--app-origin',
      'console=http://localhost:5176',
      '--allow-origin',
      origin
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )
  await new Promise<void>((done, fail) => {
    child.stdout?.once('data', () => done())
    child.once('exit', (code) => fail(new Error(`part-service exited ${code}`)))
  })
  return child
}

/** Stops `child` with SIGTERM and waits for it to exit. */
async function stopService(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return
  /** Exit of the process. */
  const exited = new Promise((done) => child.once('exit', done))
  child.kill('SIGTERM')
  await exited
}

/** Copy of product-admin whose back office address is `api`, built for production into `dist`. */
async function buildApp(root: string, api: string): Promise<string> {
  /** Project copy, beside a link to the shared ui-lib its config names as `../ui-lib`. */
  const project = join(root, 'product-admin')
  symlinkSync(resolve(PRODUCT_ADMIN_DIR, '../ui-lib'), join(root, 'ui-lib'))
  cpSync(PRODUCT_ADMIN_DIR, project, {
    recursive: true,
    filter: (source) =>
      !SKIPPED_DIRS.has(source.slice(PRODUCT_ADMIN_DIR.length + 1).split('/')[0] ?? '')
  })
  symlinkSync(join(PRODUCT_ADMIN_DIR, 'node_modules'), join(project, 'node_modules'))
  for (const rel of ADDRESS_FILES) {
    /** File naming the address. */
    const file = join(project, rel)
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll(DEFAULT_ADMIN_API, api))
  }
  /** Build output. */
  const dist = join(root, 'dist')
  await buildProdStaticApp({ projectDir: project, outDir: dist })
  return dist
}

/** Orders that can still advance, from the first page the orders list shows. */
async function advanceableOrders(api: string): Promise<string[]> {
  /** First page. */
  const res = await fetch(`${api}/orders?page=1&pageSize=15`)
  /** Orders of the page. */
  const items = ((await res.json()) as { items: { id: string; status: string; locked: boolean }[] })
    .items
  return items.filter((o) => !o.locked && o.status !== 'delivered').map((o) => o.id)
}

/** Advances order `id` and returns its new status. */
async function advance(api: string, id: string): Promise<string> {
  /** Advance answer. */
  const res = await fetch(`${api}/orders/${id}/advance`, { method: 'POST' })
  return ((await res.json()) as { order: { status: string } }).order.status
}

describe('examples/product-admin order event stream in Chromium', () => {
  it('follows advanced orders live and recovers after the service restarts', async () => {
    /** Work directory. */
    const root = mkdtempSync(join(tmpdir(), 'product-admin-events-'))
    tempDirs.push(root)
    /** Service port, kept across the restart. */
    const port = await freePort()
    /** Back office address of the service. */
    const api = `http://127.0.0.1:${port}/demo/admin`
    /** Service data directory, kept across the restart. */
    const data = join(root, 'data')
    /** Built app. */
    const dist = await buildApp(root, api)
    /** Static server of the built app. */
    const site = await startStaticServer(dist)
    /** Running service. */
    let service = await startService(port, data, site.origin)
    /** Chromium. */
    const pw = rootRequire('@playwright/test') as typeof import('@playwright/test')
    const browser = await pw.chromium.launch()
    try {
      /** Preflight of the stream from the app origin. */
      const preflight = await fetch(`${api}/orders/events`, {
        method: 'OPTIONS',
        headers: {
          origin: site.origin,
          'access-control-request-method': 'GET',
          'access-control-request-headers': 'last-event-id'
        }
      })
      /** Allowed headers, lower case. */
      const allowed = (preflight.headers.get('access-control-allow-headers') ?? '')
        .toLowerCase()
        .split(/,\s*/)
      expect(allowed).toContain('last-event-id')
      expect(allowed).not.toContain('*')

      /** Orders page. */
      const orders = await browser.newPage()
      /** Dashboard page. */
      const dashboard = await browser.newPage()
      await orders.goto(`${site.origin}/orders`)
      await dashboard.goto(`${site.origin}/dashboard`)
      for (const page of [orders, dashboard]) {
        await expect
          .poll(
            () =>
              page
                .getByTestId(`${page === orders ? 'orders' : 'dashboard'}-stream-state`)
                .textContent(),
            {
              timeout: 20_000
            }
          )
          .toContain('open')
      }
      await orders.evaluate(() => {
        ;(window as unknown as { __sameDocument?: boolean }).__sameDocument = true
      })

      const [first, second] = await advanceableOrders(api)
      /** New status of the first order. */
      const firstStatus = await advance(api, first as string)
      await expect
        .poll(() => orders.locator(`tr[data-order-id="${first}"]`).textContent(), {
          timeout: 10_000
        })
        .toContain(firstStatus)
      expect(
        await orders.evaluate(
          () => (window as unknown as { __sameDocument?: boolean }).__sameDocument
        )
      ).toBe(true)
      await expect
        .poll(() => dashboard.locator(`[data-order-id="${first}"]`).count(), { timeout: 10_000 })
        .toBeGreaterThan(0)

      await stopService(service)
      await expect
        .poll(() => dashboard.getByTestId('dashboard-stream-state').textContent(), {
          timeout: 10_000
        })
        .toContain('reconnecting')
      service = await startService(port, data, site.origin)
      /** New status of the second order, advanced after the restart. */
      const secondStatus = await advance(api, second as string)
      await expect
        .poll(() => dashboard.getByTestId('dashboard-stream-state').textContent(), {
          timeout: 20_000
        })
        .toContain('open')
      await expect
        .poll(() => orders.locator(`tr[data-order-id="${second}"]`).textContent(), {
          timeout: 20_000
        })
        .toContain(secondStatus)
      /** Event ids in the dashboard feed. */
      const ids = await dashboard
        .locator('[data-event-id]')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-event-id')))
      expect(ids.length).toBeGreaterThan(0)
      expect(new Set(ids).size).toBe(ids.length)
    } finally {
      await browser.close()
      await stopService(service)
      await new Promise<void>((done) => site.server.close(() => done()))
    }
  }, 240_000)
})
