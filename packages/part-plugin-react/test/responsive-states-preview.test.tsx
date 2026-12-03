/**
 * End-to-end Chromium proof of responsive `@media` overrides (1280 vs 390), `node-styles.css` scope
 * classes, dev-only live interaction-state preview over `window.postMessage` (`hover`, `disabled`,
 * `loading`, `empty`), live `aria-label` `$t` catalog replacement, and prod stripping.
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, nodeStyleScopeClass, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import {
  PREVIEW_STATE_CLEAR_MESSAGE_TYPE,
  PREVIEW_STATE_MESSAGE_TYPE
} from '../src/runtime/index.ts'
import { buildTestViteAliases } from './helpers/vite-aliases.ts'

/** Repo root used to load root Vite and Playwright Chromium. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary workspace directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a temporary project with button, flex list, messages, responsive, and states metadata. */
function createPreviewProject(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'part-react-states-')))
  temps.push(dir)
  mkdirSync(join(dir, 'messages'), { recursive: true })
  mkdirSync(join(dir, 'parts', 'action-btn'), { recursive: true })
  mkdirSync(join(dir, 'parts', 'data-list'), { recursive: true })
  mkdirSync(join(dir, 'pages'), { recursive: true })

  writeFileSync(join(dir, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'demo' }))
  writeFileSync(
    join(dir, 'messages', 'common.ts'),
    [
      "import { defineMessages } from '@migaia/part-host'",
      'export const commonMessages = {',
      '  en: {',
      "    'btn.label': 'Reload',",
      "    'btn.aria': 'Reload orders'",
      '  },',
      '  zh: {',
      "    'btn.label': '刷新订单',",
      "    'btn.aria': '重新加载订单'",
      '  }',
      '} as const',
      "export default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })",
      ''
    ].join('\n')
  )
  writeFileSync(
    join(dir, 'parts', 'action-btn', 'index.tsx'),
    [
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'ActionBtn', marker: 'attrs', props: { label: 'string', disabled: 'boolean' }, events: [] })",
      'export function ActionBtn(props: { readonly label?: string; readonly disabled?: boolean } & IRootProps) {',
      '  return <button type="button" disabled={props.disabled} className={props.className} style={props.style} {...(props.attrs as object)}>{props.label}</button>',
      '}',
      ''
    ].join('\n')
  )
  writeFileSync(
    join(dir, 'parts', 'data-list', 'index.tsx'),
    [
      "import { definePart, type IRootProps } from '@migaia/part-host'",
      "export default definePart({ component: 'DataList', container: true, marker: 'attrs', props: { rows: 'array', loading: 'boolean' }, events: [] })",
      'export function DataList(props: { readonly rows?: readonly unknown[]; readonly loading?: boolean; readonly children?: unknown } & IRootProps) {',
      '  return (',
      '    <div className={props.className} style={props.style} {...(props.attrs as object)}>',
      '      {props.loading ? <span data-testid="loading-indicator">loading</span> : (props.rows?.length ?? 0) === 0 ? <span data-testid="empty-indicator">empty</span> : <span data-testid="row-count">{props.rows?.length}</span>}',
      '      {props.children as any}',
      '    </div>',
      '  )',
      '}',
      ''
    ].join('\n')
  )
  writeFileSync(
    join(dir, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      route: '/',
      root: {
        id: 'list',
        part: 'data-list',
        className: 'base-flex-row',
        props: { rows: [{ id: 1 }, { id: 2 }] },
        responsive: {
          mobile: {
            className: 'flex-col',
            layout: { direction: 'column' }
          }
        },
        children: [
          {
            id: 'reload',
            part: 'action-btn',
            props: { label: { $t: 'btn.label' } },
            aria: { label: { $t: 'btn.aria' } },
            states: {
              hover: {
                className: 'opacity-50',
                style: { opacity: '0.5' }
              }
            }
          },
          {
            id: 'hide-mobile',
            part: 'action-btn',
            props: { label: 'Secondary' },
            responsive: {
              mobile: { hidden: true }
            }
          }
        ]
      }
    })
  )
  return dir
}

