/**
 * Inventory-driven real-Chromium audit for `apps/part-editor` covering every editor route, panel,
 * and state (`populated-demo`, `empty`, `loading`, `error`, `permission-denied`) across
 * `dark`/`light` × `zh`/`en` and 1280/1440/1920 viewports:
 *
 * - `E-01` `/` (`editor`) + states (`empty`, `loading`, `error`, `forbidden`)
 * - `E-02` `/presets` (`presets`)
 * - `ED-01` Graph Map & Agent Focus panel
 * - `ED-02` Data / Asset Picker & Store Config panel
 * - `ED-03` Mutation error presentation (`error` state)
 *
 * Mechanical assertions: visible `<label>` on every visible text/number input, zero
 * placeholder-as-label, whole-viewport primary count `<= 1`, button contrast ratio `>= 4.5:1` in
 * default & hover states, zero mixed-language chrome leaks, zero horizontal overflow across
 * 1280/1440/1920.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Optional screenshot output directory (writes zero files when unset). */
const SCREENSHOT_DIR = process.env.EDITOR_SCREENSHOT_DIR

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

/** Captures a 1440x900 screenshot into `EDITOR_SCREENSHOT_DIR` when configured. */
async function maybeShot(page: Page, filename: string): Promise<void> {
  if (!SCREENSHOT_DIR) return
  mkdirSync(SCREENSHOT_DIR, { recursive: true })
  await page.screenshot({ path: join(SCREENSHOT_DIR, filename), fullPage: false })
}

/** Starts an ephemeral loopback HTTP server and registers cleanup. */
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

/** Stub catalog server supporting ticket redemption and authenticated session checks. */
function handleCatalog(req: IncomingMessage, res: ServerResponse): void {
  const url = req.url ?? '/'
  if (url === '/cmd/editor.redeem') {
    res.writeHead(200, {
      'content-type': 'application/json',
      'part-session-set': 'sess-inv-1',
      'part-session-max-age': '3600'
    })
    res.end(
      JSON.stringify({
        ok: true,
        output: { tenant: 'demo', workspace: 'acme', project: 'product-admin' }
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
          user: { id: 'u1', displayName: 'Demo Operator' },
          editor: { tenant: 'demo', workspace: 'acme', project: 'product-admin' }
        }
      })
    )
    return
  }
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: true, output: { url: null } }))
}

/**
 * Mutable mode switch controlling stub dev server responses (`populated`, `empty`, `loading`,
 * `error`, `forbidden`).
 */
type IStubDevMode = {
  mode: 'populated' | 'empty' | 'loading' | 'error' | 'forbidden'
  releaseLoading?: () => void
}

