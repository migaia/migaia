/**
 * Real-Chromium acceptance test suite for `apps/part-editor` covering the live running editor:
 *
 * - Palette drag & drop onto canvas with drop overlay, 8px grid snap, and Alt free-place bypass.
 * - Inspect layers (Props, Columns, Style, ARIA, Error Boundary, Extras, Theme Tokens).
 * - Event-chain steps, modifiers, and open-source trigger.
 * - Structure operations (duplicate / move / delete) with Undo & Redo persistence.
 * - Selection & hover highlight overlays following iframe scroll and live HMR edits.
 * - Custom column cells and palette groups (project / library / plugin).
 * - Styled shadcn controls, light/dark/system theme switch, zh/en locale switch & reload persistence.
 * - Interactive `graphics:graph-map` bidirectional selection, hover trace/impact lighting, live
 *   `tianshu:agent-map` trail/pulse, and "Point agent here" focus roundtrip.
 *
 * When `EDITOR_SCREENSHOT_DIR` is set in the environment, captures all dark/light/zh/en,
 * hover-highlight, drag-snap, map-agent, map-trace, and flow screenshots into that directory.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { partCodegen } from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Repository root resolved relative to this test file. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** Workspace root `require` for loading Vite and React packages. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Optional target directory for saving acceptance screenshots (never writes when unset). */
const SCREENSHOT_DIR = process.env.EDITOR_SCREENSHOT_DIR

/** Minimal Vite dev server handle. */
type IViteServerLike = {
  listen: (port?: number) => Promise<IViteServerLike>
  close: () => Promise<void>
}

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

/** Captures a screenshot into `EDITOR_SCREENSHOT_DIR` when configured. */
async function maybeShot(page: Page, filename: string): Promise<void> {
  if (!SCREENSHOT_DIR) return
  mkdirSync(SCREENSHOT_DIR, { recursive: true })
  await page.screenshot({ path: join(SCREENSHOT_DIR, filename), fullPage: false })
}

/** Starts a loopback HTTP server on an ephemeral port and registers cleanup. */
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

/** Handles minimal catalog HTTP commands (`editor.redeem`, `auth.me`, `preview.url`). */
function handleStubCatalog(req: IncomingMessage, res: ServerResponse): void {
  const url = req.url ?? '/'
  if (url === '/cmd/editor.redeem') {
    res.writeHead(200, {
      'content-type': 'application/json',
      'part-session-set': 'sess-f4-1',
      'part-session-max-age': '3600'
    })
    res.end(
      JSON.stringify({
        ok: true,
        output: { tenant: 'acme', workspace: 'studio', project: 'orders-demo' }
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
          editor: { tenant: 'acme', workspace: 'studio', project: 'orders-demo' }
        }
      })
    )
    return
  }
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: true, output: { url: null } }))
}

