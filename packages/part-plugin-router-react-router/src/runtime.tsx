/**
 * `@migaia/part-plugin-router-react-router/runtime`: Real `react-router` v8 adapter exposing the
 * canonical zero-diff interface (`AppRouter`, `useRouteParams`, `useRouteContext`,
 * `useRouterLocation`, `navigate`, `RouterLink`, `RouterOutlet`, `registerDynamicRoute`,
 * `matchRoutePattern`) with React Context propagation.
 */
import {
  createBrowserRouter,
  createHashRouter,
  createMemoryRouter,
  Outlet as ReactRouterOutlet,
  RouterProvider,
  useLocation as useReactRouterLocation,
  useNavigate as useReactRouterNavigate,
  useParams as useReactRouterParams,
  type RouteObject
} from 'react-router'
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
  toReactRouterPath,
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

/** Internal runtime configuration shared between `AppRouter` and the React Router root shell. */
type IReactRouterRuntimeConfig = {
  /** Ref pointing to the merged route list for guard checks. */
  readonly routesRef: { current: readonly IRouteRecord[] }
  /** Ref pointing to the latest context value for guard checks. */
  readonly contextRef: { current: IRouteContextValue }
  /** Ref tracking the latest full path so dynamic route rebuilds preserve location. */
  readonly currentFullPathRef: { current: string }
  /** Registers a dynamic route into `AppRouter` state. */
  readonly registerRoute: (route: IRouteRecord) => void
}

/** Empty frozen params map. */
const EMPTY_PARAMS: IRouteParams = Object.freeze({})

/** Empty frozen context map. */
const EMPTY_CONTEXT: IRouteContextValue = Object.freeze({})

/** Internal React Context carrying mutable refs into `ReactRouterRootShell`. */
const ReactRouterRuntimeConfigContext = createContext<IReactRouterRuntimeConfig | undefined>(
  undefined
)

/** Renders React Router's real `<Outlet />` without extra wrapper elements. */
function renderReactRouterOutlet(): ReactNode {
  return createElement(ReactRouterOutlet)
}

/** Converts React Router `useParams` record into a clean string-valued `IRouteParams`. */
function normalizeReactRouterParams(
  raw: Readonly<Record<string, string | undefined>>
): IRouteParams {
  /** Normalized entries. */
  const out: Record<string, string> = {}
  /** Whether any param is defined. */
  let hasAny = false
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue
    out[k] = v
    hasAny = true
  }
  return hasAny ? out : EMPTY_PARAMS
}

/** Internal React Context carrying a custom not-found renderer when supplied by `AppRouter`. */
const ReactRouterNotFoundContext = createContext<
  ComponentType<{ readonly pathname: string }> | undefined
>(undefined)

/** Renders custom or default not-found fallback for React Router. */
function ReactRouterNotFoundShell(): ReactNode {
  /** Optional custom not-found component provided to `AppRouter`. */
  const CustomNotFound = useContext(ReactRouterNotFoundContext)
  /** Active React Router location. */
  const loc = useReactRouterLocation()
  /** Current pathname. */
  const pathname = loc.pathname || '/'
  if (CustomNotFound) return createElement(CustomNotFound, { pathname })
  return <div data-router-not-found="true">Not Found: {pathname}</div>
}

/**
 * Root layout route mounted inside React Router v8, bridging real hooks into
 * `RouterBridgeProvider`.
 */
