/**
 * React Router v8 root layout shell (`plugins/router-react-router/root-shell.tsx`). Bridges real
 * `react-router` hooks (`useParams`, `useLocation`, `useNavigate`, `useMatches`, `useBlocker`,
 * `Outlet`) into `RouterBridgeProvider` and handles `document.title`, scroll restoration, route
 * actions, leave guards, query parsing, and prefetching.
 */
import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode
} from 'react'
import {
  Outlet,
  useBlocker,
  useLocation,
  useMatches,
  useNavigate,
  useParams,
  type BlockerFunction
} from 'react-router'
import {
  RouterBridgeProvider,
  usePageTitle,
  useRouteScroll
} from '@migaia/part-plugin-router/runtime'
import {
  createRouterError,
  reportRouterError,
  RouterErrorCode
} from '@migaia/part-plugin-router/runtime'
import {
  leaveGuardRegistry,
  normalizeNavigateOptions,
  parseQueryString,
  resolveActiveLeaveGuard,
  resolveActiveRouteRecord,
  resolveActiveRouteScroll,
  routePrefetchRegistry,
  scrollManager,
  serializeNavigationTarget
} from '@migaia/part-plugin-router/runtime'
import { normalizePathname, resolveActiveRouteTitle } from '@migaia/part-plugin-router/runtime'
import type {
  IBlockedNavEvent,
  ILeaveGuardFn,
  INavigateOptions,
  IRouteParams,
  IRouteQuery,
  IRouteRecord,
  IRouterBridge
} from '@migaia/part-plugin-router/runtime'
import { normalizeReactRouterParams } from './helpers.ts'
import { ReactRouterAdapterLink } from './link.tsx'
import { ReactRouterAdapterOutlet } from './outlet.tsx'

/** Internal React Context passing active route metadata into `ReactRouterRootShell`. */
export const ReactRouterRoutesContext = createContext<readonly IRouteRecord[]>([])

/** Internal React Context controlling whether `ReactRouterRootShell` writes `document.title`. */
export const ReactRouterManageTitleContext = createContext<boolean>(true)

/** Snapshot inputs assembled into a React Router `IRouterBridge` instance. */
type IReactRouterBridgeInputs = {
  readonly params: IRouteParams
  readonly pathname: string
  readonly query: IRouteQuery
  readonly loaderData: unknown
  readonly navigate: (to: string, options?: boolean | INavigateOptions) => void | Promise<void>
  readonly submitAction: (payload?: unknown) => Promise<unknown>
  readonly prefetch: (to: string) => Promise<void>
}

/** Builds an O(1) lookup map from route id to `IRouteRecord`. */
function indexRoutesById(routes: readonly IRouteRecord[]): ReadonlyMap<string, IRouteRecord> {
  /** Indexed route map keyed by `route.id`. */
  const map = new Map<string, IRouteRecord>()
  for (const route of routes) map.set(route.id, route)
  return map
}

/** Resolves loader data for the deepest matched route declaring a `loader` (or any non-root match). */
function resolveMatchesLoaderData(
  matches: readonly { readonly id: string; readonly loaderData: unknown }[],
  routesById: ReadonlyMap<string, IRouteRecord>
): unknown {
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    /** Matched route record metadata, if registered. */
    const rec = routesById.get(matches[i].id)
    if (rec?.loader !== undefined) return matches[i].loaderData
  }
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    if (matches[i].id !== '__part_root__' && matches[i].loaderData !== undefined) {
      return matches[i].loaderData
    }
  }
  return undefined
}

/** Executes the active route's declared `action` handler with coded error reporting. */
async function executeRouteAction(
  activeRoute: IRouteRecord | undefined,
  pathname: string,
  params: IRouteParams,
  query: IRouteQuery,
  payload?: unknown
): Promise<unknown> {
  if (activeRoute?.action === undefined) {
    throw createRouterError(
      RouterErrorCode.ACTION_MISSING,
      `active route "${pathname}" does not declare an action handler`
    )
  }
  try {
    return await activeRoute.action(payload, { pathname, params, query })
  } catch (error) {
    reportRouterError(
      RouterErrorCode.ACTION_FAILED,
      `route action for "${activeRoute.id}" failed`,
      error
    )
    throw error
  }
}

/** Builds a controllable blocked-navigation event from a blocked React Router blocker handle. */
function createReactRouterBlockedEvent(
  from: string,
  to: string,
  reason: string,
  proceedFn: () => void,
  resetFn: () => void
): IBlockedNavEvent {
  return {
    from,
    to,
    reason,
    proceed: proceedFn,
    cancel: resetFn
  }
}

/** Constructs an `IRouterBridge` backed by the latest React Router snapshot. */
function createReactRouterBridge(inputs: IReactRouterBridgeInputs): IRouterBridge {
  return {
    useParams: () => inputs.params,
    usePathname: () => inputs.pathname,
    useQuery: () => inputs.query,
    useLoaderData: () => inputs.loaderData,
    navigate: inputs.navigate,
    submitAction: inputs.submitAction,
    prefetch: inputs.prefetch,
    Link: ReactRouterAdapterLink,
    Outlet: ReactRouterAdapterOutlet
  }
}

