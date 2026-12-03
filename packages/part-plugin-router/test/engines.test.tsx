// @vitest-environment jsdom
import { act, useCallback, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReactRouterApp } from '../../part-plugin-router-react-router/src/runtime.tsx'
import { TanstackRouterApp } from '../../part-plugin-router-tanstack/src/runtime.tsx'
import { RouterLink } from '../src/parts/link/index.tsx'
import { RouterOutlet } from '../src/parts/outlet/index.tsx'
import {
  clearLeaveGuards,
  clearPrefetchedRoutes,
  matchRouteChain,
  navigateRoute,
  normalizePathname,
  parseQueryString,
  RouterBridgeProvider,
  serializeNavigationTarget,
  useRouteParam,
  useRouteQueryParam,
  useRouterPathname,
  type IRouteRecord,
  type IRouterAppProps,
  type IRouterBridge,
  type IRouterLinkProps,
  type IRouterOutletProps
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
  window.history.replaceState(null, '', '/')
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

/** Shared nested layout wrapping child order pages via `<RouterOutlet />`. */
function ShopLayout() {
  return (
    <div data-testid="shop-layout">
      <header data-testid="layout-header">Shop Shell</header>
      <main data-testid="layout-outlet">
        <RouterOutlet />
      </main>
    </div>
  )
}

/** Order list index view inside `ShopLayout`. */
function OrdersListPage() {
  /** Current pathname. */
  const path = useRouterPathname()
  /** Active `lang` query parameter preserved across redirects. */
  const lang = useRouteQueryParam('lang') ?? ''
  return (
    <div data-testid="orders-list" data-path={path} data-lang={lang}>
      Orders List
    </div>
  )
}

/** Order detail view reading `:id` route param and `?tab=` query param. */
function OrderDetailPage() {
  /** Dynamic `:id` param from `/orders/:id`. */
  const id = useRouteParam('id') ?? ''
  /** Query string `tab` param. */
  const tab = useRouteQueryParam('tab') ?? ''
  /** Current normalized pathname. */
  const path = useRouterPathname()
  return (
    <div data-testid="order-detail" data-id={id} data-tab={tab} data-path={path}>
      Order #{id} ({tab})
    </div>
  )
}

/** Custom 404 view rendered for unmatched routes. */
function NotFoundPage(props: { readonly pathname: string }) {
  return <div data-testid="not-found">404:{props.pathname}</div>
}

/** Shared route table run identically across React Router and TanStack Router. */
function buildSharedRoutes(): readonly IRouteRecord[] {
  return [
    { id: 'shop-layout', path: '/', component: ShopLayout },
    { id: 'orders-list', path: '/orders', parent: 'shop-layout', component: OrdersListPage },
    { id: 'order-detail', path: '/orders/:id', parent: 'shop-layout', component: OrderDetailPage },
    { id: 'legacy-orders', path: '/legacy', redirect: '/orders' }
  ]
}

/**
 * Runs the identical core routing acceptance suite against `RouterApp` (`ReactRouterApp` or
 * `TanstackRouterApp`).
 */
async function runEngineParitySuite(RouterApp: ComponentType<IRouterAppProps>): Promise<void> {
  /** Shared route definitions for this engine. */
  const routes = buildSharedRoutes()

  // 1. Mount at `/legacy?lang=zh` -> redirects to `/orders?lang=zh` inside nested layout, preserving query.
  await act(async () => {
    root.render(
      <RouterApp
        routes={routes}
        notFound={NotFoundPage}
        mode="memory"
        initialPath="/legacy?lang=zh"
      />
    )
  })
  await vi.waitFor(() => {
    expect(container.querySelector('[data-testid="shop-layout"]')).not.toBeNull()
    const list = container.querySelector('[data-testid="orders-list"]')
    expect(list).not.toBeNull()
    expect(list?.getAttribute('data-lang')).toBe('zh')
  })

  // 2. Programmatic `navigateRoute` to `/orders/42` with `?tab=items` -> extracts param + query.
  await act(async () => {
    navigateRoute('/orders/42', { query: { tab: 'items' } })
  })
  await vi.waitFor(() => {
    const detail = container.querySelector('[data-testid="order-detail"]')
    expect(detail?.getAttribute('data-id')).toBe('42')
    expect(detail?.getAttribute('data-tab')).toBe('items')
  })

  // 3. Navigate to unknown path `/does-not-exist` -> renders 404.
  await act(async () => {
    navigateRoute('/does-not-exist')
  })
  await vi.waitFor(() => {
    expect(container.querySelector('[data-testid="not-found"]')?.textContent).toContain('404:')
  })

  // 4. Browser history mode: reload on nested route `/orders/99?tab=ship` stays on that page; back works; reload on unknown path renders 404.
  await act(async () => {
    root.unmount()
  })
  root = createRoot(container)

  window.history.replaceState(null, '', '/orders')
  window.history.pushState(null, '', '/orders/99?tab=ship')

  await act(async () => {
    root.render(<RouterApp routes={routes} notFound={NotFoundPage} mode="browser" />)
  })
  await vi.waitFor(() => {
    expect(container.querySelector('[data-testid="shop-layout"]')).not.toBeNull()
    const detail = container.querySelector('[data-testid="order-detail"]')
    expect(detail?.getAttribute('data-id')).toBe('99')
    expect(detail?.getAttribute('data-tab')).toBe('ship')
  })

  // Browser back returns from `/orders/99?tab=ship` to `/orders`.
  await act(async () => {
    window.history.back()
  })
  await vi.waitFor(() => {
    expect(container.querySelector('[data-testid="orders-list"]')).not.toBeNull()
  })

  // Reload on unknown path in history mode renders 404.
  await act(async () => {
    root.unmount()
  })
  root = createRoot(container)
  window.history.replaceState(null, '', '/unknown/deep/path')
  await act(async () => {
    root.render(<RouterApp routes={routes} notFound={NotFoundPage} mode="browser" />)
  })
  await vi.waitFor(() => {
    expect(container.querySelector('[data-testid="not-found"]')?.textContent).toContain('404:')
  })

  // 5. `manageTitle={false}` lets page document head effects own `document.title` without clobber.
  await act(async () => {
    root.unmount()
  })
  root = createRoot(container)
  document.title = 'Preserved Templated Title'
  /** Routes with explicit titles used to assert `manageTitle={false}` skips `usePageTitle`. */
  const titledRoutes: readonly IRouteRecord[] = [
    { id: 'orders-list', path: '/orders', component: OrdersListPage, title: 'Raw Orders' }
  ]
  await act(async () => {
    root.render(
      <RouterApp routes={titledRoutes} mode="memory" initialPath="/orders" manageTitle={false} />
    )
  })
  await vi.waitFor(() => {
    expect(container.querySelector('[data-testid="orders-list"]')).not.toBeNull()
  })
  expect(document.title).toBe('Preserved Templated Title')
}

/** Minimal third-party Link component implementing `IRouterBridge['Link']`. */
function MiniLink(props: IRouterLinkProps): ReactNode {
  return (
    <a
      href={props.to}
      data-testid={props.testId}
      onClick={(e) => {
        e.preventDefault()
        navigateRoute(props.to, { replace: props.replace })
        props.onPress?.()
      }}
    >
      {props.children ?? props.label ?? props.to}
    </a>
  )
}

/** Minimal third-party Outlet rendering provided child element. */
function MiniOutlet(props: IRouterOutletProps): ReactNode {
  return <>{props.children}</>
}

/** Constant async no-op helper shared by minimal bridge stubs. */
async function noopAsync(): Promise<undefined> {
  return undefined
}

/** Constant empty loader-data reader for minimal bridge stubs. */
function readEmptyLoaderData(): undefined {
  return undefined
}

/**
 * Builds an `IRouterBridge` instance from reactive state values without nesting arrows in
 * `useMemo`.
 */
function createMiniBridge(
  params: Readonly<Record<string, string>>,
  pathname: string,
  query: Readonly<Record<string, string>>,
  navigate: IRouterBridge['navigate']
): IRouterBridge {
  return {
    useParams: () => params,
    usePathname: () => pathname,
    useQuery: () => query,
    useLoaderData: readEmptyLoaderData,
    navigate,
    submitAction: noopAsync,
    prefetch: noopAsync,
    Link: MiniLink,
    Outlet: MiniOutlet
  }
}

/** Minimal third-party router engine implementing `IRouterBridge` + `RouterBridgeProvider`. */
function MinimalThirdPartyRouter(
  props: IRouterAppProps & { readonly children?: ReactNode }
): ReactNode {
  /** Current raw URL (`pathname + search`). */
  const [url, setUrl] = useState(props.initialPath ?? '/')
  /** Normalized pathname portion. */
  const pathname = normalizePathname(url)
  /** Search string portion. */
  const qIdx = url.indexOf('?')
  const search = qIdx >= 0 ? url.slice(qIdx) : ''
  /** Parsed query dictionary. */
  const query = useMemo(() => parseQueryString(search), [search])
  /** Matched route chain and params. */
  const matched = useMemo(() => matchRouteChain(props.routes, pathname), [props.routes, pathname])
  /** Active params map. */
  const params = matched?.params ?? {}

  /** Programmatic navigate callback updating local router state. */
  const navigate = useCallback(
    (to: string, options?: boolean | { readonly query?: Readonly<Record<string, unknown>> }) => {
      const queryMap = typeof options === 'object' ? options.query : undefined
      setUrl(serializeNavigationTarget(to, queryMap))
    },
    []
  )

  /** Minimal `IRouterBridge` proving third-party router interoperability. */
  const bridge = useMemo<IRouterBridge>(
    () => createMiniBridge(params, pathname, query, navigate),
    [params, pathname, query, navigate]
  )

  /** Leaf matched component or 404 fallback. */
  const Leaf = matched?.chain[matched.chain.length - 1]?.component
  /** Custom 404 component if supplied. */
  const NotFound = props.notFound

  return (
    <RouterBridgeProvider bridge={bridge}>
      {props.children}
      {Leaf !== undefined ? (
        <Leaf />
      ) : NotFound !== undefined ? (
        <NotFound pathname={pathname} />
      ) : null}
    </RouterBridgeProvider>
  )
}

describe('Router engine parity (React Router, TanStack Router, and minimal third-party engine)', () => {
  it('passes nested layout, params, query, redirect, 404, navigate, back, and history reload on React Router', async () => {
    await runEngineParitySuite(ReactRouterApp)
  })

  it('passes nested layout, params, query, redirect, 404, navigate, back, and history reload on TanStack Router', async () => {
    await runEngineParitySuite(TanstackRouterApp)
  })

  it('supports a minimal third-party router engine implementing IRouterBridge', async () => {
    /** Basic routes exercising params, query, Link, navigate, and 404. */
    const routes: readonly IRouteRecord[] = [
      { id: 'orders-list', path: '/orders', component: OrdersListPage },
      { id: 'order-detail', path: '/orders/:id', component: OrderDetailPage }
    ]

    await act(async () => {
      root.render(
        <MinimalThirdPartyRouter
          routes={routes}
          notFound={NotFoundPage}
          initialPath="/orders/7?tab=meta"
        />
      )
    })
    /** Rendered order detail from initial path. */
    const detail = container.querySelector('[data-testid="order-detail"]')
    expect(detail?.getAttribute('data-id')).toBe('7')
    expect(detail?.getAttribute('data-tab')).toBe('meta')

    // Programmatic navigate updates the minimal engine seamlessly.
    await act(async () => {
      navigateRoute('/orders/88', { query: { tab: 'audit' } })
    })
    expect(container.querySelector('[data-testid="order-detail"]')?.getAttribute('data-id')).toBe(
      '88'
    )
    expect(container.querySelector('[data-testid="order-detail"]')?.getAttribute('data-tab')).toBe(
      'audit'
    )

    // Unknown route renders 404 fallback.
    await act(async () => {
      navigateRoute('/missing')
    })
    expect(container.querySelector('[data-testid="not-found"]')?.textContent).toBe('404:/missing')

    // RouterLink renders cleanly with params interpolation and navigates via minimal engine.
    await act(async () => {
      root.render(
        <MinimalThirdPartyRouter routes={routes} initialPath="/orders">
          <RouterLink to="/orders/:id" params={{ id: '12' }} testId="mini-link" label="Order 12" />
        </MinimalThirdPartyRouter>
      )
    })
    /** Parameterized link rendered through the minimal third-party bridge. */
    const miniLink = container.querySelector('[data-testid="mini-link"]') as HTMLAnchorElement
    expect(miniLink.getAttribute('href')).toBe('/orders/12')
    await act(async () => {
      miniLink.click()
    })
    expect(container.querySelector('[data-testid="order-detail"]')?.getAttribute('data-id')).toBe(
      '12'
    )
  })
})
