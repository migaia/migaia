/**
 * Engine-agnostic route pattern matching, path syntax conversion, hierarchy building, and route
 * guard evaluation for `@migaia/part-plugin-router` and its adapters (`tanstack`, `react-router`).
 */
import type { ComponentType } from 'react'

/** Snapshot of the current location exposed identically by every router engine. */
export type IRouterLocation = {
  /** Normalized pathname (e.g. `'/t/acme/w/core/p/alpha'`). */
  readonly pathname: string
  /** Query string including leading `?` when non-empty. */
  readonly search: string
  /** Hash fragment including leading `#` when non-empty. */
  readonly hash: string
}

/** Extracted dynamic route parameter map (`:param` / `$param` segments). */
export type IRouteParams = Readonly<Record<string, string>>

/** Propagated route context map shared across React Context and TanStack `routeContext`. */
export type IRouteContextValue = Readonly<Record<string, unknown>>

/** Result of matching one route pattern against a pathname. */
export type IRouteMatchResult = {
  /** True when the pathname matches the pattern. */
  readonly matched: boolean
  /** Decoded parameter values keyed by parameter name. */
  readonly params: IRouteParams
  /** Normalized pathname that was matched. */
  readonly pathname: string
}

/** Context object passed into route navigation guards. */
export type IRouteGuardContext = {
  /** Destination pathname. */
  readonly to: string
  /** Origin pathname before navigation. */
  readonly from: string
  /** Extracted dynamic route params for the destination route. */
  readonly params: IRouteParams
  /** Active propagated route context. */
  readonly context: IRouteContextValue
}

/**
 * Route navigation guard.
 *
 * - Return `true` or `undefined` to allow navigation.
 * - Return `false` to cancel navigation.
 * - Return a path string (e.g. `'/login'`) to redirect.
 */
export type IRouteGuard = (
  ctx: IRouteGuardContext
) => boolean | string | void | Promise<boolean | string | void>

/** Declarative route record consumed identically by Builtin, TanStack, and React Router adapters. */
export type IRouteRecord = {
  /** Stable route identifier (e.g. page id). */
  readonly id: string
  /** Route pattern supporting static segments, `:param`, `$param`, and `*` splat. */
  readonly path: string
  /** React component rendered when this route matches. */
  readonly component: ComponentType<Record<string, never>>
  /** Optional parent route id for nested layout/outlet trees. */
  readonly parent?: string
  /** Optional navigation guard executed before activating this route. */
  readonly guard?: IRouteGuard
  /** Marks routes registered dynamically at runtime. */
  readonly dynamic?: boolean
}

/** Navigation options accepted by `navigate(to, options)`. */
export type INavigateOptions = {
  /** Replaces the current history entry instead of pushing a new one. */
  readonly replace?: boolean
}

/** Props accepted identically by every router engine's `AppRouter` component. */
export type IAppRouterProps = {
  /** Initial route table. */
  readonly routes: readonly IRouteRecord[]
  /** Initial path (used by memory mode or SSR). */
  readonly initialPath?: string
  /** History backing mode (`'browser'`, `'hash'`, or `'memory'`). */
  readonly mode?: 'browser' | 'hash' | 'memory'
  /** Optional URL basepath prefix. */
  readonly basepath?: string
  /** Propagated context object exposed through `useRouteContext()`. */
  readonly context?: IRouteContextValue
  /** Context propagation strategy (`'react'` or `'tanstack'`). */
  readonly contextEngine?: 'react' | 'tanstack'
  /** Optional fallback component rendered when no route matches. */
  readonly notFound?: ComponentType<{ readonly pathname: string }>
}

/** Structured route tree indexed in O(n) for adapter route construction. */
export type IRouteHierarchy = {
  /** Route lookup by id. */
  readonly byId: ReadonlyMap<string, IRouteRecord>
  /** Top-level routes (no parent or unknown parent). */
  readonly roots: readonly IRouteRecord[]
  /** Ordered child routes keyed by parent id. */
  readonly childrenByParent: ReadonlyMap<string, readonly IRouteRecord[]>
}

/** Outcome returned by `evaluateRouteGuard`. */
export type IGuardOutcome = {
  /** True when navigation may proceed (possibly redirected). */
  readonly allowed: boolean
  /** Final resolved target path (equals original `to` or the guard redirect path). */
  readonly target: string
}

/** Maximum redirect hops allowed during guard evaluation to prevent infinite loops. */
const MAX_GUARD_REDIRECTS = 8

