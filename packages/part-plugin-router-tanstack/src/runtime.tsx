/**
 * `@migaia/part-plugin-router-tanstack/runtime`: Real `@tanstack/react-router` v1 adapter exposing
 * the canonical zero-diff interface (`AppRouter`, `useRouteParams`, `useRouteContext`,
 * `useRouterLocation`, `navigate`, `RouterLink`, `RouterOutlet`, `registerDynamicRoute`,
 * `matchRoutePattern`) supporting both TanStack `routeContext` and React Context propagation.
 */
import {
  createBrowserHistory,
  createHashHistory,
  createMemoryHistory,
  createRootRoute,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet as TanstackOutlet,
  RouterProvider,
  useLocation as useTanstackLocation,
  useParams as useTanstackParams,
  useRouteContext as useTanstackRouteContext,
  useRouter as useTanstackRouter,
  type AnyRoute,
  type RouteComponent,
  type RouterHistory
} from '@tanstack/react-router'
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode
} from 'react'
import {
  buildRouteHierarchy,
  computeRelativeChildPath,
  evaluateRouteGuard,
  matchRoutePattern,
  mergeRouteRecords,
  navigate,
  registerDynamicRoute,
  RouteReactContext,
  RouterBridgeProvider,
  RouterLink,
  RouterOutlet,
  toTanstackPath,
  useRouteContext,
  useRouteParams,
  useRouterLocation,
  type IAppRouterProps,
  type INavigateOptions,
  type IRouteContextValue,
  type IRouteHierarchy,
  type IRouteParams,
  type IRouteRecord,
  type IRouterBridge,
  type IRouterLocation
} from '@migaia/part-plugin-router/runtime'

/** Internal runtime configuration shared between `AppRouter` and the TanStack root route shell. */
type ITanstackRuntimeConfig = {
  /** Ref pointing to the current merged route table for guard evaluation. */
  readonly routesRef: { current: readonly IRouteRecord[] }
  /** Ref pointing to the latest context value for guard evaluation. */
  readonly contextRef: { current: IRouteContextValue }
  /** Active context propagation engine (`'tanstack'` or `'react'`). */
  readonly contextEngine: 'react' | 'tanstack'
  /** Registers a new dynamic route into `AppRouter` state. */
  readonly registerRoute: (route: IRouteRecord) => void
}

/** Empty frozen params map. */
const EMPTY_PARAMS: IRouteParams = Object.freeze({})

/** Empty frozen context map. */
const EMPTY_CONTEXT: IRouteContextValue = Object.freeze({})

/** Internal React Context carrying mutable refs to the TanStack root route shell. */
const TanstackRuntimeConfigContext = createContext<ITanstackRuntimeConfig | undefined>(undefined)

/** Renders TanStack Router's real `<Outlet />` without extra wrapper elements. */
function renderTanstackOutlet(): ReactNode {
  return createElement(TanstackOutlet)
}

/** Converts TanStack `useParams` record into a clean string-valued `IRouteParams`. */
function normalizeTanstackParams(raw: unknown): IRouteParams {
  if (typeof raw !== 'object' || raw === null) return EMPTY_PARAMS
  /** Normalized parameter entries. */
  const out: Record<string, string> = {}
  /** Whether any parameter entry exists. */
  let hasAny = false
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === undefined || v === null) continue
    out[k === '_splat' ? '*' : k] = String(v)
    hasAny = true
  }
  return hasAny ? out : EMPTY_PARAMS
}

/** Normalizes TanStack `useRouteContext` output into `IRouteContextValue`. */
function normalizeRouteContext(raw: unknown): IRouteContextValue {
  if (typeof raw !== 'object' || raw === null) return EMPTY_CONTEXT
  return raw as IRouteContextValue
}

/** Creates the appropriate TanStack Router history instance for the chosen mode. */
function createAdapterHistory(
  mode: 'browser' | 'hash' | 'memory',
  initialPath?: string
): RouterHistory {
  if (mode === 'memory' || typeof window === 'undefined') {
    return createMemoryHistory({ initialEntries: [initialPath ?? '/'] })
  }
  if (mode === 'hash') return createHashHistory()
  return createBrowserHistory()
}

/** Internal React Context carrying a custom not-found renderer when supplied by `AppRouter`. */
const TanstackNotFoundContext = createContext<
  ComponentType<{ readonly pathname: string }> | undefined
>(undefined)

/** Renders custom or default not-found fallback for TanStack Router. */
function TanstackNotFoundShell(): ReactNode {
  /** Optional custom not-found component provided to `AppRouter`. */
  const CustomNotFound = useContext(TanstackNotFoundContext)
  /** Active TanStack location. */
  const loc = useTanstackLocation()
  /** Current pathname. */
  const pathname = loc.pathname || '/'
  if (CustomNotFound) return createElement(CustomNotFound, { pathname })
  return <div data-router-not-found="true">Not Found: {pathname}</div>
}

/**
 * Root route component rendered inside TanStack Router, bridging real TanStack hooks into
 * `RouterBridgeProvider`.
 */
