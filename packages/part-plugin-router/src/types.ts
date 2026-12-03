/**
 * Shared engine-agnostic router contracts (`plugins/router/types.ts`). Consumed identically by
 * `plugins/router`, `plugins/router-react-router`, and `plugins/router-tanstack`.
 */
import type { ComponentType, CSSProperties, ReactNode } from 'react'
import type { IRoutePrefetchMode, IRouteScrollMode } from '@migaia/part-host'

export type { IRoutePrefetchMode, IRouteScrollMode }

/** Supported router adapter engines selectable by codegen. */
export const RouterEngine = {
  'react-router': 'react-router',
  tanstack: 'tanstack'
} as const

/** Union of supported router adapter engine names. */
export type RouterEngine = keyof typeof RouterEngine

/** Supported router history backing modes across all adapters (`'browser'` default). */
export type IRouterMode = 'browser' | 'hash' | 'memory'

/** Extracted dynamic route parameter map (`:param` / `$param` segments). */
export type IRouteParams = Readonly<Record<string, string>>

/** Parsed URL query string parameters (`location.search` key-value map). */
export type IRouteQuery = Readonly<Record<string, string>>

/** Reactive route state snapshot exposed by `useRouteState()` and `{ $route: true }`. */
export type IRouteState = {
  /** Normalized current pathname (e.g. `'/orders/42'`). */
  readonly pathname: string
  /** Extracted dynamic route parameters (`:param` / `$param`). */
  readonly params: IRouteParams
  /** Parsed query string parameters from `location.search`. */
  readonly query: IRouteQuery
  /** Data returned by the active route's `loader`, if any. */
  readonly data: unknown
}

/** Options accepted by `navigateRoute` and `IRouteController.navigate`. */
export type INavigateOptions = {
  /** Replaces the current history entry instead of pushing a new entry. */
  readonly replace?: boolean
  /** Query parameters serialized onto the destination URL search string. */
  readonly query?: Readonly<Record<string, unknown>>
  /** Per-navigation scroll behavior override (`'top' | 'preserve' | 'none'`). */
  readonly scroll?: IRouteScrollMode
}

/** Execution context supplied to route `loader` and `action` handlers. */
export type IRouteLoaderContext = {
  /** Normalized destination pathname. */
  readonly pathname: string
  /** Dynamic route parameters extracted for this route. */
  readonly params: IRouteParams
  /** Parsed query parameters from the destination URL. */
  readonly query: IRouteQuery
  /** Optional abort signal cancelled when navigation is superseded. */
  readonly signal?: AbortSignal
}

/** Execution context supplied to route `guard` callbacks before activation. */
export type IRouteGuardContext = {
  /** Normalized target pathname being activated. */
  readonly pathname: string
  /** Dynamic route parameters matched for the target route. */
  readonly params: IRouteParams
  /** Parsed query parameters for the target URL. */
  readonly query: IRouteQuery
}

/**
 * Return value of a route guard (`true` allows, non-empty string redirects, `false` redirects
 * `'/'`).
 */
export type IRouteGuardResult = boolean | string

/** Context passed to leave guards when navigating away from an active route. */
export type ILeaveGuardContext = {
  /** Normalized current pathname being left. */
  readonly from: string
  /** Normalized destination pathname requested. */
  readonly to: string
}

/**
 * Leave guard callback returning `true` or a reason string to block leaving, or `false`/empty to
 * allow.
 */
export type ILeaveGuardFn = (ctx: ILeaveGuardContext) => boolean | string | undefined

/**
 * Controllable blocked-navigation descriptor published to listeners (and, in dev builds only,
 * `window.__partomLastBlockedNav`).
 */
export type IBlockedNavEvent = {
  /** Normalized pathname the user attempted to leave. */
  readonly from: string
  /** Normalized destination pathname that was blocked. */
  readonly to: string
  /** Human-readable reason reported by the blocking leave guard. */
  readonly reason: string
  /** Proceeds with the previously blocked navigation. */
  readonly proceed: () => void
  /** Cancels the blocked navigation and remains on the current route. */
  readonly cancel: () => void
}

/** Optional confirmation handler invoked when a leave guard blocks navigation. */
export type ILeaveConfirmHandler = (
  event: IBlockedNavEvent
) => boolean | void | Promise<boolean | void>

/** Full route controller returned by `useRoute()`. */
export type IRouteController = {
  /** Normalized current pathname. */
  readonly pathname: string
  /** Extracted dynamic route parameters. */
  readonly params: IRouteParams
  /** Parsed query string parameters. */
  readonly query: IRouteQuery
  /** Loaded data from the active route's `loader`. */
  readonly data: unknown
  /** Navigates programmatically with optional replace, query, and scroll controls. */
  readonly navigate: (to: string, options?: boolean | INavigateOptions) => void | Promise<void>
  /** Executes the active route's `action` effect with `payload`. */
  readonly submitAction: (payload?: unknown) => Promise<unknown>
  /** Preloads the lazy page chunk matching `to` and records it as prefetched. */
  readonly prefetch: (to: string) => Promise<void>
}

