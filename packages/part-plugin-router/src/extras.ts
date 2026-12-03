/**
 * Engine-agnostic Router Extras runtime (`plugins/router/extras.ts`):
 *
 * - Query string parsing (`parseQueryString`), serialization (`serializeNavigationTarget`), and
 *   `$route` field reads;
 * - Route guard redirect resolution and store-field leave-guard reads;
 * - Per-pathname scroll restoration (`ScrollManager`: `'top' | 'preserve' | 'none'`);
 * - Controllable leave-guard registry (`LeaveGuardRegistry`) with headless-safe
 *   `window.__partomLastBlockedNav`;
 * - Lazy route preloader & prefetch tracking registry (`RoutePrefetchRegistry`).
 */
import { reportRouterError, RouterErrorCode } from './error-code.ts'
import { matchRouteChain, normalizePathname } from './match.ts'
import type {
  IBlockedNavEvent,
  ILeaveConfirmHandler,
  ILeaveGuardFn,
  INavigateOptions,
  IRouteGuardResult,
  IRouteQuery,
  IRouteRecord,
  IRouteScrollMode,
  IRouteState
} from './types.ts'

/** Empty frozen query parameter map shared when a URL has no search parameters. */
export const EMPTY_QUERY: IRouteQuery = Object.freeze({})

/** Ambient compile-time shape for bundler `define: { 'process.env.NODE_ENV': '"production"' }`. */
declare const process: { readonly env: { readonly NODE_ENV?: string } }

/** Default reason message used when a leave guard returns `true` without custom text. */
const DEFAULT_LEAVE_REASON = 'Unsaved changes'

/**
 * Window augmentation surface for deterministic headless inspection of blocked navigation and
 * prefetches.
 */
type IRouterWindowDebug = {
  __partomLastBlockedNav?: IBlockedNavEvent
  __partomPrefetchedRoutes?: readonly string[]
}

/** Parses a URL search string (`'?a=1&b=2'` or `'a=1'`) into a clean `IRouteQuery` dictionary. */
export function parseQueryString(search: string | undefined): IRouteQuery {
  if (search === undefined || search.length === 0 || search === '?') return EMPTY_QUERY
  /** Raw search text stripped of any leading `?`. */
  const clean = search.startsWith('?') ? search.slice(1) : search
  if (clean.length === 0) return EMPTY_QUERY
  /** Native URLSearchParams parser for standard query decoding. */
  const sp = new URLSearchParams(clean)
  /** Decoded query map populated in a single O(n) pass. */
  const out: Record<string, string> = {}
  /** True when at least one query entry was decoded. */
  let hasAny = false
  for (const [key, value] of sp.entries()) {
    out[key] = value
    hasAny = true
  }
  return hasAny ? out : EMPTY_QUERY
}

/**
 * Serializes optional `query` entries onto a destination path while preserving existing search/hash
 * parts.
 */
/**
 * Replaces each `:name` path segment of `to` with `params[name]` (URI-encoded) in one pass over the
 * segments.
 */
export function fillRouteParams(
  to: string,
  params: Readonly<Record<string, unknown>> | undefined
): string {
  if (params === undefined || !to.includes(':')) return to
  /** Path segments with parameters substituted. */
  const segments = to.split('/')
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]
    if (seg.startsWith(':')) segments[i] = encodeURIComponent(String(params[seg.slice(1)] ?? ''))
  }
  return segments.join('/')
}

export function serializeNavigationTarget(
  to: string,
  query?: Readonly<Record<string, unknown>>
): string {
  if (query === undefined) return to
  /** Hash fragment offset in `to`, if present. */
  const hashIdx = to.indexOf('#')
  /** Trailing hash fragment preserved verbatim. */
  const hashPart = hashIdx >= 0 ? to.slice(hashIdx) : ''
  /** Path and search portion preceding any `#`. */
  const beforeHash = hashIdx >= 0 ? to.slice(0, hashIdx) : to
  /** Query string delimiter offset inside `beforeHash`. */
  const qIdx = beforeHash.indexOf('?')
  /** Destination pathname without search or hash. */
  const pathPart = qIdx >= 0 ? beforeHash.slice(0, qIdx) : beforeHash
  /** Existing query parameters merged with `query`. */
  const sp = new URLSearchParams(qIdx >= 0 ? beforeHash.slice(qIdx + 1) : '')
  for (const [key, val] of Object.entries(query)) {
    if (val === undefined || val === null) {
      sp.delete(key)
    } else {
      sp.set(key, String(val))
    }
  }
  /** Serialized query string without leading `?`. */
  const encoded = sp.toString()
  return encoded.length > 0 ? `${pathPart}?${encoded}${hashPart}` : `${pathPart}${hashPart}`
}

