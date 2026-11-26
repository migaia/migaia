import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { buildGraph, generate, scanProject } from '../src/index.ts'
import { partCodegen } from '../src/vite/index.ts'
import { buildTestViteAliases } from './helpers/vite-aliases.ts'

/** Repo root used to load root Vite, Playwright Chromium, and built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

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
})
