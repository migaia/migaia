/**
 * Shared React Context, active bridge registry, and engine-agnostic hooks for `plugins/router`.
 * Every router adapter (`router-react-router`, `router-tanstack`) installs `RouterBridgeProvider`
 * so `useRoute`, `useRouteState`, `useRouteParams`, `useRouteParam`, `useRouteQuery`,
 * `useRouteQueryParam`, `useRouteData`, `useRouteValue`, `useRouterPathname`, `navigateRoute`,
 * `submitRouteAction`, `prefetchRoute`, `usePageTitle`, `useRouteScroll`, `router:link`, and
 * `router:outlet` behave identically across engines.
 */
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { createRouterError, reportRouterError, RouterErrorCode } from './error-code.ts'
import {
  clearLeaveGuards,
  clearPrefetchedRoutes,
  EMPTY_QUERY,
  getLastBlockedNav,
  getPrefetchedRoutes,
  normalizeNavigateOptions,
  parseQueryString,
  preloadRoute,
  readRouteField,
  registerLeaveGuard,
  routePrefetchRegistry,
  scrollManager,
  serializeNavigationTarget,
  setLeaveGuardBlocked,
  setLeaveGuardConfirmHandler
} from './extras.ts'
import { normalizePathname } from './match.ts'
import type {
  INavigateOptions,
  IRouteController,
  IRouteParams,
  IRouteQuery,
  IRouterBridge,
  IRouteScrollMode,
  IRouteState
} from './types.ts'

/** Props accepted by `RouterBridgeProvider`. */
export type IRouterBridgeProviderProps = {
  /** Active engine adapter bridge instance. */
  readonly bridge: IRouterBridge
  /** Subtree consuming router hooks and parts. */
  readonly children?: ReactNode
}

/** Mutable holder keeping the registered active bridge fresh without remounting registry slots. */
type IBridgeHolder = {
  bridge: IRouterBridge
}

/** Empty frozen parameter map returned when no route parameters are matched. */
const EMPTY_PARAMS: IRouteParams = Object.freeze({})

/** React Context exposing the active adapter's `IRouterBridge`. */
export const RouterBridgeContext = createContext<IRouterBridge | undefined>(undefined)

/**
 * Tracks mounted router bridge holders in mount order so imperative `navigateRoute()`,
 * `submitRouteAction()`, and `prefetchRoute()` target the currently active router adapter.
 */
class ActiveBridgeRegistry {
  /** Mounted bridge holders in mount order (last entry is active). */
  readonly #holders: IBridgeHolder[] = []

  /** Returns the currently active bridge, if any router adapter is mounted. */
  current(): IRouterBridge | undefined {
    /** Number of active mounted bridge holders. */
    const len = this.#holders.length
    return len > 0 ? this.#holders[len - 1].bridge : undefined
  }

  /** Attaches a bridge holder and returns a disposer removing it on unmount. */
  attach(holder: IBridgeHolder): () => void {
    this.#holders.push(holder)
    return () => {
      /** Last index of `holder` inside `#holders`. */
      const idx = this.#holders.lastIndexOf(holder)
      if (idx >= 0) this.#holders.splice(idx, 1)
    }
  }
}

/** Module-level registry connecting imperative router helpers to the active router adapter. */
const activeBridges = new ActiveBridgeRegistry()