function TanstackRootShell(): ReactNode {
  /** Runtime config ref bundle from `AppRouter`. */
  const runtimeCfg = useContext(TanstackRuntimeConfigContext)
  /** Active TanStack router instance. */
  const router = useTanstackRouter()
  /** Real TanStack location state. */
  const tsLoc = useTanstackLocation()
  /** Real TanStack dynamic params across active matches. */
  const tsParams = useTanstackParams({ strict: false })
  /** Real TanStack routeContext value. */
  const tsRouteCtx = useTanstackRouteContext({ strict: false })
  /** React Context fallback value (used when `contextEngine === 'react'`). */
  const reactCtx = useContext(RouteReactContext)

  /** Normalized engine-agnostic location snapshot. */
  const location = useMemo<IRouterLocation>(
    () => ({
      pathname: tsLoc.pathname || '/',
      search: tsLoc.searchStr ?? '',
      hash: tsLoc.hash ?? ''
    }),
    [tsLoc.pathname, tsLoc.searchStr, tsLoc.hash]
  )

  /** Normalized string-valued params snapshot. */
  const params = useMemo(() => normalizeTanstackParams(tsParams), [tsParams])

  /** Effective context object chosen by `contextEngine` (`'tanstack'` vs `'react'`). */
  const resolvedContext = useMemo<IRouteContextValue>(
    () => (runtimeCfg?.contextEngine === 'react' ? reactCtx : normalizeRouteContext(tsRouteCtx)),
    [runtimeCfg?.contextEngine, reactCtx, tsRouteCtx]
  )

  /** Latest pathname ref for guard `from` checks. */
  const pathnameRef = useRef(location.pathname)
  pathnameRef.current = location.pathname

  /** Guarded navigation handler driving real TanStack Router `router.navigate`. */
  const navigateImpl = useCallback(
    async (to: string, options?: INavigateOptions): Promise<boolean> => {
      /** Active routes for guard lookup. */
      const routes = runtimeCfg?.routesRef.current ?? []
      /** Active context for guard evaluation. */
      const ctxVal = runtimeCfg?.contextRef.current ?? EMPTY_CONTEXT
      /** Guard evaluation verdict. */
      const outcome = await evaluateRouteGuard(routes, to, pathnameRef.current, ctxVal)
      if (!outcome.allowed) return false
      await router.navigate({
        to: outcome.target as never,
        replace: Boolean(options?.replace)
      })
      return true
    },
    [router, runtimeCfg]
  )

  /** Registers a dynamic route on the owning `AppRouter`. */
  const registerRoute = useCallback(
    (route: IRouteRecord) => {
      runtimeCfg?.registerRoute(route)
    },
    [runtimeCfg]
  )

  /** Bridge object published to `RouterBridgeProvider`. */
  const bridge = useMemo<IRouterBridge>(
    () => ({
      location,
      params,
      context: resolvedContext,
      navigate: navigateImpl,
      registerRoute,
      renderOutlet: renderTanstackOutlet
    }),
    [location, params, resolvedContext, navigateImpl, registerRoute]
  )

  return createElement(RouterBridgeProvider, { bridge }, createElement(TanstackOutlet))
}

/** Recursively builds TanStack Router child routes in O(n) from the pre-indexed hierarchy. */
function buildTanstackBranch(
  record: IRouteRecord,
  parentRoute: AnyRoute,
  parentPath: string | undefined,
  hierarchy: IRouteHierarchy
): AnyRoute {
  /** Raw relative path below parent (or full path at root level). */
  const rawPath =
    parentPath === undefined ? record.path : computeRelativeChildPath(parentPath, record.path)
  /** TanStack syntax route path (`$param` / `$`). */
  const tsPath = toTanstackPath(rawPath)
  /** Created TanStack route node. */
  const node = createRoute({
    getParentRoute: () => parentRoute,
    path: tsPath,
    component: record.component as RouteComponent
  })
  /** Direct children of this route. */
  const kids = hierarchy.childrenByParent.get(record.id)
  if (!kids || kids.length === 0) return node
  /** Built TanStack child route nodes. */
  const childNodes = kids.map((child) => buildTanstackBranch(child, node, record.path, hierarchy))
  return node.addChildren(childNodes)
}

/** Builds a complete TanStack Router route tree from declarative `IRouteRecord[]`. */
function buildTanstackRouteTree(
  routes: readonly IRouteRecord[],
  contextEngine: 'react' | 'tanstack'
): AnyRoute {
  /** Root route created with or without TanStack `routeContext`. */
  const rootRoute =
    contextEngine === 'tanstack'
      ? createRootRouteWithContext<IRouteContextValue>()({
          component: TanstackRootShell,
          notFoundComponent: TanstackNotFoundShell
        })
      : createRootRoute({
          component: TanstackRootShell,
          notFoundComponent: TanstackNotFoundShell
        })
  /** Indexed route hierarchy. */
  const hierarchy = buildRouteHierarchy(routes)
  /** Built top-level route branches. */
  const branches = hierarchy.roots.map((r) =>
    buildTanstackBranch(r, rootRoute, undefined, hierarchy)
  )
  return rootRoute.addChildren(branches)
}

