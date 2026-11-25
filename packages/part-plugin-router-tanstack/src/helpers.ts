/**
 * Pure TanStack Router v1 route-tree builder, `beforeLoad`/guard, `loader`, and history factory
 * helpers (`plugins/router-tanstack/helpers.ts`).
 */
import { createElement } from 'react'
import {
  createBrowserHistory,
  createHashHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  redirect,
  type AnyRoute,
  type RouteComponent,
  type RouterHistory
} from '@tanstack/react-router'
import { reportRouterError, RouterErrorCode } from '@migaia/part-plugin-router/runtime'
import {
  EMPTY_QUERY,
  parseQueryString,
  resolveGuardRedirect,
  routePrefetchRegistry
} from '@migaia/part-plugin-router/runtime'
import {
  buildRouteHierarchy,
  computeRelativeChildPath,
  normalizePathname,
  toTanstackPath
} from '@migaia/part-plugin-router/runtime'
import type {
  IRouteGuardResult,
  IRouteHierarchy,
  IRouteParams,
  IRouteQuery,
  IRouteRecord,
  IRouterMode
} from '@migaia/part-plugin-router/runtime'
import { TanstackNotFoundShell } from './not-found-shell.tsx'
import { TanstackRootShell } from './root-shell.tsx'
import { TanstackRouteElement } from './route-element.tsx'

/** Empty frozen parameter map shared when no dynamic route params are matched. */
export const EMPTY_TS_PARAMS: IRouteParams = Object.freeze({})

/** Converts TanStack Router's raw params object into clean string-valued `IRouteParams`. */
export function normalizeTanstackParams(raw: unknown): IRouteParams {
  if (typeof raw !== 'object' || raw === null) return EMPTY_TS_PARAMS
  /** Clean string-valued parameter dictionary. */
  const out: Record<string, string> = {}
  /** True when at least one defined parameter entry was copied. */
  let hasAny = false
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === undefined || v === null) continue
    out[k === '_splat' ? '*' : k] = String(v)
    hasAny = true
  }
  return hasAny ? out : EMPTY_TS_PARAMS
}

/** Parses TanStack Router's `searchStr` (falling back to `search` object) into `IRouteQuery`. */
export function parseTanstackQuery(searchStr: string | undefined, searchObj: unknown): IRouteQuery {
  if (typeof searchStr === 'string' && searchStr.length > 0 && searchStr !== '?') {
    return parseQueryString(searchStr)
  }
  if (typeof searchObj !== 'object' || searchObj === null) return EMPTY_QUERY
  /** Stringified query map derived from parsed TanStack search object. */
  const out: Record<string, string> = {}
  /** True when at least one defined search entry was extracted. */
  let hasAny = false
  for (const [k, v] of Object.entries(searchObj as Record<string, unknown>)) {
    if (v === undefined || v === null) continue
    out[k] = String(v)
    hasAny = true
  }
  return hasAny ? out : EMPTY_QUERY
}

/** Preserves arbitrary URL query parameters through TanStack Router's root route search validator. */
function preserveRawSearch(search: Record<string, unknown>): Record<string, unknown> {
  return search
}

/** Creates a stable route component function rendering `TanstackRouteElement` for `record`. */
function createRouteRenderer(record: IRouteRecord): RouteComponent {
  return () => createElement(TanstackRouteElement, { record })
}

/** Minimal context shape supplied by TanStack Router to `beforeLoad` and `loader`. */
type ITanstackHookCtx = {
  readonly location: {
    readonly pathname: string
    readonly searchStr?: string
    readonly search?: unknown
  }
  readonly params?: unknown
  readonly abortController?: AbortController
}

/**
 * Creates a TanStack Router `beforeLoad` guard that throws `redirect({ to })` when access is
 * denied.
 */
function createTanstackBeforeLoad(record: IRouteRecord) {
  return async (ctx: ITanstackHookCtx): Promise<void> => {
    /** Normalized target pathname. */
    const pathname = normalizePathname(ctx.location.pathname || '/')
    /** Extracted dynamic parameters. */
    const params = normalizeTanstackParams(ctx.params)
    /** Parsed query string parameters. */
    const query = parseTanstackQuery(ctx.location.searchStr, ctx.location.search)
    /** Guard evaluation outcome (`true` allows, string redirects, `false` redirects `'/'`). */
    let guardOutcome: IRouteGuardResult
    try {
      guardOutcome = await record.guard!({ pathname, params, query })
    } catch (error) {
      reportRouterError(
        RouterErrorCode.GUARD_FAILED,
        `route guard for "${record.id}" failed`,
        error
      )
      throw error
    }
    /** Redirect target resolved from the guard outcome, if denied. */
    const target = resolveGuardRedirect(guardOutcome)
    if (target !== undefined) {
      throw redirect({ to: target as never })
    }
  }
}

