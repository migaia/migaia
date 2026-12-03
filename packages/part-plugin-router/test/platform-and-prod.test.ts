/**
 * Tests for platform router capabilities (redirect query preservation, route metadata title
 * resolution, `getRegisteredRoutes`, localized emitter output) and production bundle dead-code
 * elimination of dev-only debug globals (`__partomLastBlockedNav`, `__partomPrefetchedRoutes`,
 * `__partReads`).
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IPage, IProject, IUnit } from '@migaia/part-host'
import { loadViteModule } from '@migaia/part-host/vite'
import {
  clearPrefetchedRoutes,
  emitRouterApp,
  getRegisteredRoutes,
  resolveActiveRouteTitle,
  resolveRedirectTarget,
  resolveRouteDocumentTitle,
  resolveRouteMatch,
  resolveRouteTitleValue,
  routePrefetchRegistry,
  type IRouteRecord
} from '../src/index.ts'

/** Package directory of `@migaia/part-plugin-router`. */
const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Temporary fixture directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  clearPrefetchedRoutes()
  while (tempDirs.length > 0) {
    /** Temporary directory removed during teardown. */
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a minimal project fixture with optional messages unit and document config. */
function buildTitleProject(pages: readonly IPage[], titleTemplate?: string): IProject {
  /** Message catalog unit enabling `i18n.t(...)` emission in router codegen. */
  const messagesUnit = {
    id: 'nav',
    dir: '/virtual/app/metadata/messages/nav',
    config: { kind: 'messages', defaultLocale: 'en', locales: ['en', 'zh'] }
  } as unknown as IUnit
  /** Units map containing the messages unit. */
  const units = new Map<string, IUnit>([['messages:nav', messagesUnit]])
  return {
    root: '/virtual/app',
    info: { org: 'acme', project: 'demo' },
    config: titleTemplate !== undefined ? { document: { titleTemplate } } : {},
    units,
    unitFiles: new Set(),
    pluginRoots: [],
    pluginRegistry: {} as IProject['pluginRegistry'],
    partIndex: {} as IProject['partIndex'],
    fragments: new Map(),
    pages,
    storeShapes: new Map()
  }
}

/** Recursively collects emitted JavaScript source text under `dir`. */
function readAllJsText(dir: string): string {
  /** Emitted JS source chunks concatenated for substring assertions. */
  const chunks: string[] = []
  /** Pending directories to inspect without recursion depth limits. */
  const stack: string[] = [dir]
  while (stack.length > 0) {
    /** Current directory being scanned. */
    const cur = stack.pop()!
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      /** Absolute child entry path. */
      const full = join(cur, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
        chunks.push(readFileSync(full, 'utf8'))
      }
    }
  }
  return chunks.join('\n')
}