/** Declarative route record consumed identically by React Router and TanStack Router adapters. */
export type IRouteRecord = {
  /** Stable route identifier (e.g. page id). */
  readonly id: string
  /** Route pattern supporting static segments, `:param`, and `*` splat. */
  readonly path: string
  /** React component rendered when this route matches (optional for pure `redirect` routes). */
  readonly component?: ComponentType<any>
  /** Optional parent route id for nested layout/outlet trees. */
  readonly parent?: string
  /** Optional destination path to redirect to when this route matches. */
  readonly redirect?: string
  /** Optional document title (static string or localized thunk) applied while this route is active. */
  readonly title?: string | (() => string)
  /** True when `component` is lazy-loaded via `React.lazy` and requires a `Suspense` boundary. */
  readonly lazy?: boolean
  /** Optional route data loader wired to a resource read operation. */
  readonly loader?: (ctx: IRouteLoaderContext) => unknown | Promise<unknown>
  /** Optional route mutation action wired to an effect runner. */
  readonly action?: (payload: unknown, ctx: IRouteLoaderContext) => unknown | Promise<unknown>
  /** Optional pre-activation route guard (`true` allows, string redirects, `false` redirects `'/'`). */
  readonly guard?: (ctx: IRouteGuardContext) => IRouteGuardResult | Promise<IRouteGuardResult>
  /** Optional leave guard blocking in-app navigation when returning `true` or a reason string. */
  readonly leaveGuard?: ILeaveGuardFn
  /** Optional scroll behavior on entering this route (`'top'` default, `'preserve'`, or `'none'`). */
  readonly scroll?: IRouteScrollMode
  /** Optional default prefetch behavior declared on the page metadata. */
  readonly prefetch?: IRoutePrefetchMode
  /** Optional lazy chunk preloader thunk invoked by `preloadRoute` / `router.prefetch`. */
  readonly preload?: () => Promise<unknown>
}

/** Props accepted by `RouterLink` and every adapter's `IRouterBridge['Link']` component. */
export type IRouterLinkProps = {
  /** Destination route path. */
  readonly to: string
  /** Values for `:name` segments in `to` (e.g. `to: "/products/:id"` with `params` bound to a row). */
  readonly params?: Readonly<Record<string, unknown>>
  /** Link text rendered when no children are supplied. */
  readonly label?: string
  /** Replaces the current history entry instead of pushing a new entry. */
  readonly replace?: boolean
  /** Optional query parameters serialized onto the destination URL. */
  readonly query?: Readonly<Record<string, unknown>>
  /** Optional scroll behavior override for this navigation. */
  readonly scroll?: IRouteScrollMode
  /** Optional prefetch strategy (`'intent'`, `'render'`, or `'none'`). */
  readonly prefetch?: IRoutePrefetchMode
  /** Optional `data-testid` attribute for test targeting. */
  readonly testId?: string
  /** Optional CSS class name. */
  readonly className?: string
  /** Optional inline styles. */
  readonly style?: CSSProperties
  /** Optional `aria-*` / `data-*` root attributes forwarded by codegen. */
  readonly attrs?: Readonly<Record<string, unknown>>
  /** Optional child elements rendered inside the link. */
  readonly children?: ReactNode
  /** Optional callback invoked when the link is clicked. */
  readonly onPress?: () => void
  /** Optional pointer-enter callback forwarded for intent prefetching. */
  readonly onPointerEnter?: () => void
  /** Optional focus callback forwarded for keyboard intent prefetching. */
  readonly onFocus?: () => void
}

/** Props accepted by `RouterOutlet` and every adapter's `IRouterBridge['Outlet']` component. */
export type IRouterOutletProps = {
  /** Optional fallback children rendered outside an active nested route match. */
  readonly children?: ReactNode
}

/** Active adapter bridge published via `RouterBridgeProvider`. */
export type IRouterBridge = {
  /** Returns dynamic parameters extracted for the current active route. */
  readonly useParams: () => IRouteParams
  /** Returns the normalized current pathname (e.g. `'/orders/42'`). */
  readonly usePathname: () => string
  /** Returns parsed URL query parameters for the current location. */
  readonly useQuery: () => IRouteQuery
  /** Returns loader data for the deepest matched route, if any. */
  readonly useLoaderData: () => unknown
  /** Navigates programmatically to `to` with optional replace, query, and scroll options. */
  readonly navigate: (to: string, options?: boolean | INavigateOptions) => void | Promise<void>
  /** Executes the active route's declared `action` handler with `payload`. */
  readonly submitAction: (payload?: unknown) => Promise<unknown>
  /** Preloads the lazy module chunk matching `to` and records it in the prefetched set. */
  readonly prefetch: (to: string) => Promise<void>
  /** Adapter-backed Link component rendering native anchor navigation. */
  readonly Link: ComponentType<IRouterLinkProps>
  /** Adapter-backed Outlet component rendering matched child routes inside layouts. */
  readonly Outlet: ComponentType<IRouterOutletProps>
}