/**
 * TanStack Router `AppRouter` exposing identical observable DOM & behavior to React Router and
 * Builtin.
 */
export function AppRouter({
  routes,
  initialPath,
  mode,
  basepath,
  context = EMPTY_CONTEXT,
  contextEngine = 'tanstack',
  notFound
}: IAppRouterProps): ReactNode {
  /** Effective history mode. */
  const resolvedMode: 'browser' | 'hash' | 'memory' =
    mode ?? (initialPath !== undefined || typeof window === 'undefined' ? 'memory' : 'browser')
  /** Dynamically registered routes added at runtime. */
  const [dynamicRoutes, setDynamicRoutes] = useState<readonly IRouteRecord[]>([])
  /** Ref mirror of dynamic routes so router rebuilds never drop dynamically registered routes. */
  const dynamicRoutesRef = useRef<readonly IRouteRecord[]>(dynamicRoutes)
  dynamicRoutesRef.current = dynamicRoutes
  /** Combined route list. */
  const allRoutes = useMemo(() => mergeRouteRecords(routes, dynamicRoutes), [routes, dynamicRoutes])

  /** Stable history instance preserved across dynamic route registrations. */
  const historyRef = useRef<RouterHistory | undefined>(undefined)
  if (historyRef.current === undefined) {
    historyRef.current = createAdapterHistory(resolvedMode, initialPath)
  }

  /** Mutable refs read by `TanstackRootShell` for guard checks. */
  const routesRef = useRef(allRoutes)
  routesRef.current = allRoutes
  /** Mutable context ref read by `TanstackRootShell` for guard checks. */
  const contextRef = useRef(context)
  contextRef.current = context

  /**
   * Live TanStack Router instance preserved across `context` updates and dynamic route
   * registrations.
   */
  const router = useMemo(() => {
    /** Effective route list combining latest base routes with any registered dynamic routes. */
    const initialMerged = mergeRouteRecords(routes, dynamicRoutesRef.current)
    /** Built route tree for the merged route list. */
    const routeTree = buildTanstackRouteTree(initialMerged, contextEngine)
    return createRouter({
      routeTree,
      history: historyRef.current,
      context: contextRef.current,
      ...(basepath !== undefined ? { basepath } : {})
    })
  }, [routes, contextEngine, basepath])

  /** Latest router ref for synchronous dynamic route updates. */
  const routerRef = useRef(router)
  routerRef.current = router

  // Propagate live `context` updates into TanStack Router without recreating the router instance.
  useEffect(() => {
    router.update({ context })
    void router.load()
  }, [router, context])

  /** Registers a route dynamically at runtime and updates the live TanStack routeTree synchronously. */
  const registerRoute = useCallback(
    (route: IRouteRecord) => {
      /** Merged dynamic routes including the new route. */
      const nextDynamic = mergeRouteRecords(dynamicRoutesRef.current, [route])
      dynamicRoutesRef.current = nextDynamic
      /** Merged full route table including the new dynamic route. */
      const nextRoutes = mergeRouteRecords(routesRef.current, [route])
      routesRef.current = nextRoutes
      /** Rebuilt route tree applied synchronously to the live router. */
      const nextTree = buildTanstackRouteTree(nextRoutes, contextEngine)
      routerRef.current.update({ routeTree: nextTree })
      void routerRef.current.load()
      setDynamicRoutes(nextDynamic)
    },
    [contextEngine]
  )

  // Enforce guards on initial mount if initial location matches a guarded route.
  useEffect(() => {
    /** Starting pathname in history. */
    const startPath = historyRef.current?.location.pathname ?? '/'
    void evaluateRouteGuard(routesRef.current, startPath, startPath, contextRef.current).then(
      (outcome) => {
        if (outcome.allowed && outcome.target !== startPath) {
          void router.navigate({ to: outcome.target as never, replace: true })
        }
      }
    )
  }, [router])

  /** Config object provided to `TanstackRootShell`. */
  const runtimeCfg = useMemo<ITanstackRuntimeConfig>(
    () => ({
      routesRef,
      contextRef,
      contextEngine,
      registerRoute
    }),
    [contextEngine, registerRoute]
  )

  return createElement(
    TanstackNotFoundContext.Provider,
    { value: notFound },
    createElement(
      TanstackRuntimeConfigContext.Provider,
      { value: runtimeCfg },
      createElement(
        RouteReactContext.Provider,
        { value: context },
        createElement(RouterProvider, { router, context })
      )
    )
  )
}

export {
  matchRoutePattern,
  navigate,
  registerDynamicRoute,
  RouterLink,
  RouterOutlet,
  useRouteContext,
  useRouteParams,
  useRouterLocation
}
export type {
  IAppRouterProps,
  INavigateOptions,
  IRouteContextValue,
  IRouteGuard,
  IRouteGuardContext,
  IRouteMatchResult,
  IRouteParams,
  IRouteRecord,
  IRouterLinkProps,
  IRouterLocation,
  IRouterOutletProps
} from '@migaia/part-plugin-router/runtime'