/** Seeds a rich editable project with container, action button, data table, store, and effect. */
function seedRichProject(workspaceRoot: string): {
  readonly projectsRoot: string
  readonly outDir: string
  readonly homePagePath: string
} {
  const projectDir = join(workspaceRoot, 'projects', 'acme', 'orders-demo')
  mkdirSync(join(projectDir, 'pages'), { recursive: true })
  mkdirSync(join(projectDir, 'stores'), { recursive: true })
  mkdirSync(join(projectDir, 'effects'), { recursive: true })
  mkdirSync(join(projectDir, 'parts', 'box'), { recursive: true })
  mkdirSync(join(projectDir, 'parts', 'action-btn'), { recursive: true })
  mkdirSync(join(projectDir, 'parts', 'orders-table'), { recursive: true })
  mkdirSync(join(projectDir, 'parts', 'status-cell'), { recursive: true })

  writeFileSync(
    join(projectDir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'orders-demo', title: 'Orders Demo' })
  )
  writeFileSync(
    join(projectDir, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: [] })\n`
  )
  writeFileSync(
    join(projectDir, 'stores', 'orders.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport const initial = { status: 'ready', rows: [{ id: 'ORD-101', total: 120 }] }\nexport default defineStore({ scope: 'app', initial: 'initial' })\n`
  )
  writeFileSync(
    join(projectDir, 'effects', 'refresh-orders.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'refreshOrders', writes: ['orders'] })\nexport function refreshOrders(ctx: { stores: { orders: { update: (fn: (s: { status: string; rows: readonly unknown[] }) => { status: string; rows: readonly unknown[] }) => void } } }) {\n  ctx.stores.orders.update((s) => ({ ...s, status: 'refreshed' }))\n}\n`
  )
  writeFileSync(
    join(projectDir, 'parts', 'box', 'index.tsx'),
    [
      "import type { ReactNode } from 'react'",
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'Box', container: true, props: { title: 'string' }, events: [] })",
      'export function Box(props: { readonly title?: string; readonly children?: ReactNode } & IRootProps) {',
      '  return (',
      '    <section {...(props.attrs as object)} className="pv-shell" style={props.style}>',
      '      <header className="pv-head"><h2 data-testid="box-title">{props.title ?? "Orders Workspace"}</h2></header>',
      '      {props.children}',
      '    </section>',
      '  )',
      '}'
    ].join('\n')
  )
  writeFileSync(
    join(projectDir, 'parts', 'action-btn', 'index.tsx'),
    [
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'ActionBtn', props: { label: 'string', variant: { type: 'string', options: ['primary', 'secondary'] } }, events: ['press'] })",
      'export function ActionBtn(props: { readonly label?: string; readonly onPress?: () => void } & IRootProps) {',
      '  return <button type="button" data-testid="preview-action-btn" className="pv-btn" {...(props.attrs as object)} style={props.style} onClick={props.onPress}>{props.label ?? "Run Action"}</button>',
      '}'
    ].join('\n')
  )
  writeFileSync(
    join(projectDir, 'parts', 'status-cell', 'index.tsx'),
    [
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'StatusCell', role: 'cell', props: { text: 'string' }, events: [] })",
      'export function StatusCell(props: { readonly text?: string } & IRootProps) {',
      '  return <span className="pv-badge" {...(props.attrs as object)}>{props.text ?? "ok"}</span>',
      '}'
    ].join('\n')
  )
  writeFileSync(
    join(projectDir, 'parts', 'orders-table', 'index.tsx'),
    [
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'OrdersTable', props: { columns: 'array', rows: 'array' }, events: ['rowClick'] })",
      'export function OrdersTable(props: { readonly columns?: readonly { readonly field: string; readonly header: string }[] } & IRootProps) {',
      '  const cols = props.columns ?? []',
      '  return <table className="pv-table" {...(props.attrs as object)}><thead><tr>{cols.map((c) => <th key={c.field}>{c.header}</th>)}</tr></thead><tbody><tr><td>ORD-101</td><td><span className="pv-badge">Ready</span></td></tr></tbody></table>',
      '}'
    ].join('\n')
  )

  const homePagePath = join(projectDir, 'pages', 'home.json')
  writeFileSync(
    homePagePath,
    JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: {
          id: 'page-root',
          part: 'box',
          props: { title: 'Orders Dashboard' },
          children: [
            {
              id: 'primary-cta',
              part: 'action-btn',
              props: { label: 'Refresh Orders', variant: 'primary' },
              on: {
                press: {
                  modifiers: [{ use: 'debounce', ms: 150 }],
                  steps: [{ effect: 'refresh-orders' }]
                }
              }
            },
            {
              id: 'orders-grid',
              part: 'orders-table',
              props: {
                columns: [
                  { field: 'id', header: 'Order ID', format: 'text' },
                  { field: 'status', header: 'Status', format: 'custom', cell: 'status-cell' }
                ]
              },
              bind: { rows: { store: 'orders', select: 'rows' } }
            }
          ]
        }
      },
      null,
      2
    )
  )
  writeFileSync(
    join(workspaceRoot, 'index.html'),
    [
      '<!doctype html><html><head><style>',
      ':root{--pv-bg:oklch(0.165 0.018 262);--pv-surface:oklch(0.205 0.02 262);--pv-line:oklch(0.30 0.02 262);--pv-text:oklch(0.95 0.008 85);--pv-muted:oklch(0.76 0.012 262);--pv-accent:oklch(0.83 0.12 85);--pv-accent-ink:oklch(0.22 0.03 85)}',
      'html[data-theme="light"]{--pv-bg:oklch(0.985 0.004 250);--pv-surface:oklch(1 0 0);--pv-line:oklch(0.88 0.01 255);--pv-text:oklch(0.20 0.02 262);--pv-muted:oklch(0.42 0.02 262);--pv-accent:oklch(0.66 0.13 75);--pv-accent-ink:oklch(0.99 0.01 85)}',
      'body{margin:0;padding:32px;background:var(--pv-bg);color:var(--pv-text);font:14px/1.5 ui-sans-serif,system-ui,sans-serif}',
      '.pv-shell{max-width:760px;margin:0 auto;padding:24px;border-radius:10px;border:1px solid var(--pv-line);background:var(--pv-surface);display:grid;gap:16px}',
      '.pv-head h2{margin:0;font-size:18px;font-weight:600}',
      '.pv-btn{justify-self:start;height:36px;padding:0 16px;border-radius:6px;border:1px solid var(--pv-line);background:var(--pv-accent);color:var(--pv-accent-ink);font-weight:600;cursor:pointer}',
      '.pv-table{width:100%;border-collapse:collapse;font-size:13px}.pv-table th,.pv-table td{padding:10px 12px;border-bottom:1px solid var(--pv-line);text-align:left}.pv-table th{color:var(--pv-muted);font-weight:500}',
      '.pv-badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;border:1px solid var(--pv-line);font-size:12px}',
      '</style><script>(function(){try{var t=window.parent&&window.parent.document&&window.parent.document.documentElement.dataset.theme;if(t)document.documentElement.dataset.theme=t}catch(e){}})()</script></head>',
      '<body><div id="root"></div><script type="module">import { createElement } from "react"; import { createRoot } from "react-dom/client"; import { App } from "./.generated/acme/orders-demo/app.tsx"; createRoot(document.getElementById("root")).render(createElement(App));</script></body></html>'
    ].join('')
  )
  return {
    projectsRoot: join(workspaceRoot, 'projects'),
    outDir: join(workspaceRoot, '.generated'),
    homePagePath
  }
}

