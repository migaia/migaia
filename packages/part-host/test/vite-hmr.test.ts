import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { buildGraph, executeEditCommand, generate, scanProject } from '../src/index.ts'
import { partCodegen } from '../src/vite/index.ts'
import { buildTestViteAliases } from './helpers/vite-aliases.ts'

/** Repo root used to load root Vite, Playwright Chromium, and built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Hot timestamp older than any written during a test; Vite reads a 13-digit `t` as one. */
const OLDER_STAMP = 1000000000000

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Creates a two-page metadata project for incremental codegen and HMR verification. */
function createTwoPageWorkspace(): {
  readonly ws: string
  readonly projectsRoot: string
  readonly projRoot: string
  readonly outDir: string
} {
  /** Workspace temp root. */
  const ws = mkdtempSync(join(tmpdir(), 'tianshu-hmr-'))
  temps.push(ws)
  /** Projects directory scanned by `partCodegen`. */
  const projectsRoot = join(ws, 'projects')
  /** Demo app project root. */
  const projRoot = join(projectsRoot, 'acme', 'demo')
  /** Generated dev output root. */
  const outDir = join(ws, '.generated')

  mkdirSync(join(projRoot, 'stores'), { recursive: true })
  mkdirSync(join(projRoot, 'effects'), { recursive: true })
  mkdirSync(join(projRoot, 'parts', 'counter-box'), { recursive: true })
  mkdirSync(join(projRoot, 'pages'), { recursive: true })

  writeFileSync(
    join(projRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'demo' })
  )
  writeFileSync(
    join(projRoot, 'stores', 'counter.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { count: 0 }\n`
  )
  writeFileSync(
    join(projRoot, 'effects', 'inc.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runInc', reads: ['counter'], writes: ['counter'], resources: [] })\nexport function runInc(ctx: any) { ctx.stores.counter.setField('count', ctx.stores.counter.get().count + 1) }\n`
  )
  writeFileSync(
    join(projRoot, 'parts', 'counter-box', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'CounterBox', props: { title: 'string', count: 'number' }, events: ['inc'] })`,
      `export function CounterBox(props: { readonly title?: string; readonly count?: number; readonly onInc?: () => void }) {`,
      `  return <div><h1 data-testid="title">{props.title}</h1><span data-testid="count">{props.count}</span><button data-testid="inc" onClick={props.onInc}>+</button></div>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(projRoot, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'home-box',
        part: 'counter-box',
        props: { title: 'Initial Title' },
        bind: { count: { store: 'counter', select: 'count' } },
        on: { inc: 'inc' }
      }
    })
  )
  writeFileSync(
    join(projRoot, 'pages', 'about.json'),
    JSON.stringify({
      id: 'about',
      route: '/about',
      root: {
        id: 'about-box',
        part: 'counter-box',
        props: { title: 'About Page', count: 0 }
      }
    })
  )
  return { ws, projectsRoot, projRoot, outDir }
}

/** Rewrites the home page of `projRoot` with the title `title`. */
function writeHomeTitle(projRoot: string, title: string): void {
  writeFileSync(
    join(projRoot, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'home-box',
        part: 'counter-box',
        props: { title },
        bind: { count: { store: 'counter', select: 'count' } },
        on: { inc: 'inc' }
      }
    })
  )
}

describe('dev incremental codegen and HMR state preservation', () => {
  it('rewrites only the edited page file on page metadata edits and rewrites zero files on material-only edits', async () => {
    const { projRoot, outDir } = createTwoPageWorkspace()
    const reactTarget = await loadReactTarget()

    /** Initial generation writes all files. */
    const p1 = await scanProject(projRoot)
    const g1 = buildGraph(p1)
    const first = generate(p1, g1, { outDir, dev: true }, reactTarget)
    expect(first.length).toBeGreaterThanOrEqual(4)

    /** Snapshot mtime of untouched sibling files before editing `home.json`. */
    const aboutFile = join(outDir, 'pages', 'about.tsx')
    const wiringFile = join(outDir, 'wiring.ts')
    const appFile = join(outDir, 'app.tsx')
    const aboutBefore = readFileSync(aboutFile, 'utf8')
    const wiringBefore = readFileSync(wiringFile, 'utf8')
    const appBefore = readFileSync(appFile, 'utf8')
    const aboutMtime = statSync(aboutFile).mtimeMs
    const wiringMtime = statSync(wiringFile).mtimeMs

    // Edit page metadata (`home.json` title prop) -> only `pages/home.tsx` changes.
    writeFileSync(
      join(projRoot, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-box',
          part: 'counter-box',
          props: { title: 'Updated Title' },
          bind: { count: { store: 'counter', select: 'count' } },
          on: { inc: 'inc' }
        }
      })
    )
    const p2 = await scanProject(projRoot)
    const g2 = buildGraph(p2)
    const afterPageEdit = generate(p2, g2, { outDir, dev: true }, reactTarget)
    expect(afterPageEdit).toEqual([join(outDir, 'pages', 'home.tsx')])
    expect(readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')).toContain('Updated Title')
    expect(readFileSync(aboutFile, 'utf8')).toBe(aboutBefore)
    expect(readFileSync(wiringFile, 'utf8')).toBe(wiringBefore)
    expect(readFileSync(appFile, 'utf8')).toBe(appBefore)
    expect(statSync(aboutFile).mtimeMs).toBe(aboutMtime)
    expect(statSync(wiringFile).mtimeMs).toBe(wiringMtime)

    // Edit only material implementation (`effects/inc.ts` body, config unchanged) -> 0 files written.
    writeFileSync(
      join(projRoot, 'effects', 'inc.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runInc', reads: ['counter'], writes: ['counter'], resources: [] })\nexport function runInc(ctx: any) { ctx.stores.counter.setField('count', ctx.stores.counter.get().count + 2) }\n`
    )
    const p3 = await scanProject(projRoot)
    const g3 = buildGraph(p3)
    const afterMaterialEdit = generate(p3, g3, { outDir, dev: true }, reactTarget)
    expect(afterMaterialEdit).toEqual([])
  })

  it('updates a live dev page on metadata edit without full reload while preserving store state', async () => {
    const { ws, projectsRoot, projRoot, outDir } = createTwoPageWorkspace()
    const reactTarget = await loadReactTarget()

    writeFileSync(
      join(ws, 'index.html'),
      `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(ws, 'main.tsx'),
      [
        `import { createRoot } from 'react-dom/client'`,
        `import { Page_home } from './.generated/acme/demo/pages/home.tsx'`,
        `(window as any).__hmrSentinel = 'alive'`,
        `const root = createRoot(document.getElementById('root')!)`,
        `root.render(<Page_home />)`,
        `if (import.meta.hot) {`,
        `  import.meta.hot.accept('./.generated/acme/demo/pages/home.tsx', (mod) => {`,
        `    if (mod?.Page_home) root.render(<mod.Page_home />)`,
        `  })`,
        `}`,
        ''
      ].join('\n')
    )

    /** Root Vite and Playwright modules. */
    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    const playwright = rootRequire('@playwright/test') as {
      readonly chromium: {
        launch: (opts: { readonly headless: boolean }) => Promise<{
          newPage: () => Promise<{
            goto: (url: string) => Promise<void>
            click: (sel: string) => Promise<void>
            textContent: (sel: string) => Promise<string | null>
            evaluate: <T>(expr: string) => Promise<T>
            waitForFunction: (
              expr: string,
              arg?: unknown,
              opts?: { readonly timeout?: number }
            ) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    /** Vite dev server hosting `partCodegen`. */
    const server = await vite.createServer({
      root: ws,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, ws] } },
      plugins: [partCodegen({ projectsRoot, outDir, target: reactTarget })],
      resolve: {
        alias: buildTestViteAliases()
      }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const url = server.resolvedUrls?.local[0]
      expect(url).toBeTruthy()
      const page = await browser.newPage()
      await page.goto(url!)
      await page.waitForFunction(
        `document.querySelector('[data-testid="title"]')?.textContent === 'Initial Title'`
      )

      // Mutate store state twice -> count becomes 2.
      await page.click('[data-testid="inc"]')
      await page.click('[data-testid="inc"]')
      expect(await page.textContent('[data-testid="count"]')).toBe('2')

      // Edit page metadata on disk -> Vite HMR updates title without reloading page or losing store count.
      writeFileSync(
        join(projRoot, 'pages', 'home.json'),
        JSON.stringify({
          id: 'home',
          route: '/',
          root: {
            id: 'home-box',
            part: 'counter-box',
            props: { title: 'Hot Updated Title' },
            bind: { count: { store: 'counter', select: 'count' } },
            on: { inc: 'inc' }
          }
        })
      )
      await page.waitForFunction(
        `document.querySelector('[data-testid="title"]')?.textContent === 'Hot Updated Title'`,
        undefined,
        { timeout: 10000 }
      )
      expect(await page.textContent('[data-testid="count"]')).toBe('2')
      expect(await page.evaluate<string | undefined>('window.__hmrSentinel')).toBe('alive')
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)

  it('hot-updates messages catalog edits in place without reloading the preview window', async () => {
    const ws = realpathSync(mkdtempSync(join(tmpdir(), 'tianshu-i18n-hmr-')))
    temps.push(ws)
    const projectsRoot = join(ws, 'projects')
    const projRoot = join(projectsRoot, 'acme', 'demo')
    const outDir = join(ws, '.generated')
    const reactTarget = await loadReactTarget()

    mkdirSync(join(projRoot, 'messages'), { recursive: true })
    mkdirSync(join(projRoot, 'parts', 'action-btn'), { recursive: true })
    mkdirSync(join(projRoot, 'pages'), { recursive: true })

    writeFileSync(
      join(projRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'demo' })
    )
    writeFileSync(
      join(projRoot, 'messages', 'common.ts'),
      [
        "import { defineMessages } from '@migaia/part-host'",
        'export const commonMessages = {',
        '  en: {',
        "    'orders.reload': 'Reload'",
        '  },',
        '  zh: {',
        "    'orders.reload': '刷新订单'",
        '  }',
        '} as const',
        "export default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })",
        ''
      ].join('\n')
    )
    writeFileSync(
      join(projRoot, 'parts', 'action-btn', 'index.tsx'),
      [
        "import { definePart, type IRootProps } from '@migaia/part-host'",
        "export default definePart({ component: 'ActionBtn', marker: 'attrs', props: { label: 'string' }, events: [] })",
        'export function ActionBtn(props: { readonly label?: string } & IRootProps) {',
        '  return <button type="button" {...(props.attrs as object)}>{props.label}</button>',
        '}',
        ''
      ].join('\n')
    )
    writeFileSync(
      join(projRoot, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'reload',
          part: 'action-btn',
          props: { label: { $t: 'orders.reload' } }
        }
      })
    )
    writeFileSync(
      join(ws, 'index.html'),
      '<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>'
    )
    writeFileSync(
      join(ws, 'main.tsx'),
      [
        `import { createRoot } from 'react-dom/client'`,
        `import { Page_home } from './.generated/acme/demo/pages/home.tsx'`,
        `import { i18n } from './.generated/acme/demo/wiring.ts'`,
        `i18n.setLocale('zh')`,
        `;(window as unknown as { __hmrSentinel: string }).__hmrSentinel = 'alive'`,
        `const root = createRoot(document.getElementById('root')!)`,
        `root.render(<Page_home />)`,
        `if (import.meta.hot) {`,
        `  import.meta.hot.accept('./.generated/acme/demo/pages/home.tsx', (mod) => {`,
        `    if (mod?.Page_home) root.render(<mod.Page_home />)`,
        `  })`,
        `}`,
        ''
      ].join('\n')
    )

    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    const playwright = rootRequire('@playwright/test') as {
      readonly chromium: {
        launch: (opts: { readonly headless: boolean }) => Promise<{
          newPage: () => Promise<{
            goto: (url: string) => Promise<void>
            evaluate: <T>(expr: string) => Promise<T>
            waitForFunction: (
              expr: string,
              arg?: unknown,
              opts?: { readonly timeout?: number }
            ) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    const server = await vite.createServer({
      root: ws,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, ws] } },
      plugins: [partCodegen({ projectsRoot, outDir, target: reactTarget })],
      resolve: { alias: buildTestViteAliases() }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const url = server.resolvedUrls?.local[0]
      expect(url).toBeTruthy()
      const page = await browser.newPage()
      await page.goto(url!)
      await page.waitForFunction(
        `document.querySelector('[data-node="reload"]')?.textContent === '刷新订单'`
      )

      // Update existing `$t` text in `messages/common.ts` via `set-i18n-text` -> updates live without reload.
      executeEditCommand(projRoot, 'set-i18n-text', {
        page: 'home',
        nodeId: 'reload',
        target: { kind: 'prop', name: 'label' },
        values: { zh: '刷新列表' }
      })
      await page.waitForFunction(
        `document.querySelector('[data-node="reload"]')?.textContent === '刷新列表'`,
        undefined,
        { timeout: 10000 }
      )
      expect(await page.evaluate<string | undefined>('window.__hmrSentinel')).toBe('alive')

      // Bind new `$t` key on `aria.label` -> updates `aria-label` attribute live without reload.
      executeEditCommand(projRoot, 'set-i18n-text', {
        page: 'home',
        nodeId: 'reload',
        target: { kind: 'aria', name: 'label' },
        values: { zh: '重新加载订单', en: 'Reload orders' }
      })
      await page.waitForFunction(
        `document.querySelector('[data-node="reload"]')?.getAttribute('aria-label') === '重新加载订单'`,
        undefined,
        { timeout: 10000 }
      )
      expect(await page.evaluate<string | undefined>('window.__hmrSentinel')).toBe('alive')
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)

  it('serializes concurrent POST /__part/edit set-i18n-text requests when creating messages/common.ts for the first time', async () => {
    const ws = realpathSync(mkdtempSync(join(tmpdir(), 'tianshu-i18n-first-create-')))
    temps.push(ws)
    const projectsRoot = join(ws, 'projects')
    const projRoot = join(projectsRoot, 'acme', 'demo')
    const outDir = join(ws, '.generated')
    const reactTarget = await loadReactTarget()

    // Intentionally start with ZERO `messages/*.ts` files (`wiring.ts` has no `i18n` export).
    mkdirSync(join(projRoot, 'parts', 'action-btn'), { recursive: true })
    mkdirSync(join(projRoot, 'pages'), { recursive: true })
    writeFileSync(
      join(projRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'demo' })
    )
    writeFileSync(
      join(projRoot, 'parts', 'action-btn', 'index.tsx'),
      [
        "import { definePart, type IRootProps } from '@migaia/part-host'",
        "export default definePart({ component: 'ActionBtn', props: { label: 'string' }, events: [] })",
        'export function ActionBtn(props: { readonly label?: string } & IRootProps) {',
        '  return <button type="button" {...(props.attrs as object)}>{props.label ?? \'Click me\'}</button>',
        '}',
        ''
      ].join('\n')
    )
    writeFileSync(
      join(projRoot, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'action-btn-1',
          part: 'action-btn',
          props: { label: 'Click me' }
        }
      })
    )
    writeFileSync(
      join(ws, 'index.html'),
      '<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>'
    )
    writeFileSync(
      join(ws, 'main.tsx'),
      [
        `import { createRoot } from 'react-dom/client'`,
        `import { App } from './.generated/acme/demo/app.tsx'`,
        `createRoot(document.getElementById('root')!).render(<App />)`,
        ''
      ].join('\n')
    )

    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    const playwright = rootRequire('@playwright/test') as {
      readonly chromium: {
        launch: (opts: { readonly headless: boolean }) => Promise<{
          newPage: () => Promise<{
            goto: (url: string) => Promise<void>
            on: (event: string, listener: (arg: unknown) => void) => void
            waitForFunction: (
              expr: string,
              arg?: unknown,
              opts?: { readonly timeout?: number }
            ) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    const server = await vite.createServer({
      root: ws,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, ws] } },
      plugins: [partCodegen({ projectsRoot, outDir, target: reactTarget })],
      resolve: { alias: buildTestViteAliases() }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const url = server.resolvedUrls?.local[0]
      expect(url).toBeTruthy()
      const page = await browser.newPage()
      const pageErrors: string[] = []
      page.on('pageerror', (err) => pageErrors.push(String(err)))
      await page.goto(url!)
      await page.waitForFunction(
        `document.querySelector('[data-node="action-btn-1"]')?.textContent === 'Click me'`
      )

      // Fire back-to-back concurrent `set-i18n-text` edits (blur zh -> blur en) creating `messages/common.ts` from scratch.
      const editEndpoint = new URL('/__part/edit', url!).href
      const [res1, res2] = await Promise.all([
        fetch(editEndpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            command: 'set-i18n-text',
            payload: {
              page: 'home',
              nodeId: 'action-btn-1',
              target: { kind: 'prop', name: 'label' },
              values: { zh: 'Run Action', en: 'Click now' }
            }
          })
        }),
        fetch(editEndpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            command: 'set-i18n-text',
            payload: {
              page: 'home',
              nodeId: 'action-btn-1',
              target: { kind: 'prop', name: 'label' },
              values: { zh: 'Run Action', en: 'Run Action' }
            }
          })
        })
      ])
      const json1 = (await res1.json()) as { readonly ok?: boolean; readonly refreshError?: string }
      const json2 = (await res2.json()) as { readonly ok?: boolean; readonly refreshError?: string }
      expect(json1.ok).toBe(true)
      expect(json1.refreshError).toBeUndefined()
      expect(json2.ok).toBe(true)
      expect(json2.refreshError).toBeUndefined()

      // Verify `/__part/state` exposes extracted `config.locales` on `messages` units matching cloud workspace parity.
      const stateRes = await fetch(new URL('/__part/state', url!).href)
      const stateJson = (await stateRes.json()) as {
        readonly units?: readonly {
          readonly kind: string
          readonly id: string
          readonly config?: { readonly locales?: Record<string, Record<string, string>> }
        }[]
      }
      const msgUnit = stateJson.units?.find((u) => u.kind === 'messages' && u.id === 'common')
      // HTTP does not keep the order of two concurrent requests, so the server may apply either
      // edit last. Serialized edits leave exactly one request's values whole, never a mix.
      /** Final English label; it names which edit the server applied last. */
      const finalEn = msgUnit?.config?.locales?.en?.['home.action-btn-1.label']
      expect(['Click now', 'Run Action']).toContain(finalEn)
      expect(msgUnit?.config?.locales).toEqual({
        en: { 'home.action-btn-1.label': finalEn },
        zh: { 'home.action-btn-1.label': 'Run Action' }
      })

      await page.waitForFunction(
        `document.querySelector('[data-node="action-btn-1"]')?.textContent === ${JSON.stringify(finalEn)}`,
        undefined,
        { timeout: 10000 }
      )
      expect(pageErrors).toEqual([])
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)
  it('serves an older hot version that imports itself, not a newer version', async () => {
    const { ws, projectsRoot, projRoot, outDir } = createTwoPageWorkspace()
    const reactTarget = await loadReactTarget()
    /** Root Vite module. */
    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    /** Real workspace path, so Vite serves the generated files without a symlinked root. */
    const root = realpathSync(ws)
    /** Vite dev server hosting `partCodegen` and React Fast Refresh. */
    const server = await vite.createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, root] } },
      plugins: [partCodegen({ projectsRoot, outDir, target: reactTarget })],
      resolve: { alias: buildTestViteAliases() }
    })
    try {
      await server.listen()
      /** Generated home page module URL. */
      const pageUrl = `${server.resolvedUrls?.local[0]}.generated/acme/demo/pages/home.tsx`
      expect(await (await fetch(pageUrl)).text()).toContain('Initial Title')
      // A hot edit gives the page a hot timestamp newer than the version requested below.
      writeFileSync(
        join(projRoot, 'pages', 'home.json'),
        JSON.stringify({
          id: 'home',
          route: '/',
          root: {
            id: 'home-box',
            part: 'counter-box',
            props: { title: 'Hot Updated Title' },
            bind: { count: { store: 'counter', select: 'count' } },
            on: { inc: 'inc' }
          }
        })
      )
      await expect
        .poll(async () => (await fetch(pageUrl)).text(), { timeout: 10_000 })
        .toContain('Hot Updated Title')
      /** An older hot version, as the browser fetches it for an update still queued. */
      const older = await (await fetch(`${pageUrl}?t=${OLDER_STAMP}`)).text()
      /** Every stamped import of the page itself inside that version. */
      const selfImports = older.match(/"[^"]*\/pages\/home\.tsx\?t=\d+"/g) ?? []
      expect(selfImports.length).toBeGreaterThan(0)
      for (const spec of selfImports) expect(spec).toContain(`home.tsx?t=${OLDER_STAMP}"`)
    } finally {
      await server.close()
    }
  }, 60_000)

  it('serves an older hot update as it was when it was sent, and imports as they are now', async () => {
    const { ws, projectsRoot, projRoot, outDir } = createTwoPageWorkspace()
    const reactTarget = await loadReactTarget()
    /** Root Vite module. */
    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
        moduleGraph: {
          getModulesByFile: (
            file: string
          ) => Iterable<{ readonly lastHMRTimestamp: number }> | undefined
        }
      }>
    }
    /** Real workspace path, so Vite serves the generated files without a symlinked root. */
    const root = realpathSync(ws)
    /** Vite dev server hosting `partCodegen` and React Fast Refresh. */
    const server = await vite.createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, root] } },
      plugins: [partCodegen({ projectsRoot, outDir, target: reactTarget })],
      resolve: { alias: buildTestViteAliases() }
    })
    try {
      await server.listen()
      /** Generated home page module URL. */
      const pageUrl = `${server.resolvedUrls?.local[0]}.generated/acme/demo/pages/home.tsx`
      /** Generated home page file. */
      const pageFile = join(realpathSync(outDir), 'acme', 'demo', 'pages', 'home.tsx')
      expect(await (await fetch(pageUrl)).text()).toContain('Initial Title')
      writeHomeTitle(projRoot, 'First Edit Title')
      await expect
        .poll(async () => (await fetch(pageUrl)).text(), { timeout: 10_000 })
        .toContain('First Edit Title')
      /** Hot timestamp of the update sent for the first edit. */
      const firstStamp = [...(server.moduleGraph.getModulesByFile(pageFile) ?? [])][0]!
        .lastHMRTimestamp
      expect(firstStamp).toBeGreaterThan(0)
      writeHomeTitle(projRoot, 'Second Edit Title')
      await expect
        .poll(async () => (await fetch(pageUrl)).text(), { timeout: 10_000 })
        .toContain('Second Edit Title')
      /** Vite's HMR client, which fetches each hot update. */
      const hmrClient = `${server.resolvedUrls?.local[0]}@vite/client`
      // The HMR client fetches the first update only now, as it does when its update queue lags.
      /** The first update's version, fetched after the second edit. */
      const first = await (
        await fetch(`${pageUrl}?t=${firstStamp}`, { headers: { referer: hmrClient } })
      ).text()
      expect(first).toContain('First Edit Title')
      expect(first).not.toContain('Second Edit Title')
      // After a reload an importer can still name the first stamp; it gets the current page.
      /** The same stamp, imported by the app module instead of the HMR client. */
      const imported = await (
        await fetch(`${pageUrl}?t=${firstStamp}`, {
          headers: { referer: `${server.resolvedUrls?.local[0]}.generated/acme/demo/app.tsx` }
        })
      ).text()
      expect(imported).toContain('Second Edit Title')
    } finally {
      await server.close()
    }
  }, 60_000)
})
