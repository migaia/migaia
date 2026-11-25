/**
 * Shared React router bridge, context propagation, and built-in `AppRouter` runtime for
 * `@migaia/part-plugin-router`. Every router engine adapter (`builtin`, `tanstack`, `react-router`)
 * populates `RouterBridgeProvider` so `RouterLink`, `RouterOutlet`, `useRouteParams`,
 * `useRouteContext`, `useRouterLocation`, `navigate`, and `registerDynamicRoute` behave identically
 * across engines.
 */
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import {
  evaluateRouteGuard,
  matchRouteChain,
  mergeRouteRecords,
  parseLocationString,
  type IAppRouterProps,
  type INavigateOptions,
  type IRouteContextValue,
  type IRouteParams,
  type IRouteRecord,
  type IRouterLocation
} from './match.ts'

/**
 * Shared bridge interface provided by every active router engine (`builtin`, `tanstack`,
 * `react-router`).
 */
export type IRouterBridge = {
  /** Current location snapshot. */
  readonly location: IRouterLocation
  /** Matched dynamic route parameters. */
  readonly params: IRouteParams
  /** Active propagated route context. */
  readonly context: IRouteContextValue
  /** Engine-backed navigation respecting route guards. */
  readonly navigate: (to: string, options?: INavigateOptions) => Promise<boolean>
  /** Registers or replaces a route dynamically at runtime. */
  readonly registerRoute: (route: IRouteRecord) => void
  /** Renders the active child route inside `RouterOutlet`. */
  readonly renderOutlet: () => ReactNode
}

/** Props for `RouterBridgeProvider`. */
export type IRouterBridgeProviderProps = {
  /** Active engine bridge instance. */
  readonly bridge: IRouterBridge
  /** Subtree consuming router hooks and primitives. */
  readonly children?: ReactNode
}

/** Props for `RouterOutlet`. */
export type IRouterOutletProps = {
  /** Optional outlet name for multi-outlet metadata declarations. */
  readonly name?: string
  /** Optional fallback children when rendered outside an active route outlet. */
  readonly children?: ReactNode
}

/** Props for `RouterLink`. */
export type IRouterLinkProps = {
  /** Destination route path. */
  readonly to: string
  /** Whether to replace the current history entry. */
  readonly replace?: boolean
  /** Optional link text when no children are supplied. */
  readonly label?: string
  /** Optional CSS class name. */
  readonly className?: string
  /** Optional nested children rendered inside the anchor. */
  readonly children?: ReactNode
  /** Optional callback invoked after triggering navigation. */
  readonly onPress?: () => void
}

/** Empty frozen params map returned when no route params are matched. */
const EMPTY_PARAMS: IRouteParams = Object.freeze({})

/** Empty frozen context map returned when no route context is provided. */
const EMPTY_CONTEXT: IRouteContextValue = Object.freeze({})

/** React Context carrying the active engine bridge. */
export const RouterBridgeContext = createContext<IRouterBridge | undefined>(undefined)

/** React Context carrying route context values when `contextEngine === 'react'`. */
export const RouteReactContext = createContext<IRouteContextValue>(EMPTY_CONTEXT)

/**
 * Stack of mounted router bridges so imperative `navigate()` and `registerDynamicRoute()` target
 * the active instance.
 */
class ActiveBridgeRegistry {
  /** Mounted bridges in mount order (last element is active). */
  readonly #stack: IRouterBridge[] = []

  /** Returns the currently active bridge, if any. */
  current(): IRouterBridge | undefined {
    return this.#stack.length > 0 ? this.#stack[this.#stack.length - 1] : undefined
  }

  /** Registers or updates a bridge slot and returns an unregister disposer. */
  attach(holder: { bridge: IRouterBridge }): () => void {
    /** Proxy bridge delegating to the latest value inside `holder`. */
    const proxy: IRouterBridge = {
      get location() {
        return holder.bridge.location
      },
      get params() {
        return holder.bridge.params
      },
      get context() {
        return holder.bridge.context
      },
      navigate: (to, options) => holder.bridge.navigate(to, options),
      registerRoute: (route) => holder.bridge.registerRoute(route),
      renderOutlet: () => holder.bridge.renderOutlet()
    }
    this.#stack.push(proxy)
    return () => {
      /** Index of this proxy in the mount stack. */
      const idx = this.#stack.lastIndexOf(proxy)
      if (idx >= 0) this.#stack.splice(idx, 1)
    }
  }
}