/**
 * Preserves `currentSearch` (for example `?lang=zh`) across a declarative route redirect when
 * `redirectTo` does not already specify its own query string.
 */
export function resolveRedirectTarget(redirectTo: string, currentSearch: string): string {
  if (redirectTo.includes('?')) return redirectTo
  /** Trimmed current search string excluding empty `?`. */
  const trimmed = currentSearch.trim()
  if (trimmed.length === 0 || trimmed === '?') return redirectTo
  /** Normalized search string prefixed with `?`. */
  const search = trimmed.startsWith('?') ? trimmed : `?${trimmed}`
  /** Hash delimiter offset inside `redirectTo`, if any. */
  const hashIdx = redirectTo.indexOf('#')
  if (hashIdx < 0) return `${redirectTo}${search}`
  return `${redirectTo.slice(0, hashIdx)}${search}${redirectTo.slice(hashIdx)}`
}

/** Normalizes legacy boolean `replace` or `INavigateOptions` into a uniform options object. */
export function normalizeNavigateOptions(options?: boolean | INavigateOptions): INavigateOptions {
  if (options === undefined) return {}
  if (typeof options === 'boolean') return { replace: options }
  return options
}

/** Traverses a dot-separated field path inside `root` in O(depth). */
export function readDotPath(root: unknown, path: string): unknown {
  /** Current traversal cursor. */
  let cursor: unknown = root
  for (const seg of path.split('.')) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') return undefined
    cursor = (cursor as Record<string, unknown>)[seg]
  }
  return cursor
}

/**
 * Resolves a `$route` binding selector (`'id'`, `'query.tab'`, `'data'`, `'data.items'`,
 * `'pathname'`).
 */
export function readRouteField(state: IRouteState, key: string): unknown {
  if (key === 'pathname') return state.pathname
  if (key === 'data') return state.data
  if (key.startsWith('data.')) return readDotPath(state.data, key.slice(5))
  if (key === 'query') return state.query
  if (key.startsWith('query.')) return state.query[key.slice(6)]
  if (key === 'params') return state.params
  if (key.startsWith('params.')) return state.params[key.slice(7)]
  return state.params[key]
}

/** Converts a route guard result into an optional redirect target (`undefined` means allow). */
export function resolveGuardRedirect(result: IRouteGuardResult): string | undefined {
  if (result === true) return undefined
  if (typeof result === 'string' && result.trim().length > 0) return result.trim()
  return '/'
}

/** Reads a dot-separated field from any built-in or plugin store exposing `get()` or `getState()`. */
export function readStoreFieldValue(store: unknown, fieldPath: string): unknown {
  if (store === null || store === undefined || typeof store !== 'object') return undefined
  /** Store snapshot read via `get()` or `getState()`. */
  const holder = store as { readonly get?: () => unknown; readonly getState?: () => unknown }
  /** Current state object extracted from `store`. */
  const state =
    typeof holder.get === 'function'
      ? holder.get()
      : typeof holder.getState === 'function'
        ? holder.getState()
        : undefined
  return readDotPath(state, fieldPath)
}

/** Resolves the deepest matched leaf `IRouteRecord` for `pathname`, if any. */
export function resolveActiveRouteRecord(
  routes: readonly IRouteRecord[],
  pathname: string
): IRouteRecord | undefined {
  /** Matched ancestor chain from root layout to leaf route. */
  const matched = matchRouteChain(routes, pathname)
  if (matched === undefined || matched.chain.length === 0) return undefined
  return matched.chain[matched.chain.length - 1]
}

/** Resolves the effective scroll strategy (`'top' | 'preserve' | 'none'`) from leaf route outward. */
export function resolveActiveRouteScroll(
  routes: readonly IRouteRecord[],
  pathname: string
): IRouteScrollMode {
  /** Matched ancestor chain for `pathname`. */
  const matched = matchRouteChain(routes, pathname)
  if (matched === undefined) return 'top'
  for (let i = matched.chain.length - 1; i >= 0; i -= 1) {
    /** Explicit scroll policy declared on this matched route. */
    const mode = matched.chain[i].scroll
    if (mode !== undefined) return mode
  }
  return 'top'
}