describe('responsive scope classes, dev state preview hook, and prod stripping', () => {
  it('emits scope classes and dev preview hooks in dev, and strips every dev hook in prod', async () => {
    const projectDir = createPreviewProject()
    const project = await scanProject(projectDir)
    const graph = buildGraph(project)

    /** Dev codegen output directory. */
    const devOut = join(projectDir, '.gen-dev')
    generate(project, graph, { outDir: devOut, dev: true }, reactTarget)
    const devPage = readFileSync(join(devOut, 'pages', 'orders.tsx'), 'utf8')
    const devWiring = readFileSync(join(devOut, 'wiring.ts'), 'utf8')

    expect(devPage).toContain(nodeStyleScopeClass('orders', 'list'))
    expect(devPage).toContain(nodeStyleScopeClass('orders', 'reload'))
    expect(devPage).toContain('max-sm:flex-col')
    expect(devPage).toContain('hover:opacity-50')
    expect(devPage).toContain('usePreviewState("reload")')
    expect(devPage).toContain('resolvePreviewStateProps')
    expect(devWiring).toContain('import.meta.hot.accept(')
    expect(devWiring).toContain('replaceNamespaceCatalog("common"')

    /** Prod codegen output directory. */
    const prodOut = join(projectDir, '.gen-prod')
    generate(project, graph, { outDir: prodOut, dev: false }, reactTarget)
    const prodPage = readFileSync(join(prodOut, 'pages', 'orders.tsx'), 'utf8')
    const prodWiring = readFileSync(join(prodOut, 'wiring.ts'), 'utf8')

    expect(prodPage).toContain(nodeStyleScopeClass('orders', 'list'))
    expect(prodPage).toContain(nodeStyleScopeClass('orders', 'reload'))
    expect(prodPage).toContain('max-sm:flex-col')
    expect(prodPage).toContain('hover:opacity-50')
    expect(prodPage).not.toContain('usePreviewState')
    expect(prodPage).not.toContain('data-preview-state')
    expect(prodPage).not.toContain('data-node')
    expect(prodWiring).not.toContain('import.meta.hot')
  })

  it('applies responsive media CSS, postMessage preview states, and live catalog replacement in Chromium', async () => {
    const projectDir = createPreviewProject()
    const project = await scanProject(projectDir)
    const graph = buildGraph(project)
    const devOut = join(projectDir, '.generated')
    generate(project, graph, { outDir: devOut, dev: true }, reactTarget)

    writeFileSync(
      join(projectDir, 'base.css'),
      '@layer utilities { .base-flex-row { display: flex; flex-direction: row; gap: 24px; align-items: center; } }\n'
    )
    writeFileSync(
      join(projectDir, 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="/base.css" /></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>'
    )
    writeFileSync(
      join(projectDir, 'main.tsx'),
      [
        `import { createRoot } from 'react-dom/client'`,
        `import { App } from './.generated/app.tsx'`,
        `import { i18n } from './.generated/wiring.ts'`,
        `i18n.setLocale('zh')`,
        `;(window as unknown as { __i18n: typeof i18n }).__i18n = i18n`,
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
          newPage: (opts?: {
            readonly viewport?: { readonly width: number; readonly height: number }
          }) => Promise<{
            goto: (url: string) => Promise<void>
            setViewportSize: (size: {
              readonly width: number
              readonly height: number
            }) => Promise<void>
            on: (event: string, listener: (arg: unknown) => void) => void
            evaluate: <T, A = undefined>(fn: (arg: A) => T, arg?: A) => Promise<T>
            waitForFunction: (
              fn: () => boolean,
              arg?: unknown,
              opts?: { readonly timeout?: number }
            ) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    const server = await vite.createServer({
      root: projectDir,
      logLevel: 'error',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, projectDir] } },
      resolve: { alias: buildTestViteAliases() }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
      const pageErrors: string[] = []
      page.on('pageerror', (err) => pageErrors.push(String(err)))
      await page.goto(server.resolvedUrls!.local[0]!)
      try {
        await page.waitForFunction(
          () => Boolean(document.querySelector('[data-node="reload"]')),
          undefined,
          { timeout: 5000 }
        )
      } catch (err) {
        if (pageErrors.length > 0)
          throw new Error(`pageerror: ${pageErrors.join(' | ')}`, { cause: err })
        throw err
      }
      expect(pageErrors).toEqual([])

      // 1. Base desktop (1280): flex-row, gap 24px, align-items center, hide-mobile visible.
      const desktop = await page.evaluate(() => {
        const list = document.querySelector('[data-node="list"]')!
        const hidden = document.querySelector('[data-node="hide-mobile"]')!
        const reload = document.querySelector('[data-node="reload"]') as HTMLButtonElement
        return {
          dir: getComputedStyle(list).flexDirection,
          gap: getComputedStyle(list).rowGap,
          align: getComputedStyle(list).alignItems,
          hiddenDisplay: getComputedStyle(hidden).display,
          text: reload.textContent,
          ariaLabel: reload.getAttribute('aria-label'),
          disabled: reload.disabled
        }
      })
      expect(desktop.dir).toBe('row')
      expect(desktop.gap).toBe('24px')
      expect(desktop.align).toBe('center')
      expect(desktop.hiddenDisplay).not.toBe('none')
      expect(desktop.text).toBe('刷新订单')
      expect(desktop.ariaLabel).toBe('重新加载订单')
      expect(desktop.disabled).toBe(false)

      // 2. Mobile viewport (390): unlayered node-styles.css overrides @layer utilities flex-direction -> column and display -> none.
      await page.setViewportSize({ width: 390, height: 800 })
      const mobile = await page.evaluate(() => ({
        dir: getComputedStyle(document.querySelector('[data-node="list"]')!).flexDirection,
        hiddenDisplay: getComputedStyle(document.querySelector('[data-node="hide-mobile"]')!)
          .display
      }))
      expect(mobile.dir).toBe('column')
      expect(mobile.hiddenDisplay).toBe('none')

      // 3. Back to desktop (1280): base styles restore cleanly.
      await page.setViewportSize({ width: 1280, height: 800 })
      const restored = await page.evaluate(() => ({
        dir: getComputedStyle(document.querySelector('[data-node="list"]')!).flexDirection,
        hiddenDisplay: getComputedStyle(document.querySelector('[data-node="hide-mobile"]')!)
          .display
      }))
      expect(restored.dir).toBe('row')
      expect(restored.hiddenDisplay).not.toBe('none')

      // 4. Interaction state preview via `window.postMessage` (hover -> opacity 0.5, disabled -> button.disabled, loading/empty).
      await page.evaluate(
        (msgType) => window.postMessage({ type: msgType, nodeId: 'reload', state: 'hover' }, '*'),
        PREVIEW_STATE_MESSAGE_TYPE
      )
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('[data-node="reload"]')!).opacity === '0.5'
      )

      await page.evaluate(
        (msgType) =>
          window.postMessage({ type: msgType, nodeId: 'reload', state: 'disabled' }, '*'),
        PREVIEW_STATE_MESSAGE_TYPE
      )
      await page.waitForFunction(
        () =>
          (document.querySelector('[data-node="reload"]') as HTMLButtonElement | null)?.disabled ===
          true
      )

      await page.evaluate(
        (msgType) => window.postMessage({ type: msgType, nodeId: 'list', state: 'loading' }, '*'),
        PREVIEW_STATE_MESSAGE_TYPE
      )
      await page.waitForFunction(() =>
        Boolean(document.querySelector('[data-testid="loading-indicator"]'))
      )

      await page.evaluate(
        (msgType) => window.postMessage({ type: msgType, nodeId: 'list', state: 'empty' }, '*'),
        PREVIEW_STATE_MESSAGE_TYPE
      )
      await page.waitForFunction(() =>
        Boolean(document.querySelector('[data-testid="empty-indicator"]'))
      )

      await page.evaluate(
        (clearType) => window.postMessage({ type: clearType }, '*'),
        PREVIEW_STATE_CLEAR_MESSAGE_TYPE
      )
      await page.waitForFunction(
        () =>
          (document.querySelector('[data-node="reload"]') as HTMLButtonElement | null)?.disabled ===
            false && document.querySelector('[data-testid="row-count"]')?.textContent === '2'
      )

      // 5. Live catalog replacement updates text and `aria-label` in place.
      await page.evaluate(() => {
        const runtime = (
          window as unknown as {
            __i18n: {
              replaceNamespaceCatalog: (
                ns: string,
                locales: Readonly<Record<string, Readonly<Record<string, string>>>>
              ) => void
            }
          }
        ).__i18n
        runtime.replaceNamespaceCatalog('common', {
          en: { 'btn.label': 'Reload', 'btn.aria': 'Reload orders' },
          zh: { 'btn.label': '刷新列表', 'btn.aria': '重新刷新列表' }
        })
      })
      await page.waitForFunction(
        () =>
          document.querySelector('[data-node="reload"]')?.textContent === '刷新列表' &&
          document.querySelector('[data-node="reload"]')?.getAttribute('aria-label') ===
            '重新刷新列表'
      )
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30_000)
})