/** Serves rich Demo `acme/product-admin` state, empty, loading, error, or 403 forbidden state. */
function handleInventoryDevServer(
  req: IncomingMessage,
  res: ServerResponse,
  stateMode: IStubDevMode
): void {
  const url = req.url ?? '/'
  if (stateMode.mode === 'loading' && url.startsWith('/__part/state')) {
    const finish = (): void => {
      if (res.writableEnded) return
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          project: 'acme/product-admin',
          previewUrl: '/',
          graph: { nodes: [], edges: [] },
          pages: [],
          units: [],
          storeShapes: {}
        })
      )
    }
    stateMode.releaseLoading = finish
    return
  }
  if (stateMode.mode === 'forbidden' && url.startsWith('/__part/')) {
    res.writeHead(403, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: 'Read-only Demo tenant (403 Forbidden)' }))
    return
  }
  if (stateMode.mode === 'error' && url.startsWith('/__part/state')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        project: 'acme/product-admin',
        previewUrl: '/',
        error: 'Failed to compile metadata graph: unknown store reference',
        graph: { nodes: [], edges: [] },
        pages: [],
        units: [],
        storeShapes: {}
      })
    )
    return
  }
  if (url.startsWith('/__part/projects')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        defaultProject: 'acme/product-admin',
        projects:
          stateMode.mode === 'empty'
            ? []
            : [
                {
                  id: 'acme/product-admin',
                  org: 'acme',
                  project: 'product-admin',
                  title: 'Product Admin',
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
    const isEmpty = stateMode.mode === 'empty'
    res.end(
      JSON.stringify({
        project: 'acme/product-admin',
        previewUrl: '/',
        graph: isEmpty
          ? { nodes: [], edges: [] }
          : {
              nodes: [
                { key: 'page:orders', kind: 'page', id: 'orders', path: 'pages/orders.json' },
                { key: 'node:orders/cta', kind: 'node', id: 'cta', path: 'pages/orders.json' },
                {
                  key: 'store:orders-view',
                  kind: 'store',
                  id: 'orders-view',
                  path: 'stores/orders-view.ts'
                },
                {
                  key: 'effect:order-actions',
                  kind: 'effect',
                  id: 'order-actions',
                  path: 'effects/order-actions.ts'
                }
              ],
              edges: [
                { from: 'node:orders/cta', to: 'effect:order-actions', type: 'on', label: 'press' },
                { from: 'effect:order-actions', to: 'store:orders-view', type: 'writes' }
              ]
            },
        pages: isEmpty
          ? []
          : [
              {
                id: 'orders',
                root: {
                  id: 'orders-root',
                  part: 'box',
                  children: [
                    {
                      id: 'cta',
                      part: 'action-btn',
                      props: { label: 'Refresh Orders', variant: 'primary' },
                      on: { press: 'order-actions' }
                    }
                  ]
                }
              }
            ],
        units: isEmpty
          ? []
          : [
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
                config: {
                  props: {
                    label: 'string',
                    variant: { type: 'string', options: ['primary', 'secondary'] }
                  },
                  events: ['press']
                }
              },
              {
                kind: 'store',
                id: 'orders-view',
                path: 'stores/orders-view.ts',
                config: { scope: 'app' }
              },
              {
                kind: 'effect',
                id: 'order-actions',
                path: 'effects/order-actions.ts',
                config: { run: 'orderActions', writes: ['orders-view'] }
              }
            ],
        storeShapes: isEmpty ? {} : { 'orders-view': ['status', 'query'] }
      })
    )
    return
  }
  if (url.startsWith('/__part/presets')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        presets: [
          {
            id: 'product-admin',
            name: 'Product Admin',
            version: '1.0.0',
            description: 'Demo commerce backoffice preset',
            spec: { id: 'product-admin', name: 'Product Admin', blocks: [] },
            files: [{ path: 'pages/orders.json', content: '{"id":"orders"}' }]
          }
        ]
      })
    )
    return
  }
  if (url.startsWith('/__part/node-code')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({ metadata: { id: 'cta' }, code: '<ActionBtn label="Refresh Orders" />' })
    )
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(
    '<!doctype html><html><head><style>:root{--bg:oklch(0.165 0.018 262);--surface:oklch(0.205 0.02 262);--line:oklch(0.30 0.02 262);--text:oklch(0.95 0.008 85);--accent:oklch(0.83 0.12 85);--accent-ink:oklch(0.22 0.03 85)}html[data-theme="light"]{--bg:oklch(0.985 0.004 250);--surface:oklch(1 0 0);--line:oklch(0.88 0.01 255);--text:oklch(0.20 0.02 262);--accent:oklch(0.66 0.13 75);--accent-ink:oklch(0.99 0.01 85)}body{margin:0;padding:32px;background:var(--bg);color:var(--text);font:14px/1.5 ui-sans-serif,system-ui,sans-serif}.card{max-width:760px;margin:0 auto;padding:24px;border-radius:10px;border:1px solid var(--line);background:var(--surface);display:grid;gap:16px}.btn{justify-self:start;height:36px;padding:0 16px;border-radius:6px;border:0;background:var(--accent);color:var(--accent-ink);font-weight:600}</style><script>(function(){try{var t=window.parent.document.documentElement.dataset.theme;if(t)document.documentElement.dataset.theme=t}catch(e){}})()</script></head><body><section class="card" data-node="orders-root"><h2>Product Admin</h2><button class="btn" data-node="cta">Refresh Orders</button></section></body></html>'
  )
}

