/**
 * TanStack Router v1 root layout shell (`plugins/router-tanstack/root-shell.tsx`). Bridges real
 * `@tanstack/react-router` hooks (`useParams`, `useLocation`, `useRouter`, `useMatches`,
 * `useBlocker`, `Outlet`) into `RouterBridgeProvider` and handles `document.title`, scroll
 * restoration, route actions, leave guards, query parsing, and prefetching.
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
  useParams,
  useRouter
} from '@tanstack/react-router'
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
import { normalizeTanstackParams, parseTanstackQuery } from './helpers.ts'
import { TanstackAdapterLink } from './link.tsx'
import { TanstackAdapterOutlet } from './outlet.tsx'

/** Internal React Context passing active route metadata into `TanstackRootShell`. */
export const TanstackRoutesContext = createContext<readonly IRouteRecord[]>([])

/** Internal React Context controlling whether `TanstackRootShell` writes `document.title`. */
export const TanstackManageTitleContext = createContext<boolean>(true)

/** Snapshot inputs assembled into a TanStack Router `IRouterBridge` instance. */
type ITanstackBridgeInputs = {
  readonly params: IRouteParams
  readonly pathname: string
  readonly query: IRouteQuery
  readonly loaderData: unknown
  readonly navigate: (to: string, options?: boolean | INavigateOptions) => void | Promise<void>
  readonly submitAction: (payload?: unknown) => Promise<unknown>
  readonly prefetch: (to: string) => Promise<void>
}

/** Resolves loader data from the deepest matched TanStack route carrying `loaderData`. */
function resolveTanstackLoaderData(
  matches: readonly { readonly routeId: string; readonly loaderData?: unknown }[]
): unknown {
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    if (matches[i].routeId !== '__root__' && matches[i].loaderData !== undefined) {
      return matches[i].loaderData
    }
  }
  return undefined
}

/** True when two TanStack search objects contain identical stringified key-value entries. */
function areSearchObjectsEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false
  /** Key list of the first search object. */
  const keysA = Object.keys(a as Record<string, unknown>)
  /** Key list of the second search object. */
  const keysB = Object.keys(b as Record<string, unknown>)
  if (keysA.length !== keysB.length) return false
  /** Record view of `a`. */
  const recA = a as Record<string, unknown>
  /** Record view of `b`. */
  const recB = b as Record<string, unknown>
  for (const key of keysA) {
    if (!Object.is(recA[key], recB[key])) return false
  }
  return true
}