/** Resolves the active leave-guard function declared on the deepest matched route, if any. */
export function resolveActiveLeaveGuard(
  routes: readonly IRouteRecord[],
  pathname: string
): ILeaveGuardFn | undefined {
  /** Matched ancestor chain for `pathname`. */
  const matched = matchRouteChain(routes, pathname)
  if (matched === undefined) return undefined
  for (let i = matched.chain.length - 1; i >= 0; i -= 1) {
    /** Leave guard attached to this matched route level. */
    const guard = matched.chain[i].leaveGuard
    if (guard !== undefined) return guard
  }
  return undefined
}

/** Normalizes a leave guard return value into a non-empty blocking reason, or `undefined` to allow. */
function normalizeLeaveReason(result: boolean | string | undefined): string | undefined {
  if (result === true) return DEFAULT_LEAVE_REASON
  if (typeof result === 'string' && result.length > 0) return result
  return undefined
}

/** Handles confirmation handler boolean settlement without nesting callbacks. */
function settleConfirmOutcome(event: IBlockedNavEvent, decision: boolean | void): void {
  if (decision === true) event.proceed()
  else if (decision === false) event.cancel()
}

/**
 * Manages per-pathname `window.scrollY` restoration and per-navigation scroll overrides (`'top'`,
 * `'preserve'`, `'none'`).
 */
export class ScrollManager {
  /** Saved vertical scroll offset per normalized pathname. */
  readonly #positions = new Map<string, number>()
  /** One-shot scroll override supplied by `navigate({ scroll })` or `<RouterLink scroll />`. */
  #pendingOverride: IRouteScrollMode | undefined

  /** Sets a one-shot scroll override consumed on the next route transition. */
  setNextScrollMode(mode: IRouteScrollMode | undefined): void {
    this.#pendingOverride = mode
  }

  /** Saves the current browser `window.scrollY` under `pathname`. */
  savePosition(pathname: string): void {
    if (typeof window === 'undefined') return
    this.#positions.set(normalizePathname(pathname), window.scrollY ?? 0)
  }

  /** Returns the last saved vertical scroll offset for `pathname`. */
  getSavedPosition(pathname: string): number {
    return this.#positions.get(normalizePathname(pathname)) ?? 0
  }

  /** Applies the resolved scroll mode (`override ?? routeScroll ?? 'top'`) on route entry. */
  applyScroll(pathname: string, routeScroll?: IRouteScrollMode): void {
    /** Effective scroll policy for this transition. */
    const mode: IRouteScrollMode = this.#pendingOverride ?? routeScroll ?? 'top'
    this.#pendingOverride = undefined
    if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return
    if (mode === 'none') return
    if (mode === 'preserve') {
      window.scrollTo(0, this.getSavedPosition(pathname))
      return
    }
    window.scrollTo(0, 0)
  }

  /** Clears all saved scroll positions and pending overrides. */
  reset(): void {
    this.#positions.clear()
    this.#pendingOverride = undefined
  }
}

/** Singleton scroll manager shared by all router adapters and links. */
export const scrollManager = new ScrollManager()

/**
 * Manages imperative and route-level leave guards with a headless-safe confirmation channel
 * (`window.__partomLastBlockedNav` and optional `ILeaveConfirmHandler`).
 */
export class LeaveGuardRegistry {
  /** Imperatively registered leave-guard callbacks. */
  readonly #guards = new Set<ILeaveGuardFn>()
  /** Explicit runtime block reason set via `setLeaveGuardBlocked`. */
  #blockedReason: string | undefined
  /** Optional confirmation handler controlling blocked navigation settlement. */
  #confirmHandler: ILeaveConfirmHandler | undefined
  /** Most recent blocked navigation event exposed for inspection and testing. */
  #lastBlocked: IBlockedNavEvent | undefined

  /** Registers a leave guard callback and returns a disposer removing it. */
  register(fn: ILeaveGuardFn): () => void {
    this.#guards.add(fn)
    return () => {
      this.#guards.delete(fn)
    }
  }

  /** Enables or clears an explicit runtime leave-guard block reason. */
  setBlocked(reason: string | boolean | null | undefined): void {
    if (reason === false || reason === null || reason === undefined || reason === '') {
      this.#blockedReason = undefined
      return
    }
    this.#blockedReason = reason === true ? DEFAULT_LEAVE_REASON : reason
  }