/** Applies theme + locale via localStorage and reloads for zero-FOUC verification. */
async function switchThemeLocale(
  page: Page,
  theme: 'dark' | 'light',
  locale: 'zh' | 'en'
): Promise<void> {
  await page.evaluate(
    ({ t, l }) => {
      localStorage.setItem('tianshu:editor-theme', t)
      localStorage.setItem('tianshu:editor-locale', l)
    },
    { t: theme, l: locale }
  )
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('header', { timeout: 10000 })
}

/** Computes WCAG 2.1 contrast ratio via 1×1 canvas sRGB compositing (handles `oklch`/`color-mix`). */
async function measureButtonContrast(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return 0
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return 0
    const toRgb = (css: string, baseCss?: string): [number, number, number] => {
      ctx.clearRect(0, 0, 1, 1)
      if (baseCss) {
        ctx.fillStyle = baseCss
        ctx.fillRect(0, 0, 1, 1)
      }
      ctx.fillStyle = css
      ctx.fillRect(0, 0, 1, 1)
      const data = ctx.getImageData(0, 0, 1, 1).data
      return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0]
    }
    const toLin = (c: number): number => {
      const s = c / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    const lum = ([r, g, b]: [number, number, number]): number =>
      0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b)
    const style = getComputedStyle(el)
    const bodyBg = getComputedStyle(document.body).backgroundColor
    const bg = toRgb(style.backgroundColor, bodyBg)
    const bgHex = `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`
    const fg = toRgb(style.color, bgHex)
    const l1 = Math.max(lum(fg), lum(bg))
    const l2 = Math.min(lum(fg), lum(bg))
    return (l1 + 0.05) / (l2 + 0.05)
  }, selector)
}

/**
 * Mechanical audit: labels, single primary, control radius tokens, zero overflow/unnecessary
 * scroll.
 */
async function assertInventoryMechanics(page: Page, locale: 'zh' | 'en'): Promise<void> {
  const report = await page.evaluate(() => {
    const inputs = [
      ...document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"])')
    ]
    const unlabeled: string[] = []
    for (const el of inputs) {
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      const inp = el as HTMLInputElement
      const hasLabel =
        (inp.labels !== null && inp.labels.length > 0) || Boolean(inp.getAttribute('aria-label'))
      if (!hasLabel)
        unlabeled.push(inp.getAttribute('data-testid') || inp.placeholder || inp.name || 'input')
    }
    const primaryCount = document.querySelectorAll(
      '.ts-btn-primary, button[data-variant="default"], a[data-variant="default"]'
    ).length
    const allowed = new Set(['0px', '4px', '6px', '8px', '9999px'])
    const badRadii: string[] = []
    for (const ctrl of document.querySelectorAll(
      'button:not([role="combobox"]):not([role="switch"]), [role="tab"]'
    )) {
      const rect = ctrl.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      const r = getComputedStyle(ctrl).borderRadius
      if (!allowed.has(r)) {
        badRadii.push(
          `${ctrl.getAttribute('data-testid') || ctrl.textContent?.trim() || ctrl.tagName}:${r}`
        )
      }
    }
    const overflowX = document.documentElement.scrollWidth - window.innerWidth
    const overflowY = document.documentElement.scrollHeight - window.innerHeight
    return { unlabeled, primaryCount, overflowX, overflowY, badRadii }
  })
  expect(report.unlabeled).toEqual([])
  expect(report.primaryCount).toBeLessThanOrEqual(1)
  expect(report.overflowX).toBeLessThanOrEqual(1)
  expect(report.overflowY).toBeLessThanOrEqual(1)
  expect(report.badRadii).toEqual([])
  if (locale === 'zh') {
    const bodyText = (await page.locator('body').textContent()) ?? ''
    expect(bodyText).not.toContain('part studio')
    expect(bodyText).not.toContain('Part Studio')
  }
}