/** Splits a URL string into `{ pathname, search, hash }` in one pass. */
export function parseLocationString(input: string): IRouterLocation {
  /** Index of `#` hash delimiter. */
  const hashIdx = input.indexOf('#')
  /** Fragment string including `#`. */
  const hash = hashIdx >= 0 ? input.slice(hashIdx) : ''
  /** Portion before `#`. */
  const beforeHash = hashIdx >= 0 ? input.slice(0, hashIdx) : input
  /** Index of `?` query delimiter. */
  const searchIdx = beforeHash.indexOf('?')
  /** Query string including `?`. */
  const search = searchIdx >= 0 ? beforeHash.slice(searchIdx) : ''
  /** Raw pathname portion. */
  const rawPath = searchIdx >= 0 ? beforeHash.slice(0, searchIdx) : beforeHash
  return { pathname: normalizePathname(rawPath), search, hash }
}

/** Normalizes a pathname by collapsing slashes and trimming trailing slashes (keeping `'/'`). */
export function normalizePathname(input: string): string {
  /** Trimmed path portion before any query or hash. */
  let path = input.trim()
  /** Query delimiter index. */
  const qIdx = path.indexOf('?')
  if (qIdx >= 0) path = path.slice(0, qIdx)
  /** Hash delimiter index. */
  const hIdx = path.indexOf('#')
  if (hIdx >= 0) path = path.slice(0, hIdx)
  if (path === '' || path === '/') return '/'
  if (!path.startsWith('/')) path = `/${path}`
  /** Collapsed segments without empty entries. */
  const parts: string[] = []
  for (const seg of path.split('/')) {
    if (seg.length > 0) parts.push(seg)
  }
  return parts.length === 0 ? '/' : `/${parts.join('/')}`
}

/** Splits a normalized pathname or pattern into non-empty path segments. */
function splitSegments(path: string): readonly string[] {
  /** Normalized pathname. */
  const norm = normalizePathname(path)
  if (norm === '/') return []
  return norm.slice(1).split('/')
}

/** Safely decodes a URI path segment, returning the raw segment on malformed escape sequences. */
function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** Matches a route pattern (`:param`, `$param`, or `*`/`$` splat) against a pathname in O(n). */
export function matchRoutePattern(pattern: string, pathname: string): IRouteMatchResult {
  /** Normalized candidate pathname. */
  const normPath = normalizePathname(pathname)
  /** Pattern segments. */
  const patSegs = splitSegments(pattern)
  /** Candidate pathname segments. */
  const pathSegs = splitSegments(normPath)
  /** Extracted parameters map. */
  const params: Record<string, string> = {}

  for (let i = 0; i < patSegs.length; i += 1) {
    /** Current pattern segment. */
    const pSeg = patSegs[i]
    if (pSeg === '*' || pSeg === '$') {
      params['*'] = pathSegs.slice(i).map(safeDecodeSegment).join('/')
      return { matched: true, params, pathname: normPath }
    }
    if (i >= pathSegs.length) {
      return { matched: false, params: {}, pathname: normPath }
    }
    /** Current pathname segment. */
    const vSeg = pathSegs[i]
    if ((pSeg.startsWith(':') || pSeg.startsWith('$')) && pSeg.length > 1) {
      params[pSeg.slice(1)] = safeDecodeSegment(vSeg)
    } else if (pSeg !== vSeg) {
      return { matched: false, params: {}, pathname: normPath }
    }
  }

  if (patSegs.length !== pathSegs.length) {
    return { matched: false, params: {}, pathname: normPath }
  }
  return { matched: true, params, pathname: normPath }
}

/** Converts a route pattern (`:param`, `*`) to TanStack Router syntax (`$param`, `$`). */
export function toTanstackPath(pattern: string): string {
  /** Normalized path pattern. */
  const norm = normalizePathname(pattern)
  if (norm === '/') return '/'
  /** Converted segments. */
  const out: string[] = []
  for (const seg of norm.slice(1).split('/')) {
    if (seg === '*') out.push('$')
    else if (seg.startsWith(':') && seg.length > 1) out.push(`$${seg.slice(1)}`)
    else out.push(seg)
  }
  return `/${out.join('/')}`
}

/** Converts a route pattern (`$param`, `$`) to React Router syntax (`:param`, `*`). */
export function toReactRouterPath(pattern: string): string {
  /** Normalized path pattern. */
  const norm = normalizePathname(pattern)
  if (norm === '/') return '/'
  /** Converted segments. */
  const out: string[] = []
  for (const seg of norm.slice(1).split('/')) {
    if (seg === '$') out.push('*')
    else if (seg.startsWith('$') && seg.length > 1) out.push(`:${seg.slice(1)}`)
    else out.push(seg)
  }
  return `/${out.join('/')}`
}

/** Resolves the route pattern for a scanned metadata page. */
export function resolvePageRoutePath(
  page: { readonly id: string; readonly route?: string },
  index: number
): string {
  if (typeof page.route === 'string' && page.route.trim().length > 0) {
    return normalizePathname(page.route)
  }
  if (page.id === 'index' || page.id === 'home' || index === 0) return '/'
  return `/${page.id}`
}

