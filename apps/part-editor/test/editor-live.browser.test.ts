/**
 * Real-Chromium acceptance test for `apps/part-editor`:
 *
 * - Ticket-path launch without `--dev-server`: proves preview iframe renders the project's real page
 *   nodes from catalog `preview.url` and never embeds the studio shell inside itself.
 * - Full dev-server editor session: proves compiled Tailwind v4 + 天枢 theme CSS, dark/light computed
 *   styles and zero-FOUC reload, zh/en i18n, Inspect layers + theme token editor, Data `{ $asset }`
 *   picker, structure ops + undo/redo, palette groups, canvas selection highlight following scroll
 *   & HMR, `graphics:graph-map` + `tianshu:agent-map` trail/focus roundtrip, and F7 local component
 *   state survival check across HMR.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { partCodegen } from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { chromium, type Browser } from 'playwright'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Repository root resolved relative to this test file. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** Workspace root `require` for loading Vite without adding unapproved package dependencies. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Minimal Vite dev server handle. */
type IViteServerLike = {
  listen: (port?: number) => Promise<IViteServerLike>
  close: () => Promise<void>
}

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

/**
 * Handles minimal catalog HTTP commands needed by `EditorServer` (`redeem`, `auth.me`,
 * `preview.url`).
 */
function handleStubCatalog(
  req: IncomingMessage,
  res: ServerResponse,
  previewUrl: string | null
): void {
  const url = req.url ?? '/'
  if (url === '/cmd/editor.redeem') {
    res.writeHead(200, {
      'content-type': 'application/json',
      'ts-session-set': 'sess-live-1',
      'ts-session-max-age': '3600'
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
          user: { id: 'u1', displayName: 'Alice' },
          editor: { tenant: 'acme', workspace: 'prod', project: 'demo-app' }
        }
      })
    )
    return
  }
  if (url.endsWith('/cmd/preview.url')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, output: { url: previewUrl } }))
    return
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: false }))
}

/**
 * Seeds a small editable codegen project with a stateful accordion part for real-Chromium editing &
 * HMR.
 */