/** Executes the active route's declared `action` handler with coded error reporting. */
async function executeTanstackRouteAction(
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

/** Builds a controllable blocked-navigation event from a blocked TanStack Router blocker resolver. */
function createTanstackBlockedEvent(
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

/** Constructs an `IRouterBridge` backed by the latest TanStack Router snapshot. */
function createTanstackBridge(inputs: ITanstackBridgeInputs): IRouterBridge {
  return {
    useParams: () => inputs.params,
    usePathname: () => inputs.pathname,
    useQuery: () => inputs.query,
    useLoaderData: () => inputs.loaderData,
    navigate: inputs.navigate,
    submitAction: inputs.submitAction,
    prefetch: inputs.prefetch,
    Link: TanstackAdapterLink,
    Outlet: TanstackAdapterOutlet
  }
}

/** Root route component mounted inside TanStack Router v1 publishing the active `IRouterBridge`. */
export function TanstackRootShell(): ReactNode {
  /** Active route records used for title, scroll, action, and leave-guard resolution. */
  const routes = useContext(TanstackRoutesContext)
  /** Whether this router shell owns writing `document.title` for matched routes. */
  const manageTitle = useContext(TanstackManageTitleContext)
  /** Active TanStack Router instance. */
  const router = useRouter()
  /** Real TanStack Router location state. */
  const tsLoc = useLocation()
  /** Real TanStack Router dynamic route params across active matches. */
  const tsParams = useParams({ strict: false })
  /** Active TanStack Router route matches carrying loader data. */
  const tsMatches = useMatches()

  /** Normalized current pathname. */
  const pathname = normalizePathname(tsLoc.pathname || '/')
  /** Normalized string-valued route parameter map. */
  const params = useMemo(() => normalizeTanstackParams(tsParams), [tsParams])
  /** Parsed reactive query parameters from `location.searchStr` / `location.search`. */
  const query = useMemo(
    () => parseTanstackQuery(tsLoc.searchStr, tsLoc.search),
    [tsLoc.searchStr, tsLoc.search]
  )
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
  /** Loader data resolved from the deepest matched TanStack route. */
  const loaderData = useMemo(() => resolveTanstackLoaderData(tsMatches), [tsMatches])

  usePageTitle(manageTitle ? activeTitle : undefined)
  useRouteScroll(pathname, activeScroll)

  /** Ref tracking the latest pathname for scroll save inside `navigateImpl`. */
  const pathnameRef = useRef<string>(pathname)
  pathnameRef.current = pathname
  /** Ref tracking the latest route-level leave guard without stale closures. */
  const leaveGuardRef = useRef<ILeaveGuardFn | undefined>(activeLeaveGuard)
  leaveGuardRef.current = activeLeaveGuard
  /** Ref capturing the blocking reason from the most recent `shouldBlockFn` call. */
  const blockedReasonRef = useRef<string | undefined>(undefined)

  /** TanStack Router blocker predicate consulting route and imperative leave guards. */
  const shouldBlockFn = useCallback(
    (args: {
      readonly current: { readonly pathname: string; readonly search: unknown }
      readonly next: { readonly pathname: string; readonly search: unknown }
    }): boolean => {
      /** Normalized source pathname. */
      const from = normalizePathname(args.current.pathname || '/')
      /** Normalized destination pathname. */
      const to = normalizePathname(args.next.pathname || '/')
      if (from === to && areSearchObjectsEqual(args.current.search, args.next.search)) return false
      /** Blocking reason returned by active leave guards, if navigation must pause. */
      const reason = leaveGuardRegistry.evaluate(from, to, leaveGuardRef.current)
      if (reason === undefined) return false
      blockedReasonRef.current = reason
      return true
    },
    []
  )

  /** Live TanStack Router navigation blocker resolver. */
  const blocker = useBlocker({
    shouldBlockFn,
    withResolver: true,
    enableBeforeUnload: false
  })

  useEffect(() => {
    if (blocker.status !== 'blocked') return
    /** Controllable blocked navigation event published to confirm handlers and debug hook. */
    const event = createTanstackBlockedEvent(
      normalizePathname(blocker.current.pathname || '/'),
      normalizePathname(blocker.next.pathname || '/'),
      blockedReasonRef.current ?? 'Unsaved changes',
      blocker.proceed,
      blocker.reset
    )
    leaveGuardRegistry.handleBlocked(event)
  }, [blocker])

  /** Programmatic navigation callback supporting query serialization, replace, and scroll overrides. */
  const navigateImpl = useCallback(
    (to: string, options?: boolean | INavigateOptions): Promise<void> => {
      /** Normalized navigation options. */
      const opts = normalizeNavigateOptions(options)
      /** Destination URL with optional query parameters serialized. */
      const target = serializeNavigationTarget(to, opts.query)
      scrollManager.savePosition(pathnameRef.current)
      if (opts.scroll !== undefined) scrollManager.setNextScrollMode(opts.scroll)
      return router.navigate({ to: target as never, replace: opts.replace === true })
    },
    [router]
  )

  /** Executes the active route's declared `action` effect with `payload`. */
  const submitActionImpl = useCallback(
    (payload?: unknown): Promise<unknown> =>
      executeTanstackRouteAction(activeRoute, pathname, params, query, payload),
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
      createTanstackBridge({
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