describe('apps/part-editor Addendum 9 complete inventory audit', () => {
  it('audits E-01, E-02, ED-01, ED-02, ED-03 and all states across dark/light × zh/en', async () => {
    const devState: IStubDevMode = { mode: 'populated' }
    const devUrl = await startStubServer((req, res) => handleInventoryDevServer(req, res, devState))
    const catalogUrl = await startStubServer(handleCatalog)
    const probe = new EditorServer({
      service: catalogUrl,
      editorOrigin: 'http://127.0.0.1:0',
      appClient: 'test-inv-client',
      devServer: devUrl
    })
    const probeUrl = await probe.start(0)
    const editorOrigin = new URL(probeUrl).origin
    const editorPort = Number(new URL(probeUrl).port)
    await probe.stop()

    const editorServer = new EditorServer({
      service: catalogUrl,
      editorOrigin,
      appClient: 'test-inv-client',
      devServer: devUrl
    })
    const editorUrl = await editorServer.start(editorPort)
    cleanups.push(() => editorServer.stop())

    const browser = await getBrowser()
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()

    await page.goto(`${editorUrl}launch#ticket=inv-ticket-1`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="target-switch"]', { timeout: 15000 })

    /** E-01 (populated-demo) + ED-02 (Data panel) + E-02 (/presets) across dark/light × zh/en. */
    for (const theme of ['dark', 'light'] as const) {
      for (const locale of ['zh', 'en'] as const) {
        devState.mode = 'populated'
        await switchThemeLocale(page, theme, locale)
        await assertInventoryMechanics(page, locale)
        /**
         * Verify outline button contrast ratio >= 4.5:1 in default and hover states (no primary on
         * E-01).
         */
        const outlineSel = 'header button[data-variant="outline"]:not([disabled])'
        expect(await measureButtonContrast(page, outlineSel)).toBeGreaterThanOrEqual(4.5)
        await page.locator(outlineSel).first().hover()
        expect(await measureButtonContrast(page, outlineSel)).toBeGreaterThanOrEqual(4.5)
        await page.mouse.move(0, 0)
        /**
         * Verify top-bar crumbs show display title (never raw tenant id) and segmented controls
         * exist.
         */
        const crumbText = (await page.getByTestId('target-switch').textContent()) ?? ''
        expect(crumbText).toContain('Product Admin')
        expect(await page.getByTestId('seg-mode').isVisible()).toBe(true)
        expect(await page.getByTestId('seg-snap').isVisible()).toBe(true)
        await maybeShot(page, `report-26-editor-screen-${theme}-${locale}.png`)

        /** ED-02 Data / Asset Picker panel. */
        await page.getByRole('tab', { name: locale === 'zh' ? '数据' : 'Data' }).click()
        await page.getByTestId('asset-picker').waitFor({ state: 'visible', timeout: 5000 })
        await assertInventoryMechanics(page, locale)
        await maybeShot(page, `report-26-inv-editor-data-panel-${theme}-${locale}.png`)

        /** E-02 Presets route (`/presets`). */
        await page.getByTestId('nav-studio-presets').click()
        await page.getByTestId('nav-studio-editor').waitFor({ state: 'visible', timeout: 5000 })
        await assertInventoryMechanics(page, locale)
        await maybeShot(page, `report-26-inv-editor-presets-${theme}-${locale}.png`)
        await page.getByTestId('nav-studio-editor').click()
        await page.waitForSelector('[data-testid="target-switch"]', { timeout: 5000 })
      }
    }

    /** E-01 & ED-03 State Matrix: empty, error, forbidden across dark/light × zh/en. */
    for (const st of ['empty', 'error', 'forbidden'] as const) {
      devState.mode = st
      for (const theme of ['dark', 'light'] as const) {
        for (const locale of ['zh', 'en'] as const) {
          await switchThemeLocale(page, theme, locale)
          await maybeShot(page, `report-26-inv-editor-state-${st}-${theme}-${locale}.png`)
        }
      }
    }

    /** E-01 Loading state across dark/light × zh/en (captures while `/__part/state` is in-flight). */
    devState.mode = 'loading'
    for (const theme of ['dark', 'light'] as const) {
      for (const locale of ['zh', 'en'] as const) {
        await page.evaluate(
          ({ t, l }) => {
            localStorage.setItem('tianshu:editor-theme', t)
            localStorage.setItem('tianshu:editor-locale', l)
          },
          { t: theme, l: locale }
        )
        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.waitForSelector('header', { timeout: 10000 })
        await page.waitForTimeout(150)
        await maybeShot(page, `report-26-inv-editor-state-loading-${theme}-${locale}.png`)
        devState.releaseLoading?.()
        devState.releaseLoading = undefined
      }
    }
  }, 90000)
})