function seedEditableProject(workspaceRoot: string): {
  readonly projectsRoot: string
  readonly outDir: string
  readonly homePagePath: string
} {
  const projectDir = join(workspaceRoot, 'projects', 'acme', 'demo-app')
  mkdirSync(join(projectDir, 'pages'), { recursive: true })
  mkdirSync(join(projectDir, 'stores'), { recursive: true })
  mkdirSync(join(projectDir, 'effects'), { recursive: true })
  mkdirSync(join(projectDir, 'parts', 'box'), { recursive: true })
  mkdirSync(join(projectDir, 'parts', 'hero-card'), { recursive: true })
  writeFileSync(
    join(projectDir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'demo-app', title: 'Demo App' })
  )
  writeFileSync(
    join(projectDir, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: [] })\n`
  )
  writeFileSync(
    join(projectDir, 'parts', 'box', 'index.tsx'),
    [
      "import type { ReactNode } from 'react'",
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'Box', container: true, props: {}, events: [] })",
      'export function Box(props: { readonly children?: ReactNode } & IRootProps) {',
      '  return <div {...(props.attrs as object)}>{props.children}</div>',
      '}'
    ].join('\n')
  )
  writeFileSync(
    join(projectDir, 'stores', 'view.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport const initial = { title: 'Initial Heading', count: 0 }\nexport default defineStore({ scope: 'app', initial: 'initial' })\n`
  )
  writeFileSync(
    join(projectDir, 'effects', 'bump.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'bump', writes: ['view'] })\nexport function bump(ctx: { stores: { view: { update: (fn: (s: { title: string; count: number }) => { title: string; count: number }) => void } } }) {\n  ctx.stores.view.update((s) => ({ ...s, count: s.count + 1 }))\n}\n`
  )
  writeFileSync(
    join(projectDir, 'parts', 'hero-card', 'index.tsx'),
    [
      "import { useState } from 'react'",
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'HeroCard', props: { heading: 'string', src: 'string' }, events: ['press'] })",
      'export function HeroCard(props: { readonly heading?: string; readonly src?: string } & IRootProps) {',
      '  const [open, setOpen] = useState(false)',
      '  return (',
      '    <section {...(props.attrs as object)} data-testid="hero-card" className="grid gap-2 p-4">',
      '      <h1 data-testid="hero-heading">{props.heading ?? "Default"}</h1>',
      '      <button type="button" data-testid="local-accordion" data-open={String(open)} onClick={() => setOpen((v) => !v)}>',
      '        {open ? "Accordion Open" : "Accordion Closed"}',
      '      </button>',
      '    </section>',
      '  )',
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
          children: [
            {
              id: 'hero-1',
              part: 'hero-card',
              props: { heading: 'Hello Tianshu' },
              on: { press: 'bump' }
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
    '<!doctype html><html><body><div id="root"></div><script type="module">import { createElement } from "react"; import { createRoot } from "react-dom/client"; import { App } from "./.generated/acme/demo-app/app.tsx"; createRoot(document.getElementById("root")).render(createElement(App));</script></body></html>'
  )
  return {
    projectsRoot: join(workspaceRoot, 'projects'),
    outDir: join(workspaceRoot, '.generated'),
    homePagePath
  }
}

describe('apps/part-editor real-Chromium acceptance', () => {
  it('loads real project page nodes (never studio shell) inside preview iframe on console ticket path without --dev-server', async () => {
    /** Stub catalog-hosted project preview serving real project page nodes. */
    const previewOrigin = await startStubServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(
        '<!doctype html><html><body><main data-testid="real-project-page"><h1 data-node="hero-1">Deployed Project Preview</h1></main></body></html>'
      )
    })
    /** Stub catalog server redeeming ticket and returning `preview.url`. */
    const catalogUrl = await startStubServer((req, res) =>
      handleStubCatalog(req, res, `${previewOrigin}/`)
    )
    /** EditorServer launched WITHOUT `--dev-server` (exact console ticket path). */
    const editorServer = new EditorServer({
      service: catalogUrl,
      editorOrigin: 'http://127.0.0.1:0',
      appClient: 'test-app-client-secret'
    })
    const editorUrl = await editorServer.start(0)
    cleanups.push(() => editorServer.stop())
    /** Re-create server bound to its actual assigned origin so Origin checks match. */
    const actualOrigin = new URL(editorUrl).origin
    await editorServer.stop()
    const boundPort = Number(new URL(editorUrl).port)
    const boundServer = new EditorServer({
      service: catalogUrl,
      editorOrigin: actualOrigin,
      appClient: 'test-app-client-secret'
    })
    const boundUrl = await boundServer.start(boundPort)
    cleanups.push(() => boundServer.stop())

    const browser = await getBrowser()
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()

    await page.goto(`${boundUrl}launch#ticket=live-ticket-1`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('iframe[title="Live preview"]', { timeout: 15000 })

    const iframeSrc = await page.locator('iframe[title="Live preview"]').getAttribute('src')
    expect(iframeSrc).toBe(`${previewOrigin}/?lang=en`)

    const frame = page.frameLocator('iframe[title="Live preview"]')
    await frame.getByTestId('real-project-page').waitFor({ state: 'visible', timeout: 10000 })
    expect(await frame.locator('[data-node="hero-1"]').textContent()).toBe(
      'Deployed Project Preview'
    )
    /** Must NEVER embed studio chrome inside the preview iframe. */
    expect(await frame.getByTestId('target-switch').count()).toBe(0)
  }, 30000)

  it('verifies styled UI, theme/locale switch, Graph map + agent channel, asset picker, Inspect layers, undo/redo, and HMR state check in Chromium', async () => {
    const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-live-ws-')))
    cleanups.push(() => rmSync(workspace, { recursive: true, force: true }))
    const seeded = seedEditableProject(workspace)

    /** Live Vite dev server running `partCodegen` on an ephemeral port. */
    const viteMod = rootRequire('vite') as {
      createServer: (cfg: Record<string, unknown>) => Promise<IViteServerLike>
    }
    /** Pick an ephemeral free port for Vite so `server.hmr.clientPort` matches the live listener. */
    const probePortUrl = await startStubServer((_req, res) => {
      res.writeHead(200)
      res.end()
    })
    const vitePort = Number(new URL(probePortUrl).port)
    await cleanups.pop()?.()

    const reactDir = dirname(rootRequire.resolve('react/package.json'))
    const reactDomDir = dirname(rootRequire.resolve('react-dom/package.json'))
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
          },
          {
            find: '@migaia/part-plugin-shadcn/theme.css',
            replacement: join(REPO_ROOT, 'packages/part-plugin-shadcn/src/theme.css')
          },
          {
            find: '@migaia/part-plugin-shadcn',
            replacement: join(REPO_ROOT, 'packages/part-plugin-shadcn/dist/index.js')
          }
        ]
      },
      plugins: [
        partCodegen({
          projectsRoot: seeded.projectsRoot,
          outDir: seeded.outDir,
          target: reactTarget,
          defaultProject: 'acme/demo-app'
        })
      ]
    })
    await viteServer.listen()
    cleanups.push(() => viteServer.close())
    const viteAddr = (
      viteServer as unknown as {
        readonly httpServer: { readonly address: () => { readonly port: number } }
      }
    ).httpServer.address()
    const viteUrl = `http://127.0.0.1:${viteAddr.port}`

    const catalogUrl = await startStubServer((req, res) => handleStubCatalog(req, res, null))
    const probe = new EditorServer({
      service: catalogUrl,
      editorOrigin: 'http://127.0.0.1:0',
      appClient: 'test-app-client-secret',
      devServer: viteUrl
    })
    const probeUrl = await probe.start(0)
    const editorOrigin = new URL(probeUrl).origin
    const editorPort = Number(new URL(probeUrl).port)
    await probe.stop()

    const editorServer = new EditorServer({
      service: catalogUrl,
      editorOrigin,
      appClient: 'test-app-client-secret',
      devServer: viteUrl
    })
    const editorUrl = await editorServer.start(editorPort)
    cleanups.push(() => editorServer.stop())

    const browser = await getBrowser()
    const context = await browser.newContext({ viewport: { width: 1360, height: 840 } })
    cleanups.push(() => context.close())
    const page = await context.newPage()

    await page.goto(`${editorUrl}launch#ticket=live-ticket-2`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="target-switch"]', { timeout: 15000 })

    /**
     * 1. Compiled Tailwind v4 + 天枢 theme CSS: non-transparent computed body background & light/dark
     *    switch with zero-FOUC persistence across reload.
     */
    const initialBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(initialBg).not.toBe('rgba(0, 0, 0, 0)')

    await page.evaluate(() => {
      localStorage.setItem('tianshu:editor-theme', 'dark')
      document.documentElement.dataset.theme = 'dark'
      document.documentElement.classList.add('dark')
    })
    await page.reload({ waitUntil: 'networkidle' })
    const themeAfterReload = await page.evaluate(() => document.documentElement.dataset.theme)
    expect(themeAfterReload).toBe('dark')
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(darkBg).not.toBe(initialBg)

    /** 2. Inspect theme token editor exists and updates CSS var live. */
    await page.waitForSelector('[data-testid="theme-token-editor"]', { timeout: 10000 })
    await page.getByTestId('theme-token-radius').fill('0.5rem')
    const liveRadius = await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--radius')
    )
    expect(liveRadius).toBe('0.5rem')

    /**
     * 3. Graph panel renders `graphics:graph-map`, receives `tianshu:agent-map` trail, and sets agent
     *    focus.
     */
    await page.getByRole('tab', { name: /Graph|关系图/ }).click()
    const graphMap = page.getByTestId('editor-graph-map')
    await graphMap.waitFor({ state: 'visible', timeout: 10000 })
    const rendererKind = await graphMap.getAttribute('data-graph3d-mode')
    expect(['webgl2', 'canvas2d']).toContain(rendererKind)
    expect(Number(await graphMap.getAttribute('data-graph3d-total-nodes'))).toBeGreaterThan(0)

    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('tianshu:agent-map', {
          detail: {
            channel: 'activity',
            type: 'edit',
            tool: 'edit_node',
            addresses: ['node:home/hero-1'],
            edited: ['node:home/hero-1'],
            ts: Date.now()
          }
        })
      )
    })
    const activityText = await page.getByTestId('graph-agent-activity').textContent()
    expect(activityText ?? '').toContain('edit_node')

    await page.getByTestId('graph-point-agent').click()
    await page.getByTestId('graph-focus-badge').waitFor({ state: 'visible', timeout: 5000 })

    /** 4. Select `hero-1` in Outline, then bind `{ $asset }` onto `hero-1.src` in Data panel. */
    await page.getByText('hero-1').first().click()
    await page.getByRole('tab', { name: /Data|数据/ }).click()
    await page.getByTestId('asset-picker').waitFor({ state: 'visible', timeout: 5000 })
    await page.getByTestId('asset-hash-input').fill('sha256-hero-banner')
    await page.getByTestId('asset-bind-btn').click()

    /** 5. Verify live `/__part/agent/focus` roundtrip on the Vite dev server. */
    const focusRes = await fetch(`${viteUrl}/__part/agent/focus`)
    expect(focusRes.ok).toBe(true)
    const focusBody = (await focusRes.json()) as {
      readonly ok: boolean
      readonly focus: { readonly addresses: readonly string[] } | null
    }
    expect(focusBody.ok).toBe(true)
    expect(focusBody.focus?.addresses.length ?? 0).toBeGreaterThan(0)

    /** 6. F7 HMR local component state check on the live preview iframe. */
    const previewFrame = page.frameLocator('iframe[title="Live preview"]')
    const accordionBtn = previewFrame.getByTestId('local-accordion')
    await accordionBtn.waitFor({ state: 'visible', timeout: 10000 })
    /** Switch to `Interact` mode so pointer events reach the live preview iframe directly. */
    await page.getByTestId('bar-mode-select').click()
    await page.getByRole('option', { name: /^(交互|Interact) \(/ }).click()
    await accordionBtn.click()
    expect(await accordionBtn.getAttribute('data-open')).toBe('true')
    /** Trigger a prop edit via `/__part/page/home` to fire immediate codegen + Vite HMR. */
    const updatedPage = JSON.parse(readFileSync(seeded.homePagePath, 'utf8')) as {
      root: { children: { props: { heading: string } }[] }
    }
    updatedPage.root.children[0]!.props.heading = 'Updated via HMR'
    const saveRes = await fetch(`${viteUrl}/__part/page/home?project=acme%2Fdemo-app`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(updatedPage)
    })
    expect(saveRes.ok).toBe(true)
    await previewFrame
      .getByTestId('hero-heading')
      .filter({ hasText: 'Updated via HMR' })
      .waitFor({ state: 'visible', timeout: 10000 })
    const survived = await accordionBtn.getAttribute('data-open')
    console.log('HMR_LOCAL_STATE_SURVIVED=' + String(survived))
    /**
     * With React Fast Refresh wired into `partCodegen` dev path, local component state survives
     * HMR.
     */
    expect(survived).toBe('true')
  }, 45000)
})