/** Reads a fallback pathname from browser hash/location when no router adapter is mounted. */
function readFallbackPathname(): string {
  if (typeof window === 'undefined') return '/'
  /** Active hash route stripped of leading `#`, if present. */
  const hashRoute = window.location.hash.replace(/^#/, '')
  if (hashRoute.length > 0) return normalizePathname(hashRoute)
  return normalizePathname(window.location.pathname || '/')
}

/** Reads fallback query parameters from `window.location.search` when unmounted. */
function readFallbackQuery(): IRouteQuery {
  if (typeof window === 'undefined') return EMPTY_QUERY
  return parseQueryString(window.location.search)
}

/** Reports an adapter navigation failure as a coded `NAVIGATION_FAILED` error. */
function reportNavigationFailure(to: string, error: unknown): void {
  reportRouterError(RouterErrorCode.NAVIGATION_FAILED, `router navigation to "${to}" failed`, error)
}

/** Provider installed by every router adapter to wire hooks, parts, and imperative navigation. */
export function RouterBridgeProvider(props: IRouterBridgeProviderProps): ReactNode {
  /** Mutable holder ref updated synchronously on every render. */
  const holderRef = useRef<IBridgeHolder>({ bridge: props.bridge })
  holderRef.current.bridge = props.bridge

  useEffect(() => activeBridges.attach(holderRef.current), [])

  return (
    <RouterBridgeContext.Provider value={props.bridge}>
      {props.children}
    </RouterBridgeContext.Provider>
  )
}

/** Returns all dynamic parameters (`:param`) matched by the active router adapter. */
export function useRouteParams(): IRouteParams {
  /** Active engine bridge when inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  return bridge ? bridge.useParams() : EMPTY_PARAMS
}

/** Returns a single dynamic route parameter value by `key`, or `undefined` when absent. */
export function useRouteParam(key: string): string | undefined {
  /** Active dynamic route parameter map. */
  const params = useRouteParams()
  return params[key]
}

/** Returns parsed URL query parameters (`location.search`) from the active router adapter. */
export function useRouteQuery(): IRouteQuery {
  /** Active engine bridge when inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  return bridge ? bridge.useQuery() : readFallbackQuery()
}

/** Returns a single decoded query string parameter by `key`, or `undefined` when absent. */
export function useRouteQueryParam(key: string): string | undefined {
  /** Active parsed query parameter map. */
  const query = useRouteQuery()
  return query[key]
}

/** Returns data loaded by the deepest active route's `loader`, if any. */
export function useRouteData<T = unknown>(): T {
  /** Active engine bridge when inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  return (bridge ? bridge.useLoaderData() : undefined) as T
}

/** Returns the normalized current pathname from the active router adapter. */
export function useRouterPathname(): string {
  /** Active engine bridge when inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  return bridge ? bridge.usePathname() : readFallbackPathname()
}

/** Returns the complete reactive `IRouteState` (`pathname`, `params`, `query`, `data`). */
export function useRouteState(): IRouteState {
  /** Current normalized pathname. */
  const pathname = useRouterPathname()
  /** Current dynamic route parameters. */
  const params = useRouteParams()
  /** Current parsed query string parameters. */
  const query = useRouteQuery()
  /** Current active route loader data. */
  const data = useRouteData()
  return useMemo(() => ({ pathname, params, query, data }), [pathname, params, query, data])
}

/** Reads any `$route` binding path (`'id'`, `'query.tab'`, `'data'`, `'data.items'`, `'pathname'`). */
export function useRouteValue(key: string): unknown {
  /** Full reactive route state snapshot. */
  const state = useRouteState()
  return readRouteField(state, key)
}

/**
 * Returns the full `IRouteController` including `data`, `query`, `navigate`, `submitAction`,
 * `prefetch`.
 */
export function useRoute(): IRouteController {
  /** Active engine bridge when inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  /** Reactive route state snapshot. */
  const state = useRouteState()
  return useMemo<IRouteController>(
    () => ({
      pathname: state.pathname,
      params: state.params,
      query: state.query,
      data: state.data,
      navigate: bridge ? bridge.navigate : navigateRoute,
      submitAction: bridge ? bridge.submitAction : submitRouteAction,
      prefetch: bridge ? bridge.prefetch : prefetchRoute
    }),
    [bridge, state]
  )
}

/**
 * Navigates programmatically through the active router adapter (or history fallback when
 * unmounted). Supports both legacy `navigateRoute(to, replace)` and `navigateRoute(to, { query,
 * replace, scroll })`.
 */
export function navigateRoute(to: string, options?: boolean | INavigateOptions): void {
  /** Normalized navigation options object. */
  const opts = normalizeNavigateOptions(options)
  /** Currently active mounted router bridge, if any. */
  const bridge = activeBridges.current()
  if (bridge !== undefined) {
    try {
      /** Adapter navigation result (sync or Promise). */
      const result = bridge.navigate(to, opts)
      if (result !== undefined && typeof (result as Promise<void>).catch === 'function') {
        void (result as Promise<void>).catch((error: unknown) => {
          reportNavigationFailure(to, error)
        })
      }
    } catch (error) {
      reportNavigationFailure(to, error)
    }
    return
  }
  if (typeof window === 'undefined') return
  /** Destination path with optional query serialized. */
  const target = serializeNavigationTarget(to, opts.query)
  /** Hash fragment string representing `target`. */
  const nextHash = target.startsWith('#') ? target : `#${target}`
  if (opts.replace === true) window.history.replaceState(null, '', nextHash)
  else window.history.pushState(null, '', nextHash)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

/** Submits `payload` to the active route's declared `action` handler through the active adapter. */
export function submitRouteAction(payload?: unknown): Promise<unknown> {
  /** Currently active mounted router bridge, if any. */
  const bridge = activeBridges.current()
  if (bridge === undefined) {
    return Promise.reject(
      createRouterError(
        RouterErrorCode.ACTION_MISSING,
        'no active router adapter mounted for submitAction'
      )
    )
  }
  return bridge.submitAction(payload)
}

/** Prefetches the lazy chunk matching `to` through the active adapter or shared prefetch registry. */
export function prefetchRoute(to: string): Promise<void> {
  /** Currently active mounted router bridge, if any. */
  const bridge = activeBridges.current()
  return bridge !== undefined ? bridge.prefetch(to) : routePrefetchRegistry.prefetch(to)
}

/** Sets `document.title` whenever `title` is defined in a browser environment. */
export function usePageTitle(title?: string): void {
  useEffect(() => {
    if (title !== undefined && typeof document !== 'undefined') {
      document.title = title
    }
  }, [title])
}

/** Attaches a passive browser scroll listener saving scrollY for `currentPathRef.current`. */
class WindowScrollListener {
  /** Ref tracking the latest active normalized pathname. */
  readonly #pathRef: { current: string }

  /** Creates and registers the passive window scroll listener. */
  constructor(pathRef: { current: string }) {
    this.#pathRef = pathRef
    window.addEventListener('scroll', this.#onScroll, { passive: true })
  }

  /** Persists the current `window.scrollY` under the active pathname. */
  #onScroll = (): void => {
    scrollManager.savePosition(this.#pathRef.current)
  }

  /** Detaches the passive scroll listener on unmount. */
  detach = (): void => {
    window.removeEventListener('scroll', this.#onScroll)
  }
}

/**
 * Tracks browser scroll positions per pathname and applies the active route's scroll policy
 * (`'top'`, `'preserve'`, or `'none'`) on pathname transitions.
 */
export function useRouteScroll(pathname: string, routeScroll?: IRouteScrollMode): void {
  /** Tracks the latest active pathname for passive scroll listeners. */
  const currentPathRef = useRef<string>(pathname)
  /** Tracks the previous rendered pathname to detect actual route changes. */
  const prevPathRef = useRef<string>(pathname)
  currentPathRef.current = pathname

  useEffect(() => {
    if (typeof window === 'undefined') return
    /** Active passive scroll listener bound to `currentPathRef`. */
    const listener = new WindowScrollListener(currentPathRef)
    return listener.detach
  }, [])

  useEffect(() => {
    if (prevPathRef.current === pathname) return
    prevPathRef.current = pathname
    scrollManager.applyScroll(pathname, routeScroll)
  }, [pathname, routeScroll])
}

export {
  clearLeaveGuards,
  clearPrefetchedRoutes,
  getLastBlockedNav,
  getPrefetchedRoutes,
  preloadRoute,
  registerLeaveGuard,
  setLeaveGuardBlocked,
  setLeaveGuardConfirmHandler
}
