// @vitest-environment jsdom
import { act, lazy } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReactRouterApp } from '../../part-plugin-router-react-router/src/runtime.tsx'
import { TanstackRouterApp } from '../../part-plugin-router-tanstack/src/runtime.tsx'
import { emitRouterApp, RouterEngine, RouterErrorCode } from '../src/index.ts'
import {
  clearLeaveGuards,
  clearPrefetchedRoutes,
  getLastBlockedNav,
  getPrefetchedRoutes,
  navigateRoute,
  preloadRoute,
  setLeaveGuardBlocked,
  useRouteData,
  useRouterPathname,
  type IRouteRecord
} from '../src/runtime.ts'

/** Enables React 19 `act(...)` flushing inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Active DOM mount point cleaned up after each test. */
let container: HTMLDivElement
/** Active React root unmounted after each test. */
let root: Root

beforeEach(() => {
  clearLeaveGuards()
  clearPrefetchedRoutes()
  window.scrollTo = vi.fn()
  document.title = 'Initial'
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
  clearLeaveGuards()
  clearPrefetchedRoutes()
})

/** Minimal project stub used to test `emitRouterApp` codegen and redirect cycle detection. */
function makeStubProject(pages: readonly Record<string, unknown>[]) {
  return {
    info: { org: 'acme', project: 'demo' },
    config: {},
    units: new Map(),
    pages,
    fragments: new Map(),
    storeShapes: new Map(),
    pluginRegistry: {}
  } as never
}

/** Page displaying loaded route data via `useRouteData()`. */
function LoadedReportPage() {
  /** Data returned by the route's async loader. */
  const data = useRouteData<{ readonly summary: string }>()
  /** Current normalized pathname. */
  const path = useRouterPathname()
  return (
    <div data-testid="report-page" data-path={path}>
      {data?.summary ?? 'empty'}
    </div>
  )
}

/** Simple login landing page used as guard redirect target. */
function LoginPage() {
  return <div data-testid="login-page">Login Required</div>
}

/** Lazy-loaded `/orders` route chunk component. */
function LazyOrdersPage() {
  return <div data-testid="lazy-orders">Orders Chunk</div>
}

/** Lazy-loaded `/settings` route chunk component. */
function LazySettingsPage() {
  return <div data-testid="lazy-settings">Settings Chunk</div>
}

/** Async module loader resolving `LazyOrdersPage`. */
async function loadOrdersModule() {
  return { default: LazyOrdersPage }
}

/** Async module loader resolving `LazySettingsPage`. */
async function loadSettingsModule() {
  return { default: LazySettingsPage }
}

/** Async preload thunk for the `/reports/:slug` route. */
async function preloadReportModule() {
  return { ok: true }
}

/** Async route loader computing report summary from `:slug` param and `?period=` query. */
async function loadReportSummary(ctx: {
  readonly params: Readonly<Record<string, string>>
  readonly query: Readonly<Record<string, string>>
}) {
  return {
    summary: `report:${ctx.params.slug}:${ctx.query.period ?? 'all'}`
  }
}