/** Computes a child route's relative suffix beneath its parent route path in O(n). */
/**
 * Checks whether `childSegs` already starts with `parentSegs` (treating `:param` and `$param` as
 * equal).
 */
function hasSegmentPrefix(parentSegs: readonly string[], childSegs: readonly string[]): boolean {
  if (parentSegs.length === 0) return true
  if (childSegs.length < parentSegs.length) return false
  for (let i = 0; i < parentSegs.length; i += 1) {
    /** Normalized parent segment. */
    const pNorm =
      parentSegs[i].startsWith(':') || parentSegs[i].startsWith('$')
        ? `:${parentSegs[i].slice(1)}`
        : parentSegs[i]
    /** Normalized child segment. */
    const cNorm =
      childSegs[i].startsWith(':') || childSegs[i].startsWith('$')
        ? `:${childSegs[i].slice(1)}`
        : childSegs[i]
    if (pNorm !== cNorm) return false
  }
  return true
}

/** Composes a child route path beneath its resolved parent full path. */
function composeChildFullPath(parentFullPath: string, childPath: string): string {
  /** Normalized child path. */
  const normChild = normalizePathname(childPath)
  /** Normalized parent path. */
  const normParent = normalizePathname(parentFullPath)
  if (normParent === '/') return normChild
  if (normChild === '/') return normParent
  /** Parent segments for prefix check. */
  const pSegs = splitSegments(normParent)
  /** Child segments for prefix check. */
  const cSegs = splitSegments(normChild)
  if (hasSegmentPrefix(pSegs, cSegs)) return normChild
  return `${normParent}${normChild}`
}

/** Resolves one route's effective full path with O(n) memoization and cycle protection. */
function resolveSingleFullPath(
  route: IRouteRecord,
  byId: ReadonlyMap<string, IRouteRecord>,
  cache: Map<string, string>,
  visiting: Set<string>
): string {
  /** Cached resolved path if already computed. */
  const cached = cache.get(route.id)
  if (cached !== undefined) return cached
  if (
    route.parent === undefined ||
    route.parent === route.id ||
    !byId.has(route.parent) ||
    visiting.has(route.id)
  ) {
    /** Standalone root path. */
    const rootPath = normalizePathname(route.path)
    cache.set(route.id, rootPath)
    return rootPath
  }
  visiting.add(route.id)
  /** Resolved full path of the parent route. */
  const parentFull = resolveSingleFullPath(byId.get(route.parent)!, byId, cache, visiting)
  visiting.delete(route.id)
  /** Composed full path combining parent prefix and child path. */
  const full = composeChildFullPath(parentFull, route.path)
  cache.set(route.id, full)
  return full
}

/** Resolves every route's effective full path along its parent chain in O(n) with memoization. */
export function resolveAllFullRoutePaths(
  routes: readonly IRouteRecord[],
  byId?: ReadonlyMap<string, IRouteRecord>
): ReadonlyMap<string, string> {
  /** Lookup map keyed by route id. */
  let lookup = byId
  if (!lookup) {
    /** Locally built id lookup map. */
    const map = new Map<string, IRouteRecord>()
    for (const r of routes) map.set(r.id, r)
    lookup = map
  }
  /** Memoized full path map keyed by route id. */
  const cache = new Map<string, string>()
  /** Active recursion stack guarding against parent cycles. */
  const visiting = new Set<string>()
  for (const route of routes) {
    resolveSingleFullPath(route, lookup, cache, visiting)
  }
  return cache
}

/** Computes a child route's relative suffix beneath its parent route path in O(n). */
export function computeRelativeChildPath(parentPath: string, childPath: string): string {
  /** Parent segments. */
  const pSegs = splitSegments(parentPath)
  /** Child segments. */
  const cSegs = splitSegments(childPath)
  if (pSegs.length === 0) return normalizePathname(childPath)
  if (!hasSegmentPrefix(pSegs, cSegs)) return normalizePathname(childPath)
  /** Trailing child segments relative to parent. */
  const suffix = cSegs.slice(pSegs.length)
  return suffix.length === 0 ? '/' : `/${suffix.join('/')}`
}

/** Indexes a flat route table into parent-child hierarchy maps in O(n). */
export function buildRouteHierarchy(routes: readonly IRouteRecord[]): IRouteHierarchy {
  /** Lookup map keyed by route id. */
  const byId = new Map<string, IRouteRecord>()
  for (const route of routes) {
    byId.set(route.id, route)
  }
  /** Top-level root routes. */
  const roots: IRouteRecord[] = []
  /** Child lists keyed by parent route id. */
  const childrenByParent = new Map<string, IRouteRecord[]>()
  for (const route of routes) {
    if (route.parent !== undefined && route.parent !== route.id && byId.has(route.parent)) {
      /** Existing sibling list for this parent. */
      const siblings = childrenByParent.get(route.parent)
      if (siblings) siblings.push(route)
      else childrenByParent.set(route.parent, [route])
    } else {
      roots.push(route)
    }
  }
  return { byId, roots, childrenByParent }
}