describe('part-plugin-router platform capabilities', () => {
  it('resolveRedirectTarget preserves query string unless redirect specifies its own', () => {
    expect(resolveRedirectTarget('/orders', '?lang=zh')).toBe('/orders?lang=zh')
    expect(resolveRedirectTarget('/orders#top', '?lang=zh')).toBe('/orders?lang=zh#top')
    expect(resolveRedirectTarget('/orders?tab=open', '?lang=zh')).toBe('/orders?tab=open')
    expect(resolveRedirectTarget('/orders', '')).toBe('/orders')
    expect(resolveRedirectTarget('/orders', '?')).toBe('/orders')
  })

  it('resolves static and thunk route titles, match info, and registered routes', () => {
    /** Mutable locale state inspected by thunk title resolvers. */
    let locale: 'en' | 'zh' = 'en'
    /** Sample route table mixing static, thunk, param, and wildcard routes. */
    const routes: readonly IRouteRecord[] = [
      { id: 'shell', path: '/', title: 'Workspace' },
      {
        id: 'orders',
        path: '/orders',
        parent: 'shell',
        title: () => (locale === 'zh' ? '订单' : 'Orders')
      },
      { id: 'order-detail', path: '/orders/:id', parent: 'shell', title: 'Order Detail' },
      { id: 'not-found', path: '*', title: 'Not Found' }
    ]

    routePrefetchRegistry.registerRoutes(routes)
    expect(getRegisteredRoutes()).toHaveLength(4)

    expect(resolveRouteTitleValue(() => '  Trimmed  ')).toBe('Trimmed')
    expect(resolveActiveRouteTitle(routes, '/orders')).toBe('Orders')
    expect(resolveRouteDocumentTitle(routes, '/orders', { titleTemplate: '%s · Portal' })).toBe(
      'Orders · Portal'
    )

    locale = 'zh'
    expect(resolveActiveRouteTitle(routes, '/orders')).toBe('订单')
    expect(resolveRouteDocumentTitle(routes, '/orders', { brand: 'Portal' })).toBe('订单 · Portal')

    /** Matched dynamic detail route info. */
    const detailMatch = resolveRouteMatch(routes, '/orders/ord-7')
    expect(detailMatch.matched).toBe(true)
    expect(detailMatch.isNotFound).toBe(false)
    expect(detailMatch.params.id).toBe('ord-7')
    expect(
      resolveRouteDocumentTitle(routes, '/orders/ord-7', {
        brand: 'Portal',
        resolveSubject: (m) => (m.params.id ? `Order #${m.params.id}` : undefined)
      })
    ).toBe('Order #ord-7 · Portal')

    /** Unmatched wildcard fallback route info. */
    const missingMatch = resolveRouteMatch(routes, '/does-not-exist')
    expect(missingMatch.matched).toBe(false)
    expect(missingMatch.isNotFound).toBe(true)
    expect(
      resolveRouteDocumentTitle(routes, '/does-not-exist', {
        brand: 'Portal',
        notFoundTitle: 'Missing Page'
      })
    ).toBe('Missing Page · Portal')
  })

  it('emitRouterApp emits localized thunk titles and manageTitle={false} with titleTemplate', () => {
    /** Project with localized page.document.title and document.titleTemplate. */
    const project = buildTitleProject(
      [
        {
          id: 'orders',
          path: '/virtual/app/metadata/pages/orders.json',
          route: '/orders',
          document: { title: { $t: 'nav:orders' } },
          root: { id: 'orders-root', part: 'dom:box' }
        },
        {
          id: 'about',
          path: '/virtual/app/metadata/pages/about.json',
          route: '/about',
          title: 'About Us',
          root: { id: 'about-root', part: 'dom:box' }
        }
      ],
      '%s · Portal'
    )
    /** Generated app.tsx source emitted by the router emitter. */
    const code = emitRouterApp(project, '/virtual/app/.generated/app.tsx', 'react-router')
    expect(code).toContain("import { i18n } from './wiring.ts'")
    expect(code).toContain('title: () => i18n.t("nav:orders")')
    expect(code).toContain('title: "About Us"')
    expect(code).toContain('manageTitle={props.manageTitle ?? false}')
  })

  it('strips dev-only debug globals from Vite production bundles', async () => {
    /** Temporary Vite root for production bundle verification. */
    const tempRoot = mkdtempSync(join(tmpdir(), 'part-router-prod-dce-'))
    tempDirs.push(tempRoot)
    /** Entry importing both router debug registries and runtime ResourceRead. */
    const entryFile = join(tempRoot, 'entry.ts')
    /** Output directory receiving Vite's production JS bundle. */
    const outDir = join(tempRoot, 'dist')
    /** Built router runtime entry bundled in production mode. */
    const routerRuntimeEntry = resolve(PKG_DIR, 'dist', 'runtime.js')
    /** Built part-runtime entry bundled in production mode. */
    const runtimeEntry = resolve(PKG_DIR, '..', 'part-runtime', 'dist', 'index.js')

    writeFileSync(
      entryFile,
      [
        `import { leaveGuardRegistry, preloadRoute, routePrefetchRegistry } from ${JSON.stringify(routerRuntimeEntry)}`,
        `import { ResourceRead } from ${JSON.stringify(runtimeEntry)}`,
        'export function runProdSmoke() {',
        '  leaveGuardRegistry.clear()',
        '  routePrefetchRegistry.clear()',
        '  return { preloadRoute, ResourceRead }',
        '}'
      ].join('\n'),
      'utf8'
    )

    /** Workspace Vite runtime loaded via shared host helper. */
    const vite = loadViteModule(PKG_DIR)
    await vite.build({
      root: tempRoot,
      configFile: false,
      logLevel: 'silent',
      mode: 'production',
      define: { 'process.env.NODE_ENV': '"production"' },
      build: {
        outDir,
        emptyOutDir: true,
        minify: true,
        lib: {
          entry: entryFile,
          formats: ['es'],
          fileName: () => 'bundle.js'
        },
        rollupOptions: {
          external: ['react', 'react-dom', 'react/jsx-runtime']
        }
      }
    })

    /** Concatenated production JS bundle contents. */
    const bundle = readAllJsText(outDir)
    expect(bundle.length).toBeGreaterThan(0)
    expect(bundle).not.toContain('__partomLastBlockedNav')
    expect(bundle).not.toContain('__partomPrefetchedRoutes')
    expect(bundle).not.toContain('__partReads')
  }, 30_000)
})