describe('Route metadata: lazy loading, document title, redirect cycles, guards, loaders, and prefetch', () => {
  it('loads only the active route lazy module on initial render and loads other routes on demand', async () => {
    /** Load spy for the landing `/orders` route. */
    const loadOrders = vi.fn(loadOrdersModule)
    /** Load spy for the secondary `/settings` route. */
    const loadSettings = vi.fn(loadSettingsModule)
    /** Lazy React components wrapping each route module. */
    const LazyOrders = lazy(loadOrders)
    const LazySettings = lazy(loadSettings)

    /** Lazy route table with per-route document titles and preload thunks. */
    const routes: readonly IRouteRecord[] = [
      {
        id: 'orders',
        path: '/orders',
        component: LazyOrders,
        lazy: true,
        title: 'Orders - Tianshu',
        preload: loadOrders
      },
      {
        id: 'settings',
        path: '/settings',
        component: LazySettings,
        lazy: true,
        title: 'Settings - Tianshu',
        preload: loadSettings
      }
    ]

    await act(async () => {
      root.render(<ReactRouterApp routes={routes} mode="memory" initialPath="/orders" />)
    })
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="lazy-orders"]')).not.toBeNull()
    })
    // Initial render loads ONLY the current route chunk, never `/settings`.
    expect(loadOrders).toHaveBeenCalledTimes(1)
    expect(loadSettings).toHaveBeenCalledTimes(0)
    expect(document.title).toBe('Orders - Tianshu')

    // Navigating to `/settings` loads its chunk and updates `document.title`.
    await act(async () => {
      navigateRoute('/settings')
    })
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="lazy-settings"]')).not.toBeNull()
    })
    expect(loadSettings).toHaveBeenCalledTimes(1)
    expect(document.title).toBe('Settings - Tianshu')
  })

  it('throws INVALID_ROUTE during codegen when redirect routes form a cycle and defaults generated App to browser history mode', () => {
    // 1. Direct self-redirect cycle (`/a -> /a`)
    /** Project with self-redirecting route. */
    const selfLoop = makeStubProject([
      {
        id: 'loop',
        route: '/a',
        redirect: '/a',
        path: 'pages/loop.json',
        root: { id: 'r', part: 'box' }
      }
    ])
    expect(() => emitRouterApp(selfLoop, '/tmp/out/app.tsx', RouterEngine['react-router'])).toThrow(
      expect.objectContaining({ source: 'part.router', code: RouterErrorCode.INVALID_ROUTE })
    )

    // 2. Multi-hop redirect cycle (`/a -> /b -> /c -> /a`)
    /** Project with 3-hop redirect cycle. */
    const multiLoop = makeStubProject([
      {
        id: 'a',
        route: '/a',
        redirect: '/b',
        path: 'pages/a.json',
        root: { id: 'r', part: 'box' }
      },
      {
        id: 'b',
        route: '/b',
        redirect: '/c',
        path: 'pages/b.json',
        root: { id: 'r', part: 'box' }
      },
      { id: 'c', route: '/c', redirect: '/a', path: 'pages/c.json', root: { id: 'r', part: 'box' } }
    ])
    expect(() => emitRouterApp(multiLoop, '/tmp/out/app.tsx', RouterEngine.tanstack)).toThrow(
      expect.objectContaining({ source: 'part.router', code: RouterErrorCode.INVALID_ROUTE })
    )

    // 3. Valid acyclic project emits `React.lazy`, `ROUTE_PRELOADERS`, and defaults `mode` to `'browser'`.
    /** Valid project with landing page and secondary lazy page. */
    const valid = makeStubProject([
      {
        id: 'home',
        route: '/',
        title: 'Home',
        path: 'pages/home.json',
        root: { id: 'r', part: 'box' }
      },
      {
        id: 'reports',
        route: '/reports',
        title: 'Reports',
        path: 'pages/reports.json',
        root: { id: 'r', part: 'box' }
      }
    ])
    /** Generated app entry source. */
    const code = emitRouterApp(valid, '/tmp/out/app.tsx', RouterEngine['react-router'])
    expect(code).toContain("mode={props.mode ?? 'browser'}")
    expect(code).toContain('const Lazy_reports = lazy(')
    expect(code).toContain('"/reports": load_reports')
  })

  it('executes route guards, loaders, leave guards, and prefetch consistently across React Router and TanStack Router', async () => {
    for (const RouterApp of [ReactRouterApp, TanstackRouterApp] as const) {
      clearLeaveGuards()
      clearPrefetchedRoutes()

      /** Mutable auth state consulted by route guard. */
      let authed = false
      /** Preload spy for `/reports/:slug`. */
      const preloadSpy = vi.fn(preloadReportModule)
      /** Loader spy returning dynamic data keyed by `:slug` and `?period=`. */
      const loaderSpy = vi.fn(loadReportSummary)

      /** Route table exercising guard redirect, loader data, title, and prefetch. */
      const routes: readonly IRouteRecord[] = [
        { id: 'login', path: '/login', title: 'Sign In', component: LoginPage },
        {
          id: 'report',
          path: '/reports/:slug',
          title: 'Report Detail',
          component: LoadedReportPage,
          guard: () => (authed ? true : '/login'),
          loader: loaderSpy,
          preload: preloadSpy
        }
      ]

      // Unauthenticated access to `/reports/q4` is redirected by guard to `/login`.
      await act(async () => {
        root.render(<RouterApp routes={routes} mode="memory" initialPath="/reports/q4" />)
      })
      await vi.waitFor(() => {
        expect(container.querySelector('[data-testid="login-page"]')).not.toBeNull()
      })
      expect(document.title).toBe('Sign In')
      expect(loaderSpy).not.toHaveBeenCalled()

      // Prefetching `/reports/q4` invokes preload thunk and records path.
      await preloadRoute('/reports/q4')
      expect(preloadSpy).toHaveBeenCalledTimes(1)
      expect(getPrefetchedRoutes().has('/reports/q4')).toBe(true)

      // Once authenticated, navigating to `/reports/q4?period=monthly` passes guard and runs loader.
      authed = true
      await act(async () => {
        navigateRoute('/reports/q4', { query: { period: 'monthly' } })
      })
      await vi.waitFor(() => {
        expect(container.querySelector('[data-testid="report-page"]')?.textContent).toBe(
          'report:q4:monthly'
        )
      })
      expect(document.title).toBe('Report Detail')

      // Active leave guard pauses leaving `/reports/q4` until `proceed()` is invoked.
      setLeaveGuardBlocked('Unsaved report filters')
      await act(async () => {
        navigateRoute('/login')
      })
      await vi.waitFor(() => {
        expect(getLastBlockedNav()?.reason).toBe('Unsaved report filters')
      })
      expect(container.querySelector('[data-testid="report-page"]')).not.toBeNull()

      await act(async () => {
        getLastBlockedNav()?.proceed()
      })
      await vi.waitFor(() => {
        expect(container.querySelector('[data-testid="login-page"]')).not.toBeNull()
      })

      await act(async () => {
        root.unmount()
      })
      root = createRoot(container)
    }
  })
})