/** Props exposed identically by both `ReactRouterApp` and `TanstackRouterApp`. */
export type IRouterAppProps = {
  /** Declarative route definitions rendered by the adapter. */
  readonly routes: readonly IRouteRecord[]
  /** Optional fallback component rendered when no route matches. */
  readonly notFound?: ComponentType<{ readonly pathname: string }>
  /** History backing mode (`'browser'` default in browser, `'memory'` for headless/tests/iframe). */
  readonly mode?: IRouterMode
  /** Optional base path prefix (for example `'/studio'` for the standalone studio SPA). */
  readonly basepath?: string
  /** Optional initial path (used in `'memory'` mode). */
  readonly initialPath?: string
  /**
   * When false, disables the root shell's automatic `document.title` writes (for example when page
   * document effects or a route-title sync controller already own `<title>`). Defaults to `true`.
   */
  readonly manageTitle?: boolean
}

/** Structured match result returned by `resolveRouteMatch`. */
export type IMatchedRouteInfo = {
  /** Deepest matched leaf route record, or `undefined` when unmatched. */
  readonly route: IRouteRecord | undefined
  /** Matched ancestor chain from root layout to leaf route (empty when unmatched). */
  readonly chain: readonly IRouteRecord[]
  /** Decoded dynamic route parameters (`:param` / `$param`). */
  readonly params: IRouteParams
  /** Normalized pathname that was evaluated. */
  readonly pathname: string
  /** True when a concrete (non-wildcard) route matched `pathname`. */
  readonly matched: boolean
  /** True when no route matched or only a wildcard/not-found fallback route matched. */
  readonly isNotFound: boolean
}

/** Options controlling `resolveRouteDocumentTitle`. */
export type IRouteDocumentTitleOptions = {
  /** Optional brand suffix appended when `titleTemplate` is not provided. */
  readonly brand?: string
  /** Optional `%s` title template overriding `brand`. */
  readonly titleTemplate?: string
  /** Separator placed between resolved subject and `brand` (defaults to `' · '`). */
  readonly separator?: string
  /** Fallback subject used when `match.isNotFound` or `options.isNotFound` is true. */
  readonly notFoundTitle?: string
  /** Explicit not-found override (for example when an entity route rendered a 404 view). */
  readonly isNotFound?: boolean
  /** Optional dynamic subject resolver overriding or supplementing route metadata titles. */
  readonly resolveSubject?: (match: IMatchedRouteInfo) => string | undefined
}

/** Structured route tree indexed in O(n) for adapter route construction. */
export type IRouteHierarchy = {
  /** Route lookup map keyed by `route.id`. */
  readonly byId: ReadonlyMap<string, IRouteRecord>
  /** Top-level routes (no parent or unknown parent). */
  readonly roots: readonly IRouteRecord[]
  /** Ordered direct child routes keyed by parent route id. */
  readonly childrenByParent: ReadonlyMap<string, readonly IRouteRecord[]>
}

/** Result of matching one route pattern against a pathname. */
export type IRouteMatchResult = {
  /** True when the pathname matches the route pattern. */
  readonly matched: boolean
  /** Decoded parameter values keyed by parameter name. */
  readonly params: IRouteParams
  /** Normalized pathname that was matched. */
  readonly pathname: string
}

/** Optional router metadata fields that may appear on a scanned page JSON object. */
export type IPageRouteMeta = {
  /** Declarative route pattern (e.g. `'/'`, `'/orders/:id'`, `'/legacy'`). */
  readonly route?: string
  /** Optional parent page id for nested layout rendering through `router:outlet`. */
  readonly parent?: string
  /** Optional redirect destination path. */
  readonly redirect?: string
  /** Optional document title (literal or i18n `$t` ref) applied while this page is active. */
  readonly title?:
    | string
    | { readonly $t: string; readonly args?: Readonly<Record<string, unknown>> }
  /** Explicit lazy-loading override (`true` forces `React.lazy`, `false` forces eager import). */
  readonly lazy?: boolean
  /** Optional route data loader in `<resourceId>.<op>` format. */
  readonly loader?: string
  /** Optional route action effect id. */
  readonly action?: string
  /** Optional route pre-activation guard effect id. */
  readonly guard?: string
  /** Optional route leave guard (`<store>.<field>` or effect id). */
  readonly leaveGuard?: string
  /** Optional route scroll strategy (`'top' | 'preserve' | 'none'`). */
  readonly scroll?: IRouteScrollMode
  /** Optional route prefetch hint (`'intent' | 'render' | 'none'`). */
  readonly prefetch?: IRoutePrefetchMode
}