/** Resolves the ancestor chain (root -> leaf) matching `pathname` in O(n). */
export function matchRouteChain(
  routes: readonly IRouteRecord[],
  pathname: string
): { readonly chain: readonly IRouteRecord[]; readonly params: IRouteParams } | undefined {
  /** Normalized target pathname. */
  const normPath = normalizePathname(pathname)
  /** Route lookup map by id. */
  const byId = new Map<string, IRouteRecord>()
  for (const r of routes) byId.set(r.id, r)
  /** Memoized effective full paths for all routes including nested relative children. */
  const fullPaths = resolveAllFullRoutePaths(routes, byId)

  /** Best matched leaf route (prefers exact/non-wildcard matches, then longer composed patterns). */
  let matchedRoute: IRouteRecord | undefined
  /** Params from the matched leaf route. */
  let matchedParams: IRouteParams = {}
  /** Best specificity score. */
  let bestScore = -1

  for (const route of routes) {
    /** Composed full route path including parent prefixes. */
    const effectivePath = fullPaths.get(route.id) ?? normalizePathname(route.path)
    /** Match result for this route. */
    const res = matchRoutePattern(effectivePath, normPath)
    if (!res.matched) continue
    /**
     * Simple O(1) specificity score preferring concrete over wildcard segments and child over
     * parent.
     */
    const isSplat = effectivePath.includes('*') || effectivePath.endsWith('/$')
    const childBoost = route.parent !== undefined && byId.has(route.parent) ? 10 : 0
    const score = (isSplat ? 0 : 1000) + effectivePath.length + childBoost
    if (score > bestScore) {
      bestScore = score
      matchedRoute = route
      matchedParams = res.params
    }
  }

  if (!matchedRoute) return undefined

  /** Ancestor chain collected bottom-up with cycle protection. */
  const reversed: IRouteRecord[] = []
  /** Visited ids preventing parent cycles. */
  const seen = new Set<string>()
  let cursor: IRouteRecord | undefined = matchedRoute
  while (cursor !== undefined && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    reversed.push(cursor)
    cursor = cursor.parent !== undefined ? byId.get(cursor.parent) : undefined
  }
  reversed.reverse()
  return { chain: reversed, params: matchedParams }
}

/** Merges base routes and dynamically registered routes (later id wins) in O(n). */
export function mergeRouteRecords(
  base: readonly IRouteRecord[],
  dynamic: readonly IRouteRecord[]
): readonly IRouteRecord[] {
  if (dynamic.length === 0) return base
  /** Insertion-ordered deduplicated route map. */
  const merged = new Map<string, IRouteRecord>()
  for (const r of base) merged.set(r.id, r)
  for (const r of dynamic) merged.set(r.id, r)
  return [...merged.values()]
}

/**
 * Evaluates all guards along the matched route chain for `to`, resolving redirects up to a fixed
 * bound.
 */
export async function evaluateRouteGuard(
  routes: readonly IRouteRecord[],
  to: string,
  from: string,
  context: IRouteContextValue
): Promise<IGuardOutcome> {
  /** Current candidate target string (may include search/hash). */
  let currentTarget = to
  for (let hop = 0; hop < MAX_GUARD_REDIRECTS; hop += 1) {
    /** Parsed location of the candidate target. */
    const loc = parseLocationString(currentTarget)
    /** Matched route chain for this target. */
    const matched = matchRouteChain(routes, loc.pathname)
    if (!matched) return { allowed: true, target: currentTarget }

    /** Redirect path returned by any guard in the chain, if any. */
    let redirectedTo: string | undefined
    for (const route of matched.chain) {
      if (!route.guard) continue
      try {
        /** Guard return value. */
        const verdict = await route.guard({
          to: loc.pathname,
          from,
          params: matched.params,
          context
        })
        if (verdict === false) {
          return { allowed: false, target: from }
        }
        if (typeof verdict === 'string' && verdict.length > 0) {
          redirectedTo = verdict
          break
        }
      } catch {
        return { allowed: false, target: from }
      }
    }

    if (redirectedTo === undefined) {
      return { allowed: true, target: currentTarget }
    }
    if (normalizePathname(redirectedTo) === loc.pathname) {
      return { allowed: true, target: redirectedTo }
    }
    currentTarget = redirectedTo
  }
  return { allowed: false, target: from }
}