function ReactRouterRootShell(): ReactNode {
  /** Runtime config ref bundle from `AppRouter`. */
  const runtimeCfg = useContext(ReactRouterRuntimeConfigContext)
  /** Real React Router location state. */
  const rrLoc = useReactRouterLocation()
  /** Real React Router dynamic params. */
  const rrParams = useReactRouterParams()
  /** Real React Router navigate handle. */
  const rrNavigate = useReactRouterNavigate()
  /** Propagated React Context value. */
  const reactCtx = useContext(RouteReactContext)

  /** Normalized engine-agnostic location snapshot. */
  const location = useMemo<IRouterLocation>(
    () => ({
      pathname: rrLoc.pathname || '/',
      search: rrLoc.search ?? '',
      hash: rrLoc.hash ?? ''
    }),
    [rrLoc.pathname, rrLoc.search, rrLoc.hash]
  )

  if (runtimeCfg) {
    runtimeCfg.currentFullPathRef.current = `${location.pathname}${location.search}${location.hash}`
  }

  /** Normalized dynamic route params. */
  const params = useMemo(() => normalizeReactRouterParams(rrParams), [rrParams])

  /** Latest pathname ref for guard `from` calculation. */
  const pathnameRef = useRef(location.pathname)
  pathnameRef.current = location.pathname

  /** Guarded navigation handler driving real React Router `rrNavigate`. */
  const navigateImpl = useCallback(
    async (to: string, options?: INavigateOptions): Promise<boolean> => {
      /** Active routes for guard lookup. */
      const routes = runtimeCfg?.routesRef.current ?? []
      /** Active context for guard evaluation. */
      const ctxVal = runtimeCfg?.contextRef.current ?? EMPTY_CONTEXT
      /** Guard evaluation verdict. */
      const outcome = await evaluateRouteGuard(routes, to, pathnameRef.current, ctxVal)
      if (!outcome.allowed) return false
      if (runtimeCfg) runtimeCfg.currentFullPathRef.current = outcome.target
      await rrNavigate(outcome.target, { replace: Boolean(options?.replace) })
      return true
    },
    [rrNavigate, runtimeCfg]
  )

  /** Registers a dynamic route on the owning `AppRouter`. */
  const registerRoute = useCallback(
    (route: IRouteRecord) => {
      runtimeCfg?.registerRoute(route)
    },
    [runtimeCfg]
  )

  /** Bridge published to `RouterBridgeProvider`. */
  const bridge = useMemo<IRouterBridge>(
    () => ({
      location,
      params,
      context: reactCtx,
      navigate: navigateImpl,
      registerRoute,
      renderOutlet: renderReactRouterOutlet
    }),
    [location, params, reactCtx, navigateImpl, registerRoute]
  )

  return createElement(RouterBridgeProvider, { bridge }, createElement(ReactRouterOutlet))
}

/** Recursively converts a pre-indexed route hierarchy branch into React Router `RouteObject`. */
function buildReactRouterBranch(
  record: IRouteRecord,
  parentPath: string | undefined,
  hierarchy: IRouteHierarchy
): RouteObject {
  /** Relative path beneath parent or full path at root level. */
  const rawPath =
    parentPath === undefined ? record.path : computeRelativeChildPath(parentPath, record.path)
  /** React Router syntax path (`:param` / `*`). */
  const rrPath = toReactRouterPath(rawPath)
  /** Direct children of this route. */
  const kids = hierarchy.childrenByParent.get(record.id)
  /** Child route objects. */
  const children = kids?.map((child) => buildReactRouterBranch(child, record.path, hierarchy))

  if (parentPath !== undefined && rrPath === '/') {
    return {
      id: record.id,
      index: true,
      Component: record.component as ComponentType
    }
  }

  /** Normalized path without leading slash when nested under a parent route. */
  const normalizedPath =
    parentPath !== undefined && rrPath.startsWith('/') ? rrPath.slice(1) : rrPath
  return {
    id: record.id,
    path: normalizedPath,
    Component: record.component as ComponentType,
    ...(children && children.length > 0 ? { children } : {})
  }
}

/** Creates a complete React Router v8 route object table with root shell and not-found fallback. */
function buildReactRouterRoutes(routes: readonly IRouteRecord[]): RouteObject[] {
  /** Indexed route hierarchy. */
  const hierarchy = buildRouteHierarchy(routes)
  /** Converted route branches. */
  const branches = hierarchy.roots.map((r) => buildReactRouterBranch(r, undefined, hierarchy))
  /** Fallback wildcard route when no declared route matches. */
  const notFoundRoute: RouteObject = {
    id: '__part_not_found__',
    path: '*',
    Component: ReactRouterNotFoundShell
  }
  return [
    {
      id: '__part_root__',
      path: '/',
      Component: ReactRouterRootShell,
      children: [...branches, notFoundRoute]
    }
  ]
}