/** Root route component mounted inside React Router v8 publishing the active `IRouterBridge`. */
export function ReactRouterRootShell(): ReactNode {
  /** Active route records used for title, scroll, action, and leave-guard resolution. */
  const routes = useContext(ReactRouterRoutesContext)
  /** Whether this router shell owns writing `document.title` for matched routes. */
  const manageTitle = useContext(ReactRouterManageTitleContext)
  /** O(1) route lookup map keyed by route id. */
  const routesById = useMemo(() => indexRoutesById(routes), [routes])
  /** Real React Router location state. */
  const rrLoc = useLocation()
  /** Real React Router dynamic route params. */
  const rrParams = useParams()
  /** Real React Router programmatic navigate handle. */
  const rrNavigate = useNavigate()
  /** Active React Router route matches carrying loader data. */
  const rrMatches = useMatches()

  /** Normalized current pathname. */
  const pathname = normalizePathname(rrLoc.pathname || '/')
  /** Normalized string-valued route parameter map. */
  const params = useMemo(() => normalizeReactRouterParams(rrParams), [rrParams])
  /** Parsed reactive query parameters from `location.search`. */
  const query = useMemo(() => parseQueryString(rrLoc.search), [rrLoc.search])
  /** Active matched leaf route record. */
  const activeRoute = useMemo(() => resolveActiveRouteRecord(routes, pathname), [routes, pathname])
  /** Active leave guard declared on the matched route chain, if any. */
  const activeLeaveGuard = useMemo(
    () => resolveActiveLeaveGuard(routes, pathname),
    [routes, pathname]
  )
  /** Active scroll policy resolved from leaf route outward (`'top'` default). */
  const activeScroll = useMemo(() => resolveActiveRouteScroll(routes, pathname), [routes, pathname])
  /** Active document title resolved from deepest matched route outward. */
  const activeTitle = useMemo(() => resolveActiveRouteTitle(routes, pathname), [routes, pathname])
  /** Loader data resolved from the deepest matched route. */
  const loaderData = useMemo(
    () => resolveMatchesLoaderData(rrMatches, routesById),
    [rrMatches, routesById]
  )

  usePageTitle(manageTitle ? activeTitle : undefined)
  useRouteScroll(pathname, activeScroll)

  /** Ref tracking the latest pathname for scroll save inside `navigateImpl`. */
  const pathnameRef = useRef<string>(pathname)
  pathnameRef.current = pathname
  /** Ref tracking the latest route-level leave guard without stale closures. */
  const leaveGuardRef = useRef<ILeaveGuardFn | undefined>(activeLeaveGuard)
  leaveGuardRef.current = activeLeaveGuard
  /** Ref capturing the blocking reason from the most recent `shouldBlock` call. */
  const blockedReasonRef = useRef<string | undefined>(undefined)

  /** React Router blocker predicate consulting route and imperative leave guards. */
  const shouldBlock = useCallback<BlockerFunction>(({ currentLocation, nextLocation }) => {
    /** Normalized source pathname. */
    const from = normalizePathname(currentLocation.pathname || '/')
    /** Normalized destination pathname. */
    const to = normalizePathname(nextLocation.pathname || '/')
    if (from === to && currentLocation.search === nextLocation.search) return false
    /** Blocking reason returned by active leave guards, if navigation must pause. */
    const reason = leaveGuardRegistry.evaluate(from, to, leaveGuardRef.current)
    if (reason === undefined) return false
    blockedReasonRef.current = reason
    return true
  }, [])

  /** Live React Router navigation blocker state. */
  const blocker = useBlocker(shouldBlock)

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    /** Controllable blocked navigation event published to confirm handlers and debug hook. */
    const event = createReactRouterBlockedEvent(
      pathnameRef.current,
      normalizePathname(blocker.location.pathname || '/'),
      blockedReasonRef.current ?? 'Unsaved changes',
      blocker.proceed,
      blocker.reset
    )
    leaveGuardRegistry.handleBlocked(event)
  }, [blocker])

  /** Programmatic navigation callback supporting query serialization, replace, and scroll overrides. */
  const navigateImpl = useCallback(
    (to: string, options?: boolean | INavigateOptions): void | Promise<void> => {
      /** Normalized navigation options. */
      const opts = normalizeNavigateOptions(options)
      /** Destination URL with optional query parameters serialized. */
      const target = serializeNavigationTarget(to, opts.query)
      scrollManager.savePosition(pathnameRef.current)
      if (opts.scroll !== undefined) scrollManager.setNextScrollMode(opts.scroll)
      return rrNavigate(target, { replace: opts.replace === true })
    },
    [rrNavigate]
  )

  /** Executes the active route's declared `action` effect with `payload`. */
  const submitActionImpl = useCallback(
    (payload?: unknown): Promise<unknown> =>
      executeRouteAction(activeRoute, pathname, params, query, payload),
    [activeRoute, pathname, params, query]
  )

  /** Preloads the lazy page chunk matching `to` and records it as prefetched. */
  const prefetchImpl = useCallback(
    (to: string): Promise<void> => routePrefetchRegistry.prefetch(to),
    []
  )

  /** Adapter bridge published through `RouterBridgeProvider`. */
  const bridge = useMemo<IRouterBridge>(
    () =>
      createReactRouterBridge({
        params,
        pathname,
        query,
        loaderData,
        navigate: navigateImpl,
        submitAction: submitActionImpl,
        prefetch: prefetchImpl
      }),
    [params, pathname, query, loaderData, navigateImpl, submitActionImpl, prefetchImpl]
  )

  return (
    <RouterBridgeProvider bridge={bridge}>
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </RouterBridgeProvider>
  )
}