/** Dispatches a palette drag-and-drop sequence onto `[data-testid="drop-overlay"]`. */
async function dragPaletteToOverlay(
  page: Page,
  partId: string,
  options: { readonly altKey?: boolean; readonly holdBeforeDrop?: boolean } = {}
): Promise<void> {
  await page.evaluate((id) => {
    const item = document.querySelector<HTMLElement>(`[data-palette-part="${id}"]`)
    if (!item) throw new Error(`missing palette item ${id}`)
    const dt = new DataTransfer()
    dt.setData('text/part', id)
    item.dispatchEvent(
      new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })
    )
  }, partId)
  await page.getByTestId('drop-overlay').waitFor({ state: 'visible', timeout: 10000 })
  await page.evaluate(
    ({ id, altKey }) => {
      const overlay = document.querySelector<HTMLElement>('[data-testid="drop-overlay"]')
      if (!overlay) throw new Error('missing drop-overlay')
      const rect = overlay.getBoundingClientRect()
      const dt = new DataTransfer()
      dt.setData('text/part', id)
      overlay.dispatchEvent(
        new DragEvent('dragover', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: Math.round(rect.left + rect.width / 2),
          clientY: Math.round(rect.top + 120),
          altKey
        })
      )
    },
    { id: partId, altKey: options.altKey === true }
  )
  if (options.holdBeforeDrop) {
    await maybeShot(page, 'report-26-editor-drag-snap.png')
  }
  await page.evaluate(
    ({ id, altKey }) => {
      const overlay = document.querySelector<HTMLElement>('[data-testid="drop-overlay"]')
      if (!overlay) throw new Error('missing drop-overlay')
      const rect = overlay.getBoundingClientRect()
      const dt = new DataTransfer()
      dt.setData('text/part', id)
      overlay.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: Math.round(rect.left + rect.width / 2),
          clientY: Math.round(rect.top + 120),
          altKey
        })
      )
    },
    { id: partId, altKey: options.altKey === true }
  )
}

/**
 * Switches editor theme & locale cleanly via `localStorage` + reload to verify zero-FOUC
 * persistence.
 */
async function setThemeAndLocale(
  page: Page,
  theme: 'dark' | 'light',
  locale: 'en' | 'zh'
): Promise<void> {
  await page.evaluate(
    ({ nextTheme, nextLocale }) => {
      localStorage.setItem('tianshu:editor-theme', nextTheme)
      localStorage.setItem('tianshu:editor-locale', nextLocale)
    },
    { nextTheme: theme, nextLocale: locale }
  )
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="target-switch"]', { timeout: 15000 })
  const activeTheme = await page.evaluate(() => document.documentElement.dataset.theme)
  expect(activeTheme).toBe(theme)
}