/** Creates the React Router v8 data router instance for the active history mode. */
function createDataRouter(
  mode: 'browser' | 'hash' | 'memory',
  routeObjects: RouteObject[],
  initialEntry: string,
  basepath?: string
) {
  if (mode === 'memory' || typeof window === 'undefined') {
    return createMemoryRouter(routeObjects, {
      initialEntries: [initialEntry],
      ...(basepath !== undefined ? { basename: basepath } : {})
    })
  }
  if (mode === 'hash') {
    return createHashRouter(
      routeObjects,
      basepath !== undefined ? { basename: basepath } : undefined
    )
  }
  return createBrowserRouter(
    routeObjects,
    basepath !== undefined ? { basename: basepath } : undefined
  )
}

/**
 * React Router v8 `AppRouter` exposing identical observable DOM & behavior to TanStack Router and
 * Builtin.
 */
export function AppRouter({
  routes,
  initialPath,
  mode,
  basepath,
  context = EMPTY_CONTEXT,
  notFound
}: IAppRouterProps): ReactNode {
  /** Effective history mode. */
  const resolvedMode: 'browser' | 'hash' | 'memory' =
    mode ?? (initialPath !== undefined || typeof window === 'undefined' ? 'memory' : 'browser')
  /** Dynamically registered routes added at runtime. */
  const [dynamicRoutes, setDynamicRoutes] = useState<readonly IRouteRecord[]>([])
  /** Combined route list. */
  const allRoutes = useMemo(() => mergeRouteRecords(routes, dynamicRoutes), [routes, dynamicRoutes])

  /** Mutable refs read by `ReactRouterRootShell`. */
  const routesRef = useRef(allRoutes)
  routesRef.current = allRoutes
  /** Mutable context ref read by `ReactRouterRootShell`. */
  const contextRef = useRef(context)
  contextRef.current = context
  /** Tracks current full URL across dynamic route rebuilds. */
  const currentFullPathRef = useRef(initialPath ?? '/')

  /**
   * Live React Router v8 data router created from initial routes and patched synchronously on
   * dynamic registration.
   */
  const router = useMemo(() => {
    /** Converted route objects. */
    const routeObjects = buildReactRouterRoutes(routes)
    return createDataRouter(resolvedMode, routeObjects, currentFullPathRef.current, basepath)
  }, [routes, resolvedMode, basepath])

  /** Latest router ref for synchronous dynamic route patching. */
  const routerRef = useRef(router)
  routerRef.current = router

  /** Registers a route dynamically at runtime and patches the live React Router synchronously. */
  const registerRoute = useCallback((route: IRouteRecord) => {
    /** Merged route table including the new route. */
    const nextRoutes = mergeRouteRecords(routesRef.current, [route])
    routesRef.current = nextRoutes
    /** Hierarchy containing the newly added route for relative path calculation. */
    const hierarchy = buildRouteHierarchy(nextRoutes)
    /** Parent route record if this dynamic route is nested. */
    const parentRec = route.parent !== undefined ? hierarchy.byId.get(route.parent) : undefined
    /** New React Router route object branch. */
    const branch: RouteObject = {
      id: route.id,
      ...buildReactRouterBranch(route, parentRec?.path, hierarchy)
    }
    routerRef.current.patchRoutes(parentRec ? parentRec.id : '__part_root__', [branch])
    setDynamicRoutes((prev) => mergeRouteRecords(prev, [route]))
  }, [])

  // Enforce guards on initial mount if initial location matches a guarded route.
  useEffect(() => {
    /** Starting pathname. */
    const startPath = router.state.location.pathname || '/'
    void evaluateRouteGuard(routesRef.current, startPath, startPath, contextRef.current).then(
      (outcome) => {
        if (outcome.allowed && outcome.target !== startPath) {
          void router.navigate(outcome.target, { replace: true })
        }
      }
    )
  }, [router])

  /** Config object provided to `ReactRouterRootShell`. */
  const runtimeCfg = useMemo<IReactRouterRuntimeConfig>(
    () => ({
      routesRef,
      contextRef,
      currentFullPathRef,
      registerRoute
    }),
    [registerRoute]
  )

  return createElement(
    ReactRouterNotFoundContext.Provider,
    { value: notFound },
    createElement(
      ReactRouterRuntimeConfigContext.Provider,
      { value: runtimeCfg },
      createElement(
        RouteReactContext.Provider,
        { value: context },
        createElement(RouterProvider, { router })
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