/** Creates a TanStack Router `loader` invoking `record.loader` with normalized route context. */
function createTanstackLoader(record: IRouteRecord) {
  return async (ctx: ITanstackHookCtx): Promise<unknown> => {
    /** Normalized target pathname. */
    const pathname = normalizePathname(ctx.location.pathname || '/')
    /** Extracted dynamic parameters. */
    const params = normalizeTanstackParams(ctx.params)
    /** Parsed query string parameters. */
    const query = parseTanstackQuery(ctx.location.searchStr, ctx.location.search)
    try {
      return await record.loader!({
        pathname,
        params,
        query,
        signal: ctx.abortController?.signal
      })
    } catch (error) {
      reportRouterError(
        RouterErrorCode.LOADER_FAILED,
        `route loader for "${record.id}" failed`,
        error
      )
      throw error
    }
  }
}

/** Recursively converts one indexed route hierarchy branch into a TanStack Router route node. */
function buildTanstackBranch(
  record: IRouteRecord,
  parentRoute: AnyRoute,
  parentPath: string | undefined,
  hierarchy: IRouteHierarchy
): AnyRoute {
  /** Path relative to parent route (or full path at top level). */
  const rawPath =
    parentPath === undefined ? record.path : computeRelativeChildPath(parentPath, record.path)
  /** TanStack Router syntax path (`$param` / `$`). */
  const tsPath = toTanstackPath(rawPath)
  /** Direct child routes belonging to this route id. */
  const kids = hierarchy.childrenByParent.get(record.id)
  /** True when this route acts as a nested layout container with child routes. */
  const hasKids = kids !== undefined && kids.length > 0
  /** Optional `beforeLoad` guard hook wired when `record.guard` is declared. */
  const beforeLoad = record.guard !== undefined ? createTanstackBeforeLoad(record) : undefined
  /** Optional `loader` data hook wired when `record.loader` is declared. */
  const loader = record.loader !== undefined ? createTanstackLoader(record) : undefined

  /** Created TanStack route node (pathless layout when rooted at `/` with children). */
  const node: AnyRoute =
    tsPath === '/' && hasKids
      ? createRoute({
          getParentRoute: () => parentRoute,
          id: `_${record.id}`,
          component: createRouteRenderer(record),
          ...(beforeLoad !== undefined ? { beforeLoad } : {}),
          ...(loader !== undefined ? { loader } : {})
        })
      : createRoute({
          getParentRoute: () => parentRoute,
          path: tsPath,
          component: createRouteRenderer(record),
          ...(beforeLoad !== undefined ? { beforeLoad } : {}),
          ...(loader !== undefined ? { loader } : {})
        })

  if (!hasKids) return node
  /** Recursively constructed TanStack child route nodes. */
  const childNodes = kids.map((child) => buildTanstackBranch(child, node, record.path, hierarchy))
  return node.addChildren(childNodes)
}

/** Builds a complete TanStack Router v1 route tree with root bridge shell and 404 component. */
export function buildTanstackRouteTree(routes: readonly IRouteRecord[]): AnyRoute {
  routePrefetchRegistry.registerRoutes(routes)
  /** TanStack root route wrapping all children in `RouterBridgeProvider`. */
  const rootRoute = createRootRoute({
    component: TanstackRootShell,
    notFoundComponent: TanstackNotFoundShell,
    validateSearch: preserveRawSearch
  })
  /** O(n) indexed parent-child route hierarchy. */
  const hierarchy = buildRouteHierarchy(routes)
  /** Top-level route branches attached beneath `rootRoute`. */
  const branches = hierarchy.roots.map((r) =>
    buildTanstackBranch(r, rootRoute, undefined, hierarchy)
  )
  return rootRoute.addChildren(branches)
}

/** Creates a TanStack Router history instance (`createBrowserHistory` default, or `hash`/`memory`). */
export function createTanstackHistory(mode: IRouterMode, initialPath?: string): RouterHistory {
  if (mode === 'memory' || typeof window === 'undefined') {
    return createMemoryHistory({ initialEntries: [initialPath ?? '/'] })
  }
  if (mode === 'hash') return createHashHistory()
  return createBrowserHistory()
}