/** Module-level registry connecting imperative helpers to the mounted `AppRouter`. */
const activeBridges = new ActiveBridgeRegistry()

/** Reads the current browser location safely (SSR-safe fallback). */
function readBrowserLocation(
  mode: 'browser' | 'hash' | 'memory',
  initialPath?: string
): IRouterLocation {
  if (mode === 'memory' || typeof window === 'undefined') {
    return parseLocationString(initialPath ?? '/')
  }
  if (mode === 'hash') {
    /** Hash string stripped of leading `#`. */
    const raw = window.location.hash.replace(/^#/, '') || initialPath || '/'
    return parseLocationString(raw)
  }
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search,
    hash: window.location.hash
  }
}

/** Writes a location update into browser history for `browser` or `hash` modes. */
function writeBrowserHistory(
  mode: 'browser' | 'hash' | 'memory',
  target: string,
  replace: boolean
): void {
  if (mode === 'memory' || typeof window === 'undefined') return
  if (mode === 'hash') {
    /** Target hash fragment. */
    const nextHash = target.startsWith('#') ? target : `#${target}`
    if (replace) window.history.replaceState(null, '', nextHash)
    else window.history.pushState(null, '', nextHash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  if (replace) window.history.replaceState(null, '', target)
  else window.history.pushState(null, '', target)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export {
  buildRouteHierarchy,
  computeRelativeChildPath,
  evaluateRouteGuard,
  matchRouteChain,
  matchRoutePattern,
  mergeRouteRecords,
  normalizePathname,
  parseLocationString,
  resolveAllFullRoutePaths,
  resolvePageRoutePath,
  toReactRouterPath,
  toTanstackPath,
  type IAppRouterProps,
  type IGuardOutcome,
  type INavigateOptions,
  type IRouteContextValue,
  type IRouteGuard,
  type IRouteGuardContext,
  type IRouteHierarchy,
  type IRouteMatchResult,
  type IRouteParams,
  type IRouteRecord,
  type IRouterLocation
} from './match.ts'

/** Provider installed by every router engine adapter to wire hooks and imperative navigation. */
export function RouterBridgeProvider({ bridge, children }: IRouterBridgeProviderProps): ReactNode {
  /** Mutable holder keeping the active bridge reference fresh without remounting registry entries. */
  const holderRef = useRef({ bridge })
  holderRef.current.bridge = bridge

  useEffect(() => activeBridges.attach(holderRef.current), [])

  return createElement(RouterBridgeContext.Provider, { value: bridge }, children)
}

/** Navigates the active router engine (or browser history fallback) respecting route guards. */
export async function navigate(to: string, options?: INavigateOptions): Promise<boolean> {
  /** Mounted router bridge, if any. */
  const bridge = activeBridges.current()
  if (bridge) return bridge.navigate(to, options)
  if (typeof window === 'undefined') return false
  if (options?.replace) window.history.replaceState(null, '', to)
  else window.history.pushState(null, '', to)
  window.dispatchEvent(new PopStateEvent('popstate'))
  return true
}

/** Legacy synchronous navigation helper forwarding to `navigate`. */
export function navigateRoute(to: string, replace = false): void {
  void navigate(to, { replace })
}

/** Registers a route dynamically on the currently mounted `AppRouter`. */
export function registerDynamicRoute(route: IRouteRecord): void {
  activeBridges.current()?.registerRoute(route)
}

/** Owns browser `popstate` and `hashchange` listeners without local function declarations. */
class BrowserLocationSubscription {
  /** Active history mode (`browser` or `hash`). */
  readonly #mode: 'browser' | 'hash'
  /** Optional fallback initial path. */
  readonly #initialPath: string | undefined
  /** Consumer callback invoked on history updates. */
  readonly #onLocation: (next: IRouterLocation) => void
  /** Stable DOM event listener bound to this subscription instance. */
  readonly #handleEvent = (): void => {
    this.#onLocation(readBrowserLocation(this.#mode, this.#initialPath))
  }

  /** Attaches window history listeners immediately. */
  constructor(
    mode: 'browser' | 'hash',
    initialPath: string | undefined,
    onLocation: (next: IRouterLocation) => void
  ) {
    this.#mode = mode
    this.#initialPath = initialPath
    this.#onLocation = onLocation
    window.addEventListener('popstate', this.#handleEvent)
    window.addEventListener('hashchange', this.#handleEvent)
  }

  /** Detaches window history listeners. */
  dispose(): void {
    window.removeEventListener('popstate', this.#handleEvent)
    window.removeEventListener('hashchange', this.#handleEvent)
  }
}

/** Registers browser `popstate` and `hashchange` listeners and returns an unsubscribe disposer. */
function subscribeBrowserLocation(
  mode: 'browser' | 'hash',
  initialPath: string | undefined,
  onLocation: (next: IRouterLocation) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined
  /** Active DOM subscription instance. */
  const sub = new BrowserLocationSubscription(mode, initialPath, onLocation)
  return () => sub.dispose()
}

/** Subscribes to the active router location (`pathname`, `search`, `hash`). */
export function useRouterLocation(): IRouterLocation {
  /** Active bridge when mounted inside `AppRouter`. */
  const bridge = useContext(RouterBridgeContext)
  /** Fallback browser location state when used outside `AppRouter`. */
  const [fallbackLoc, setFallbackLoc] = useState<IRouterLocation>(() =>
    readBrowserLocation('browser')
  )
  useEffect(() => {
    if (bridge) return undefined
    return subscribeBrowserLocation('browser', undefined, setFallbackLoc)
  }, [bridge])
  return bridge ? bridge.location : fallbackLoc
}

/** Returns extracted dynamic route parameters (`:param` / `$param`) from the active router. */
export function useRouteParams(): IRouteParams {
  /** Active bridge when mounted inside `AppRouter`. */
  const bridge = useContext(RouterBridgeContext)
  return bridge ? bridge.params : EMPTY_PARAMS
}

/**
 * Returns propagated route context from the active router (React Context or TanStack
 * `routeContext`).
 */
export function useRouteContext(): IRouteContextValue {
  /** Active bridge when mounted inside `AppRouter`. */
  const bridge = useContext(RouterBridgeContext)
  /** Fallback React context when used without a bridge. */
  const reactCtx = useContext(RouteReactContext)
  return bridge ? bridge.context : reactCtx
}

/** Renders the active child route inside a layout surface (or fallback children). */
export function RouterOutlet({ children }: IRouterOutletProps): ReactNode {
  /** Active bridge supplying engine-specific outlet rendering. */
  const bridge = useContext(RouterBridgeContext)
  if (bridge) {
    /** Engine-rendered child outlet node. */
    const rendered = bridge.renderOutlet()
    if (rendered !== null && rendered !== undefined) return rendered
  }
  return children ?? null
}

/** Declarative navigation anchor that renders identical DOM across every router engine. */
export function RouterLink({
  to,
  replace,
  label,
  className,
  children,
  onPress
}: IRouterLinkProps): ReactNode {
  /** Active router bridge if inside `AppRouter`. */
  const bridge = useContext(RouterBridgeContext)
  return (
    <a
      href={to}
      className={className}
      onClick={(event) => {
        event.preventDefault()
        if (bridge) void bridge.navigate(to, { replace })
        else void navigate(to, { replace })
        onPress?.()
      }}
    >
      {children ?? label ?? to}
    </a>
  )
}

/** Props for recursive nested outlet renderer inside Builtin `AppRouter`. */
type IChainRendererProps = {
  /** Matched route chain from outermost layout to leaf page. */
  readonly chain: readonly IRouteRecord[]
  /** Current chain index being rendered. */
  readonly index: number
  /** Base bridge without per-level outlet override. */
  readonly baseBridge: IRouterBridge
}

/** Renders one level of a matched nested route chain and wires its child into `RouterOutlet`. */
function BuiltinChainNode({ chain, index, baseBridge }: IChainRendererProps): ReactNode {
  /** Route record at this nesting level. */
  const current = chain[index]
  /** Level-specific bridge whose `renderOutlet` renders the next route in the chain. */
  const scopedBridge = useMemo<IRouterBridge>(
    () => ({
      location: baseBridge.location,
      params: baseBridge.params,
      context: baseBridge.context,
      navigate: baseBridge.navigate,
      registerRoute: baseBridge.registerRoute,
      renderOutlet: () =>
        index + 1 < chain.length
          ? createElement(BuiltinChainNode, { chain, index: index + 1, baseBridge })
          : null
    }),
    [baseBridge, chain, index]
  )
  return createElement(
    RouterBridgeContext.Provider,
    { value: scopedBridge },
    createElement(current.component)
  )
}

/** Default fallback rendered when no route matches the current pathname. */
function DefaultNotFound({ pathname }: { readonly pathname: string }): ReactNode {
  return <div data-router-not-found="true">Not Found: {pathname}</div>
}

/**
 * Engine-agnostic built-in `AppRouter` supporting dynamic routes, nested outlets, guards, and
 * context.
 */
export function AppRouter({
  routes,
  initialPath,
  mode,
  context = EMPTY_CONTEXT,
  notFound: NotFound = DefaultNotFound
}: IAppRouterProps): ReactNode {
  /** Effective history mode (defaults to memory when `initialPath` is set or SSR). */
  const resolvedMode: 'browser' | 'hash' | 'memory' =
    mode ?? (initialPath !== undefined || typeof window === 'undefined' ? 'memory' : 'browser')
  /** Dynamically registered routes added at runtime. */
  const [dynamicRoutes, setDynamicRoutes] = useState<readonly IRouteRecord[]>([])
  /** Combined base + dynamic route table. */
  const allRoutes = useMemo(() => mergeRouteRecords(routes, dynamicRoutes), [routes, dynamicRoutes])
  /** Latest routes ref for stable async guard checks. */
  const routesRef = useRef(allRoutes)
  routesRef.current = allRoutes
  /** Latest context ref for stable async guard checks. */
  const contextRef = useRef(context)
  contextRef.current = context

  /** Current reactive location state. */
  const [location, setLocation] = useState<IRouterLocation>(() =>
    readBrowserLocation(resolvedMode, initialPath)
  )
  /** Latest location ref for guard `from` calculation. */
  const locationRef = useRef(location)
  locationRef.current = location

  /** Guarded navigation handler updating state and history. */
  const navigateImpl = useCallback(
    async (to: string, options?: INavigateOptions): Promise<boolean> => {
      /** Guard verdict for this transition. */
      const outcome = await evaluateRouteGuard(
        routesRef.current,
        to,
        locationRef.current.pathname,
        contextRef.current
      )
      if (!outcome.allowed) return false
      /** Parsed destination location. */
      const nextLoc = parseLocationString(outcome.target)
      setLocation(nextLoc)
      writeBrowserHistory(resolvedMode, outcome.target, Boolean(options?.replace))
      return true
    },
    [resolvedMode]
  )

  /** Runtime dynamic route registration callback. */
  const registerRoute = useCallback((route: IRouteRecord) => {
    setDynamicRoutes((prev) => mergeRouteRecords(prev, [route]))
  }, [])

  // Enforce guards on initial mount if the initial route carries a guard.
  useEffect(() => {
    /** Target pathname on mount. */
    const startPath = locationRef.current.pathname
    void evaluateRouteGuard(routesRef.current, startPath, startPath, contextRef.current).then(
      (outcome) => {
        if (outcome.allowed && outcome.target !== startPath) {
          setLocation(parseLocationString(outcome.target))
          writeBrowserHistory(resolvedMode, outcome.target, true)
        }
      }
    )
  }, [resolvedMode])

  // Subscribe to browser popstate / hashchange when not in memory mode.
  useEffect(() => {
    if (resolvedMode === 'memory') return undefined
    return subscribeBrowserLocation(resolvedMode, initialPath, setLocation)
  }, [resolvedMode, initialPath])

  /** Matched route chain and params for the current pathname. */
  const matched = useMemo(
    () => matchRouteChain(allRoutes, location.pathname),
    [allRoutes, location.pathname]
  )

  /** Base router bridge exposed via `RouterBridgeProvider`. */
  const baseBridge = useMemo<IRouterBridge>(
    () => ({
      location,
      params: matched?.params ?? EMPTY_PARAMS,
      context,
      navigate: navigateImpl,
      registerRoute,
      renderOutlet: () => null
    }),
    [location, matched, context, navigateImpl, registerRoute]
  )

  /** Active route element tree or not-found view. */
  const content = matched
    ? createElement(BuiltinChainNode, { chain: matched.chain, index: 0, baseBridge })
    : createElement(NotFound, { pathname: location.pathname })

  return createElement(
    RouteReactContext.Provider,
    { value: context },
    createElement(RouterBridgeProvider, { bridge: baseBridge }, content)
  )
}