  /** Installs or clears a custom confirmation handler for blocked navigations. */
  setConfirmHandler(handler: ILeaveConfirmHandler | undefined): void {
    this.#confirmHandler = handler
  }

  /** Evaluates active leave guards and returns a blocking reason string, or `undefined` to allow. */
  evaluate(from: string, to: string, routeLeaveGuard?: ILeaveGuardFn): string | undefined {
    if (this.#blockedReason !== undefined) return this.#blockedReason
    /** Evaluation context passed to route and registered leave guards. */
    const ctx = { from, to }
    if (routeLeaveGuard !== undefined) {
      /** Blocking reason returned by the route-level leave guard, if any. */
      const routeReason = normalizeLeaveReason(routeLeaveGuard(ctx))
      if (routeReason !== undefined) return routeReason
    }
    for (const guard of this.#guards) {
      /** Blocking reason returned by an imperative leave guard, if any. */
      const reason = normalizeLeaveReason(guard(ctx))
      if (reason !== undefined) return reason
    }
    return undefined
  }

  /** Publishes a blocked navigation event and invokes any configured confirmation handler. */
  handleBlocked(event: IBlockedNavEvent): void {
    this.#lastBlocked = event
    if (
      (import.meta as { readonly env?: { readonly DEV?: boolean } }).env?.DEV &&
      process.env.NODE_ENV !== 'production' &&
      typeof window !== 'undefined'
    ) {
      ;(window as unknown as IRouterWindowDebug).__partomLastBlockedNav = event
    }
    if (this.#confirmHandler === undefined) return
    /** Synchronous or async confirmation decision from the registered handler. */
    const decision = this.#confirmHandler(event)
    if (
      decision !== undefined &&
      typeof (decision as Promise<boolean | void>).then === 'function'
    ) {
      void (decision as Promise<boolean | void>).then((resolved) => {
        settleConfirmOutcome(event, resolved)
      })
      return
    }
    settleConfirmOutcome(event, decision as boolean | void)
  }

  /** Returns the most recent blocked navigation event, if any. */
  getLastBlocked(): IBlockedNavEvent | undefined {
    return this.#lastBlocked
  }

  /** Clears all registered guards, block flags, confirmation handler, and last blocked record. */
  clear(): void {
    this.#guards.clear()
    this.#blockedReason = undefined
    this.#confirmHandler = undefined
    this.#lastBlocked = undefined
    if (
      (import.meta as { readonly env?: { readonly DEV?: boolean } }).env?.DEV &&
      process.env.NODE_ENV !== 'production' &&
      typeof window !== 'undefined'
    ) {
      delete (window as unknown as IRouterWindowDebug).__partomLastBlockedNav
    }
  }
}

/** Singleton leave-guard registry shared across both router adapters. */
export const leaveGuardRegistry = new LeaveGuardRegistry()

/** Registers an imperative leave guard callback; returns an unsubscribe disposer. */
export function registerLeaveGuard(fn: ILeaveGuardFn): () => void {
  return leaveGuardRegistry.register(fn)
}

/** Sets or clears a runtime leave-guard block reason (`false`/`null`/`undefined` clears). */
export function setLeaveGuardBlocked(reason: string | boolean | null | undefined): void {
  leaveGuardRegistry.setBlocked(reason)
}

/** Sets or clears a confirmation handler invoked when navigation is blocked by a leave guard. */
export function setLeaveGuardConfirmHandler(handler: ILeaveConfirmHandler | undefined): void {
  leaveGuardRegistry.setConfirmHandler(handler)
}

/** Returns the most recently blocked navigation event, if any. */
export function getLastBlockedNav(): IBlockedNavEvent | undefined {
  return leaveGuardRegistry.getLastBlocked()
}

/** Resets all leave-guard state (useful between isolated test scenarios). */
export function clearLeaveGuards(): void {
  leaveGuardRegistry.clear()
}

/** Tracks route preloader thunks and prefetched normalized pathnames across both adapters. */
export class RoutePrefetchRegistry {
  /** Direct preloader thunks indexed by normalized route pattern. */
  readonly #preloaders = new Map<string, () => Promise<unknown>>()
  /** Active route records used to resolve dynamic `:param` paths during prefetching. */
  #routes: readonly IRouteRecord[] = []
  /** Normalized pathnames that have been prefetched. */
  readonly #prefetched = new Set<string>()
  /** Deduplicated in-flight prefetch promises keyed by normalized pathname. */
  readonly #inFlight = new Map<string, Promise<void>>()

  /** Indexes preload thunks declared on `routes`. */
  registerRoutes(routes: readonly IRouteRecord[]): void {
    this.#routes = routes
    for (const route of routes) {
      if (route.preload !== undefined) {
        this.#preloaders.set(normalizePathname(route.path), route.preload)
      }
    }
  }

  /** Returns the most recently registered route records table. */
  getRoutes(): readonly IRouteRecord[] {
    return this.#routes
  }

  /** Registers an explicit preloader thunk for a route path or pattern. */
  registerPreloader(path: string, loader: () => Promise<unknown>): void {
    this.#preloaders.set(normalizePathname(path), loader)
  }

  /** Resolves the preloader thunk for a normalized pathname via exact lookup or pattern match. */
  #findPreloader(pathname: string): (() => Promise<unknown>) | undefined {
    /** Exact normalized path lookup in O(1). */
    const direct = this.#preloaders.get(pathname)
    if (direct !== undefined) return direct
    if (this.#routes.length === 0) return undefined
    /** Matched route chain for dynamic `:param` patterns. */
    const matched = matchRouteChain(this.#routes, pathname)
    if (matched === undefined || matched.chain.length === 0) return undefined
    /** Leaf matched route record. */
    const leaf = matched.chain[matched.chain.length - 1]
    return leaf.preload ?? this.#preloaders.get(normalizePathname(leaf.path))
  }

  /**
   * Publishes the current prefetched pathname list onto `window.__partomPrefetchedRoutes` in dev
   * builds.
   */
  #syncWindowDebug(): void {
    if (
      (import.meta as { readonly env?: { readonly DEV?: boolean } }).env?.DEV &&
      process.env.NODE_ENV !== 'production' &&
      typeof window !== 'undefined'
    ) {
      ;(window as unknown as IRouterWindowDebug).__partomPrefetchedRoutes = [...this.#prefetched]
    }
  }

  /** Preloads the lazy chunk matching `to` (deduplicated) and records `pathname` as prefetched. */
  prefetch(to: string): Promise<void> {
    /** Normalized target pathname stripped of query/hash. */
    const pathname = normalizePathname(to)
    this.#prefetched.add(pathname)
    this.#syncWindowDebug()
    /** Existing in-flight preload promise for `pathname`, if any. */
    const active = this.#inFlight.get(pathname)
    if (active !== undefined) return active
    /** Matching lazy preloader thunk, if this route is code-split. */
    const loader = this.#findPreloader(pathname)
    if (loader === undefined) return Promise.resolve()
    /** Deduplicated preload execution reporting coded errors on failure. */
    const task = Promise.resolve()
      .then(() => loader())
      .then(
        () => undefined,
        (error: unknown) => {
          reportRouterError(
            RouterErrorCode.PREFETCH_FAILED,
            `route prefetch for "${pathname}" failed`,
            error
          )
        }
      )
      .finally(() => {
        this.#inFlight.delete(pathname)
      })
    this.#inFlight.set(pathname, task)
    return task
  }

  /** Returns the set of normalized route pathnames that have been prefetched. */
  getPrefetched(): ReadonlySet<string> {
    return this.#prefetched
  }

  /** Clears recorded prefetches and in-flight entries. */
  clear(): void {
    this.#prefetched.clear()
    this.#inFlight.clear()
    this.#syncWindowDebug()
  }
}

/**
 * Singleton route prefetch registry shared by both adapters, `router:link`, and generated
 * `app.tsx`.
 */
export const routePrefetchRegistry = new RoutePrefetchRegistry()

/** Returns the active route records table registered by generated `app.tsx` or router adapters. */
export function getRegisteredRoutes(): readonly IRouteRecord[] {
  return routePrefetchRegistry.getRoutes()
}

/** Preloads the lazy page chunk matching `path` and records it in `getPrefetchedRoutes()`. */
export function preloadRoute(path: string): Promise<void> {
  return routePrefetchRegistry.prefetch(path)
}

/** Returns the set of normalized route paths prefetched via `preloadRoute` or `router:link`. */
export function getPrefetchedRoutes(): ReadonlySet<string> {
  return routePrefetchRegistry.getPrefetched()
}

/** Clears recorded prefetched route paths. */
export function clearPrefetchedRoutes(): void {
  routePrefetchRegistry.clear()
}
