/**
 * O(n) route path normalization, adapter syntax conversion, hierarchy indexing, route matching, and
 * active document title resolution shared by `plugins/router` and all router adapters.
 */
import { formatDocumentTitle } from '@migaia/part-plugin-dom'
import type {
  IMatchedRouteInfo,
  IRouteDocumentTitleOptions,
  IRouteHierarchy,
  IRouteMatchResult,
  IRouteParams,
  IRouteRecord
} from './types.ts'

/** Normalizes a pathname by collapsing slashes and trimming trailing slashes (keeping `'/'`). */
export function normalizePathname(input: string): string {
  /** Trimmed path stripped of any query string or hash fragment. */
  let path = input.trim()
  /** Query string delimiter offset. */
  const qIdx = path.indexOf('?')
  if (qIdx >= 0) path = path.slice(0, qIdx)
  /** Hash fragment delimiter offset. */
  const hIdx = path.indexOf('#')
  if (hIdx >= 0) path = path.slice(0, hIdx)
  if (path === '' || path === '/') return '/'
  if (!path.startsWith('/')) path = `/${path}`
  /** Non-empty normalized path segments. */
  const parts: string[] = []
  for (const seg of path.split('/')) {
    if (seg.length > 0) parts.push(seg)
  }
  return parts.length === 0 ? '/' : `/${parts.join('/')}`
}