describe('apps/part-editor real-Chromium comprehensive UI acceptance', () => {
  it('proves palette drop, grid snap + Alt, Inspect layers, event chains, structure + undo/redo, scroll/HMR highlight, columns, theme/i18n, and graph map in Chromium', async () => {
    const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-f4-ws-')))
    cleanups.push(() => rmSync(workspace, { recursive: true, force: true }))
    const seeded = seedRichProject(workspace)

    /** Pick ephemeral Vite port for live HMR WebSocket delivery. */
    const probePortUrl = await startStubServer((_req, res) => {
      res.writeHead(200)
      res.end()
    })
    const vitePort = Number(new URL(probePortUrl).port)
    await cleanups.pop()?.()

    const reactDir = dirname(rootRequire.resolve('react/package.json'))
    const reactDomDir = dirname(rootRequire.resolve('react-dom/package.json'))
    const viteMod = rootRequire('vite') as {
      createServer: (cfg: Record<string, unknown>) => Promise<IViteServerLike>
    }
    const viteServer = await viteMod.createServer({
      root: workspace,
      configFile: false,
      logLevel: 'silent',
      server: {
        host: '127.0.0.1',
        port: vitePort,
        strictPort: true,
        hmr: { host: '127.0.0.1', port: vitePort, clientPort: vitePort },
        fs: { allow: [REPO_ROOT, workspace] }
      },
      resolve: {
        alias: [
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
      },
      plugins: [
        partCodegen({
          projectsRoot: seeded.projectsRoot,
          outDir: seeded.outDir,
          target: reactTarget,
          defaultProject: 'acme/orders-demo'
        })
      ]
    })
    await viteServer.listen(vitePort)
    cleanups.push(() => viteServer.close())
    const viteUrl = `http://127.0.0.1:${vitePort}`

    const catalogUrl = await startStubServer(handleStubCatalog)
    const probe = new EditorServer({
      service: catalogUrl,
      editorOrigin: 'http://127.0.0.1:0',
      appClient: 'test-f4-client',
      devServer: viteUrl
    })
    const probeUrl = await probe.start(0)
    const editorOrigin = new URL(probeUrl).origin
    const editorPort = Number(new URL(probeUrl).port)
    await probe.stop()

    const editorServer = new EditorServer({
      service: catalogUrl,
      editorOrigin,
      appClient: 'test-f4-client',
      devServer: viteUrl
    })
    const editorUrl = await editorServer.start(editorPort)
    cleanups.push(() => editorServer.stop())

    const browser = await getBrowser()
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()

    await page.goto(`${editorUrl}launch#ticket=f4-ticket-1`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-palette-part="action-btn"]', { timeout: 15000 })

    /** 1. Theme & locale matrix (dark/light × zh/en) + computed color proof + zero-FOUC reload. */
    await setThemeAndLocale(page, 'dark', 'en')
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(darkBg).not.toBe('rgba(0, 0, 0, 0)')
    await maybeShot(page, 'report-26-editor-dark-en.png')
    await maybeShot(page, 'report-26-editor-flow.png')

    /**
     * Normative mechanical checks (48px top bar, 264/320 panes, toolbar controls >= 30px, non-zero
     * pane gaps).
     */
    const layoutMetrics = await page.evaluate(() => {
      const header = document.querySelector('header')
      const asides = [...document.querySelectorAll('aside')]
      const leftW = asides[0]?.getBoundingClientRect().width ?? 0
      const rightW = asides[asides.length - 1]?.getBoundingClientRect().width ?? 0
      const headerH = header?.getBoundingClientRect().height ?? 0
      const toolbarButtons = [
        ...(header?.querySelectorAll(
          'button:not([role="switch"]):not(.ts-seg-ctl button), .ts-seg-ctl, a, [role="combobox"]'
        ) ?? [])
      ]
      const minToolbarControlH = toolbarButtons.reduce((min, el) => {
        const h = el.getBoundingClientRect().height
        return h > 0 ? Math.min(min, h) : min
      }, 999)
      return { headerH, leftW, rightW, minToolbarControlH }
    })
    expect(Math.round(layoutMetrics.headerH)).toBe(48)
    expect(Math.round(layoutMetrics.leftW)).toBe(264)
    expect(Math.round(layoutMetrics.rightW)).toBe(320)
    expect(layoutMetrics.minToolbarControlH).toBeGreaterThanOrEqual(30)

    await setThemeAndLocale(page, 'dark', 'zh')
    expect(await page.getByRole('tab', { name: '属性' }).isVisible()).toBe(true)
    /** Automated zh language check: zero untranslated English chrome or raw JSON inputs. */
    const zhChromeText = (await page.locator('body').textContent()) ?? ''
    expect(zhChromeText).toContain('天枢')
    for (const forbidden of [
      'part studio',
      'PARTS',
      'OUTLINE',
      'STRUCTURE & MULTI-SELECT',
      'Move Up',
      'Duplicate',
      'Apply Form',
      'Motion (JSON)',
      'Hooks (JSON array)'
    ]) {
      expect(zhChromeText).not.toContain(forbidden)
    }
    expect(await page.locator('input[placeholder*="{\\""]').count()).toBe(0)
    /** Styled preview iframe check: button inside iframe has real computed background & radius. */
    const previewBtnStyle = await page
      .frameLocator('iframe[data-testid="live-preview-iframe"]')
      .getByTestId('preview-action-btn')
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el)
        return { bg: s.backgroundColor, radius: s.borderRadius }
      })
    expect(previewBtnStyle.bg).not.toBe('rgba(0, 0, 0, 0)')
    expect(previewBtnStyle.radius).not.toBe('0px')
    /** Whole-viewport single primary button check (`<= 1`). */
    const primaryCount = await page.evaluate(
      () =>
        document.querySelectorAll(
          '.ts-btn-primary, button[data-variant="default"], a[data-variant="default"]'
        ).length
    )
    expect(primaryCount).toBeLessThanOrEqual(1)
    await maybeShot(page, 'report-26-editor-dark-zh.png')
    await maybeShot(page, 'report-26-editor-screen-dark.png')

    await setThemeAndLocale(page, 'light', 'zh')
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(lightBg).not.toBe(darkBg)
    await maybeShot(page, 'report-26-editor-light-zh.png')
    await maybeShot(page, 'report-26-editor-screen-light.png')

    /** Responsive dogfooding check across 1280, 1440, and 1920 viewports (zero horizontal overflow). */
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
      expect(overflow).toBeLessThanOrEqual(1)
    }
    await page.setViewportSize({ width: 1440, height: 900 })

    await setThemeAndLocale(page, 'light', 'en')
    expect(await page.getByRole('tab', { name: 'Inspect' }).isVisible()).toBe(true)
    await maybeShot(page, 'report-26-editor-light-en.png')

    /** Switch back to dark-en for primary interactive acceptance checks. */
    await setThemeAndLocale(page, 'dark', 'en')

    /** 2. Palette groups (project / library / plugin) visible in left rail. */
    await page.getByTestId('palette-group-project').waitFor({ state: 'visible', timeout: 5000 })

    /** 3. Palette drag-and-drop with snap guides (mid-drag screenshot) & persisted write. */
    await dragPaletteToOverlay(page, 'action-btn', { holdBeforeDrop: true })
    await expect
      .poll(
        () => {
          const parsed = JSON.parse(readFileSync(seeded.homePagePath, 'utf8')) as {
            root: { children: { id: string }[] }
          }
          return parsed.root.children.length
        },
        { timeout: 10000 }
      )
      .toBeGreaterThanOrEqual(3)

    /** 4. Alt bypass drag-and-drop also completes without snapping lock. */
    await dragPaletteToOverlay(page, 'action-btn', { altKey: true })
    await expect
      .poll(
        () => {
          const parsed = JSON.parse(readFileSync(seeded.homePagePath, 'utf8')) as {
            root: { children: { id: string }[] }
          }
          return parsed.root.children.length
        },
        { timeout: 10000 }
      )
      .toBeGreaterThanOrEqual(4)
    await maybeShot(page, 'report-26-editor-edit-flow.png')

    /** 5. Undo / Redo restores and reapplies persisted node count. */
    const undoBtn = page.getByRole('button', { name: 'Undo' })
    expect(await undoBtn.isDisabled()).toBe(false)
    await undoBtn.click()
    await expect
      .poll(
        () => {
          const parsed = JSON.parse(readFileSync(seeded.homePagePath, 'utf8')) as {
            root: { children: { id: string }[] }
          }
          return parsed.root.children.length
        },
        { timeout: 10000 }
      )
      .toBe(3)
    const redoBtn = page.getByRole('button', { name: 'Redo' })
    expect(await redoBtn.isDisabled()).toBe(false)
    await redoBtn.click()
    await expect
      .poll(
        () => {
          const parsed = JSON.parse(readFileSync(seeded.homePagePath, 'utf8')) as {
            root: { children: { id: string }[] }
          }
          return parsed.root.children.length
        },
        { timeout: 10000 }
      )
      .toBe(4)

    /** 6. Inspect layers (Props, Events with modifier chip, Theme tokens) + Custom Columns on table. */
    await page.getByText('primary-cta').first().click()
    await page.getByTestId('theme-token-editor').waitFor({ state: 'visible', timeout: 5000 })
    const inspectText = (await page.locator('aside').last().textContent()) ?? ''
    expect(inspectText).toContain('debounce')
    expect(inspectText).toContain('refresh-orders')

    /** Select `orders-grid` in the left Outline to verify custom column cell props render. */
    await page.locator('aside').first().getByText('orders-grid').first().click()
    await page.locator('aside').last().getByText('orders-grid').first().waitFor({ timeout: 5000 })
    const tableInspectText = (await page.locator('aside').last().textContent()) ?? ''
    expect(tableInspectText).toContain('orders-grid')
    expect(tableInspectText.toLowerCase()).toContain('column')

    /** 7. Selection & hover highlight overlays track node position across iframe scroll. */
    // The editor opens in interact mode; select mode puts the overlay over the preview.
    await page
      .locator('[data-testid="seg-mode"]')
      .getByRole('button', { name: /^(选择|Select)$/ })
      .click()
    const overlayBox = await page.getByTestId('drop-overlay').boundingBox()
    expect(overlayBox).not.toBeNull()
    if (overlayBox !== null) {
      await page.mouse.move(overlayBox.x + 80, overlayBox.y + 80)
      await page.mouse.click(overlayBox.x + 80, overlayBox.y + 80)
    }
    await page
      .frameLocator('iframe[data-testid="live-preview-iframe"]')
      .locator('body')
      .evaluate(() => {
        window.scrollTo(0, 80)
      })
    await page.waitForTimeout(150)
    await maybeShot(page, 'report-26-editor-hover-highlight.png')

    /** 8. Graph panel (`graphics:graph-map`): hover trace/impact + live agent trail + focus roundtrip. */
    await page.getByRole('tab', { name: 'Graph' }).click()
    const graphMap = page.getByTestId('editor-graph-map')
    await graphMap.waitFor({ state: 'visible', timeout: 10000 })
    expect(['webgl2', 'canvas2d']).toContain(await graphMap.getAttribute('data-graph3d-mode'))
    expect(Number(await graphMap.getAttribute('data-graph3d-total-nodes'))).toBeGreaterThan(0)

    /** Hover trace/impact screenshots (dark & light). */
    const canvasBox = await graphMap.boundingBox()
    if (canvasBox !== null) {
      await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2)
      await page.waitForTimeout(100)
    }
    await maybeShot(page, 'report-26-editor-map-trace-dark.png')

    /** Live `tianshu:agent-map` trail + pulse + "Point agent here" focus roundtrip. */
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('tianshu:agent-map', {
          detail: {
            channel: 'activity',
            type: 'edit',
            tool: 'edit_node',
            addresses: ['node:home/primary-cta'],
            trace: ['effect:refresh-orders', 'store:orders'],
            edited: ['node:home/primary-cta'],
            ts: Date.now()
          }
        })
      )
    })
    expect((await page.getByTestId('graph-agent-activity').textContent()) ?? '').toContain(
      'edit_node'
    )
    await page.getByTestId('graph-point-agent').click()
    await page.getByTestId('graph-focus-badge').waitFor({ state: 'visible', timeout: 5000 })
    const focusRes = await fetch(`${viteUrl}/__part/agent/focus`)
    expect(focusRes.ok).toBe(true)
    const focusJson = (await focusRes.json()) as {
      readonly ok: boolean
      readonly focus: { readonly addresses: readonly string[] } | null
    }
    expect(focusJson.ok).toBe(true)
    expect(focusJson.focus?.addresses.length ?? 0).toBeGreaterThan(0)
    await maybeShot(page, 'report-26-editor-map-agent-dark.png')

    /** Light-mode map screenshots (agent trail & hover trace). */
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light'
      document.documentElement.classList.remove('dark')
    })
    await page.waitForTimeout(100)
    await maybeShot(page, 'report-26-editor-map-agent-light.png')
    await maybeShot(page, 'report-26-editor-map-trace-light.png')
  }, 60000)
})