/** Splits a normalized pathname or pattern into non-empty path segments. */
function splitSegments(path: string): readonly string[] {
  /** Normalized pathname string. */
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

/** True when `childSegs` starts with `parentSegs` (treating `:param` and `$param` identically). */
function hasSegmentPrefix(parentSegs: readonly string[], childSegs: readonly string[]): boolean {
  if (parentSegs.length === 0) return true
  if (childSegs.length < parentSegs.length) return false
  for (let i = 0; i < parentSegs.length; i += 1) {
    /** Canonical parent segment representation. */
    const pNorm =
      parentSegs[i].startsWith(':') || parentSegs[i].startsWith('$')
        ? `:${parentSegs[i].slice(1)}`
        : parentSegs[i]
    /** Canonical child segment representation. */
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
  /** Normalized child pattern. */
  const normChild = normalizePathname(childPath)
  /** Normalized parent pattern. */
  const normParent = normalizePathname(parentFullPath)
  if (normParent === '/') return normChild
  if (normChild === '/') return normParent
  /** Parent segments for duplicate-prefix detection. */
  const pSegs = splitSegments(normParent)
  /** Child segments for duplicate-prefix detection. */
  const cSegs = splitSegments(normChild)
  if (hasSegmentPrefix(pSegs, cSegs)) return normChild
  return `${normParent}${normChild}`
}

/** Resolves one route's effective full path with O(n) memoization and parent-cycle protection. */
function resolveSingleFullPath(
  route: IRouteRecord,
  byId: ReadonlyMap<string, IRouteRecord>,
  cache: Map<string, string>,
  visiting: Set<string>
): string {
  /** Memoized full path if already computed. */
  const cached = cache.get(route.id)
  if (cached !== undefined) return cached
  if (
    route.parent === undefined ||
    route.parent === route.id ||
    !byId.has(route.parent) ||
    visiting.has(route.id)
  ) {
    /** Standalone root route path. */
    const rootPath = normalizePathname(route.path)
    cache.set(route.id, rootPath)
    return rootPath
  }
  visiting.add(route.id)
  /** Parent route's resolved full path. */
  const parentFull = resolveSingleFullPath(byId.get(route.parent)!, byId, cache, visiting)
  visiting.delete(route.id)
  /** Effective full path composed beneath parent. */
  const full = composeChildFullPath(parentFull, route.path)
  cache.set(route.id, full)
  return full
}

/** Converts a route pattern (`:param`, `*`) to TanStack Router syntax (`$param`, `$`). */
export function toTanstackPath(pattern: string): string {
  /** Normalized route pattern. */
  const norm = normalizePathname(pattern)
  if (norm === '/') return '/'
  /** Converted TanStack Router path segments. */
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
  /** Normalized route pattern. */
  const norm = normalizePathname(pattern)
  if (norm === '/') return '/'
  /** Converted React Router path segments. */
  const out: string[] = []
  for (const seg of norm.slice(1).split('/')) {
    if (seg === '$') out.push('*')
    else if (seg.startsWith('$') && seg.length > 1) out.push(`:${seg.slice(1)}`)
    else out.push(seg)
  }
  return `/${out.join('/')}`
}

/** Computes a child route's relative suffix beneath its parent route path in O(n). */
export function computeRelativeChildPath(parentPath: string, childPath: string): string {
  /** Parent route segments. */
  const pSegs = splitSegments(parentPath)
  /** Child route segments. */
  const cSegs = splitSegments(childPath)
  if (pSegs.length === 0) return normalizePathname(childPath)
  if (!hasSegmentPrefix(pSegs, cSegs)) return normalizePathname(childPath)
  /** Child segments remaining after stripping the parent prefix. */
  const suffix = cSegs.slice(pSegs.length)
  return suffix.length === 0 ? '/' : `/${suffix.join('/')}`
}

/** Indexes a flat route table into parent-child hierarchy maps in O(n). */
export function buildRouteHierarchy(routes: readonly IRouteRecord[]): IRouteHierarchy {
  /** Route lookup map keyed by id. */
  const byId = new Map<string, IRouteRecord>()
  for (const route of routes) byId.set(route.id, route)
  /** Top-level root routes without a valid parent. */
  const roots: IRouteRecord[] = []
  /** Ordered child lists keyed by parent route id. */
  const childrenByParent = new Map<string, IRouteRecord[]>()
  for (const route of routes) {
    if (route.parent !== undefined && route.parent !== route.id && byId.has(route.parent)) {
      /** Existing sibling list for this parent id. */
      const siblings = childrenByParent.get(route.parent)
      if (siblings) siblings.push(route)
      else childrenByParent.set(route.parent, [route])
    } else {
      roots.push(route)
    }
  }
  return { byId, roots, childrenByParent }
}

/** Resolves every route's effective full path along its parent chain in O(n). */
export function resolveAllFullRoutePaths(
  routes: readonly IRouteRecord[],
  byId?: ReadonlyMap<string, IRouteRecord>
): ReadonlyMap<string, string> {
  /** Route id lookup map. */
  let lookup = byId
  if (!lookup) {
    /** Locally indexed id map. */
    const map = new Map<string, IRouteRecord>()
    for (const r of routes) map.set(r.id, r)
    lookup = map
  }
  /** Memoized full path table keyed by route id. */
  const cache = new Map<string, string>()
  /** Active recursion guard preventing cycles. */
  const visiting = new Set<string>()
  for (const route of routes) resolveSingleFullPath(route, lookup, cache, visiting)
  return cache
}

/** Matches a route pattern (`:param`, `$param`, or `*`/`$` splat) against a pathname in O(n). */
export function matchRoutePattern(pattern: string, pathname: string): IRouteMatchResult {
  /** Normalized candidate pathname. */
  const normPath = normalizePathname(pathname)
  /** Pattern segments. */
  const patSegs = splitSegments(pattern)
  /** Candidate pathname segments. */
  const pathSegs = splitSegments(normPath)
  /** Extracted dynamic parameters. */
  const params: Record<string, string> = {}

  for (let i = 0; i < patSegs.length; i += 1) {
    /** Pattern segment at index `i`. */
    const pSeg = patSegs[i]
    if (pSeg === '*' || pSeg === '$') {
      params['*'] = pathSegs.slice(i).map(safeDecodeSegment).join('/')
      return { matched: true, params, pathname: normPath }
    }
    if (i >= pathSegs.length) return { matched: false, params: {}, pathname: normPath }
    /** Candidate segment at index `i`. */
    const vSeg = pathSegs[i]
    if ((pSeg.startsWith(':') || pSeg.startsWith('$')) && pSeg.length > 1) {
      params[pSeg.slice(1)] = safeDecodeSegment(vSeg)
    } else if (pSeg !== vSeg) {
      return { matched: false, params: {}, pathname: normPath }
    }
  }

  if (patSegs.length !== pathSegs.length) return { matched: false, params: {}, pathname: normPath }
  return { matched: true, params, pathname: normPath }
}

/** Resolves the matched ancestor chain (root -> leaf) for `pathname` in O(n). */
export function matchRouteChain(
  routes: readonly IRouteRecord[],
  pathname: string
): { readonly chain: readonly IRouteRecord[]; readonly params: IRouteParams } | undefined {
  /** Normalized target pathname. */
  const normPath = normalizePathname(pathname)
  /** Indexed hierarchy for O(1) parent lookup and child detection. */
  const hierarchy = buildRouteHierarchy(routes)
  /** Memoized composed full paths for every route. */
  const fullPaths = resolveAllFullRoutePaths(routes, hierarchy.byId)

  /** Highest-specificity matching leaf route. */
  let matchedRoute: IRouteRecord | undefined
  /** Params extracted by `matchedRoute`. */
  let matchedParams: IRouteParams = {}
  /** Highest specificity score encountered so far. */
  let bestScore = -1

  for (const route of routes) {
    /** Effective full path for this route. */
    const effectivePath = fullPaths.get(route.id) ?? normalizePathname(route.path)
    /** Pattern match outcome against `normPath`. */
    const res = matchRoutePattern(effectivePath, normPath)
    if (!res.matched) continue
    /** True when this route is a splat/wildcard match. */
    const isSplat = effectivePath.includes('*') || effectivePath.endsWith('/$')
    /** True when this route has child routes (layout parent). */
    const hasChildren = (hierarchy.childrenByParent.get(route.id)?.length ?? 0) > 0
    /** Leaf routes outrank layout parents; concrete routes outrank wildcards. */
    const score = (isSplat ? 0 : 1000) + (hasChildren ? 0 : 100) + effectivePath.length
    if (score > bestScore) {
      bestScore = score
      matchedRoute = route
      matchedParams = res.params
    }
  }

  if (matchedRoute === undefined) return undefined

  /** Ancestor chain collected from leaf up to root with cycle guard. */
  const reversed: IRouteRecord[] = []
  /** Visited route ids preventing parent cycles. */
  const seen = new Set<string>()
  let cursor: IRouteRecord | undefined = matchedRoute
  while (cursor !== undefined && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    reversed.push(cursor)
    cursor = cursor.parent !== undefined ? hierarchy.byId.get(cursor.parent) : undefined
  }
  reversed.reverse()
  return { chain: reversed, params: matchedParams }
}

/** Evaluates a route record's static or thunk `title` into a non-empty string, if present. */
export function resolveRouteTitleValue(title: IRouteRecord['title']): string | undefined {
  if (typeof title === 'function') {
    /** Evaluated thunk return value. */
    const resolved = title()
    return typeof resolved === 'string' && resolved.trim().length > 0 ? resolved.trim() : undefined
  }
  return typeof title === 'string' && title.trim().length > 0 ? title.trim() : undefined
}

/** Returns true when `route` is a wildcard catch-all or explicit 404 route record. */
function isWildcardOrNotFoundRoute(route: IRouteRecord): boolean {
  /** Trimmed route path pattern checked for wildcard suffixes. */
  const path = route.path.trim()
  return (
    route.id === 'not-found' ||
    route.id === '404' ||
    path === '*' ||
    path === '/*' ||
    path.endsWith('/*') ||
    path === '/$' ||
    path.endsWith('/$')
  )
}

/**
 * Matches `pathname` against `routes` in O(n) and returns structured route metadata, params, and
 * `isNotFound` status so apps never duplicate route regex tables.
 */
export function resolveRouteMatch(
  routes: readonly IRouteRecord[],
  pathname: string
): IMatchedRouteInfo {
  /** Normalized pathname without query string or hash. */
  const normPath = normalizePathname(pathname)
  /** Active matched ancestor chain for `normPath`, if any. */
  const matched = matchRouteChain(routes, normPath)
  if (matched === undefined || matched.chain.length === 0) {
    return {
      route: undefined,
      chain: [],
      params: {},
      pathname: normPath,
      matched: false,
      isNotFound: true
    }
  }
  /** Deepest matched leaf route record. */
  const leaf = matched.chain[matched.chain.length - 1]
  /** True when the matched leaf is only a catch-all/not-found fallback route. */
  const isNotFound = isWildcardOrNotFoundRoute(leaf)
  return {
    route: leaf,
    chain: matched.chain,
    params: matched.params,
    pathname: normPath,
    matched: !isNotFound,
    isNotFound
  }
}

/**
 * Resolves the active document title for `pathname` by searching the matched route chain from
 * innermost leaf route outward to its ancestor layouts.
 */
export function resolveActiveRouteTitle(
  routes: readonly IRouteRecord[],
  pathname: string
): string | undefined {
  /** Active matched ancestor chain for `pathname`. */
  const matched = matchRouteChain(routes, pathname)
  if (matched === undefined) return undefined
  for (let i = matched.chain.length - 1; i >= 0; i -= 1) {
    /** Candidate title declared on this route level. */
    const title = resolveRouteTitleValue(matched.chain[i].title)
    if (title !== undefined) return title
  }
  return undefined
}

/**
 * Resolves a formatted `document.title` from `routes` metadata, optional dynamic subject resolver,
 * not-found fallback, and brand/template formatting.
 */
export function resolveRouteDocumentTitle(
  routes: readonly IRouteRecord[],
  pathname: string,
  options: IRouteDocumentTitleOptions = {}
): string {
  /** Structured route match and params for `pathname`. */
  const match = resolveRouteMatch(routes, pathname)
  /** Template or brand suffix forwarded to `formatDocumentTitle`. */
  const templateOrBrand = options.titleTemplate ?? options.brand
  if (options.isNotFound === true || match.isNotFound) {
    /** Subject used for unmatched or explicitly not-found views. */
    const notFoundSubject =
      options.notFoundTitle?.trim() || resolveRouteTitleValue(match.route?.title) || ''
    return formatDocumentTitle(notFoundSubject, templateOrBrand, options.separator)
  }
  /** Optional dynamic subject computed by the caller (for example from entity state). */
  const customSubject = options.resolveSubject?.(match)?.trim()
  /** Effective subject falling back from dynamic override to route metadata `title`. */
  const subject =
    customSubject !== undefined && customSubject.length > 0
      ? customSubject
      : (resolveActiveRouteTitle(routes, match.pathname) ?? '')
  return formatDocumentTitle(subject, templateOrBrand, options.separator)
}
