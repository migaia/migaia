/**
 * Pure React Router v8 route-tree builder, loader/guard/action wrappers, and router factory helpers
 * (`plugins/router-react-router/helpers.ts`).
 */
import { createElement } from 'react'
import {
  createBrowserRouter,
  createHashRouter,
  createMemoryRouter,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type RouteObject
} from 'react-router'
import { reportRouterError, RouterErrorCode } from '@migaia/part-plugin-router/runtime'
import {
  parseQueryString,
  resolveGuardRedirect,
  routePrefetchRegistry
} from '@migaia/part-plugin-router/runtime'
import {
  buildRouteHierarchy,
  computeRelativeChildPath,
  normalizePathname,
  toReactRouterPath
} from '@migaia/part-plugin-router/runtime'
import type {
  IRouteGuardResult,
  IRouteHierarchy,
  IRouteParams,
  IRouteRecord,
  IRouterMode
} from '@migaia/part-plugin-router/runtime'
import { ReactRouterNotFoundShell } from './not-found-shell.tsx'
import { ReactRouterRootShell } from './root-shell.tsx'
import { ReactRouterRouteElement } from './route-element.tsx'

/** Empty frozen parameter map shared when no dynamic route params are matched. */
export const EMPTY_RR_PARAMS: IRouteParams = Object.freeze({})

/** Converts React Router's raw params object into a clean string-valued `IRouteParams`. */
export function normalizeReactRouterParams(
  raw: Readonly<Record<string, string | undefined>>
): IRouteParams {
  /** Clean string-valued parameter dictionary. */
  const out: Record<string, string> = {}
  /** True when at least one defined parameter entry was copied. */
  let hasAny = false
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue
    out[k] = v
    hasAny = true
  }
  return hasAny ? out : EMPTY_RR_PARAMS
}

/** Extracts normalized pathname and query dictionary from a Fetch `Request` URL. */
function parseRequestLocation(requestUrl: string): {
  readonly pathname: string
  readonly query: Readonly<Record<string, string>>
} {
  /** Parsed request URL resolved against a placeholder origin for relative inputs. */
  const parsed = new URL(requestUrl, 'http://localhost')
  return {
    pathname: normalizePathname(parsed.pathname || '/'),
    query: parseQueryString(parsed.search)
  }
}

/** Creates a React Router `loader` wiring `record.guard` (`redirect(...)`) and `record.loader`. */
function createReactRouterLoader(record: IRouteRecord) {
  return async (args: LoaderFunctionArgs): Promise<unknown> => {
    /** Normalized pathname and query parameters for the incoming request. */
    const loc = parseRequestLocation(args.request.url)
    /** Clean string-valued dynamic route parameters. */
    const params = normalizeReactRouterParams(args.params)
    if (record.guard !== undefined) {
      /** Guard evaluation outcome (`true` allows, string redirects, `false` redirects `'/'`). */
      let guardOutcome: IRouteGuardResult
      try {
        guardOutcome = await record.guard({
          pathname: loc.pathname,
          params,
          query: loc.query
        })
      } catch (error) {
        reportRouterError(
          RouterErrorCode.GUARD_FAILED,
          `route guard for "${record.id}" failed`,
          error
        )
        throw error
      }
      /** Redirect target resolved from the guard outcome, if access was denied. */
      const target = resolveGuardRedirect(guardOutcome)
      if (target !== undefined) return redirect(target)
    }
    if (record.loader !== undefined) {
      try {
        /** Loaded data value returned by the route loader. */
        const loaded = await record.loader({
          pathname: loc.pathname,
          params,
          query: loc.query,
          signal: args.request.signal
        })
        return loaded === undefined ? null : loaded
      } catch (error) {
        reportRouterError(
          RouterErrorCode.LOADER_FAILED,
          `route loader for "${record.id}" failed`,
          error
        )
        throw error
      }
    }
    return null
  }
}

/** Extracts an optional JSON or FormData payload from a React Router action `Request`. */
async function readActionRequestPayload(request: Request): Promise<unknown> {
  /** Request content type header determining how to decode the body. */
  const contentType = request.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    return request.json().catch(() => undefined)
  }
  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    /** Decoded form entries converted to a plain object. */
    const form = await request.formData().catch(() => undefined)
    if (form === undefined) return undefined
    return Object.fromEntries(form.entries())
  }
  return undefined
}

/** Creates a React Router `action` wiring `record.action`. */
function createReactRouterAction(record: IRouteRecord) {
  return async (args: ActionFunctionArgs): Promise<unknown> => {
    /** Normalized pathname and query parameters for the action request. */
    const loc = parseRequestLocation(args.request.url)
    /** Clean string-valued dynamic route parameters. */
    const params = normalizeReactRouterParams(args.params)
    /** Decoded request payload passed to the route action effect. */
    const payload = await readActionRequestPayload(args.request)
    try {
      /** Action return value forwarded back to React Router. */
      const result = await record.action!(payload, {
        pathname: loc.pathname,
        params,
        query: loc.query,
        signal: args.request.signal
      })
      return result === undefined ? null : result
    } catch (error) {
      reportRouterError(
        RouterErrorCode.ACTION_FAILED,
        `route action for "${record.id}" failed`,
        error
      )
      throw error
    }
  }
}

/** Recursively converts one indexed route hierarchy branch into a React Router `RouteObject`. */
function buildReactRouterBranch(
  record: IRouteRecord,
  parentPath: string | undefined,
  hierarchy: IRouteHierarchy
): RouteObject {
  /** Path relative to parent route (or full path at top level). */
  const rawPath =
    parentPath === undefined ? record.path : computeRelativeChildPath(parentPath, record.path)
  /** React Router syntax path (`:param` / `*`). */
  const rrPath = toReactRouterPath(rawPath)
  /** Direct child routes belonging to this route id. */
  const kids = hierarchy.childrenByParent.get(record.id)
  /** True when this route acts as a nested layout container with child routes. */
  const hasKids = kids !== undefined && kids.length > 0
  /** Recursively converted child route objects. */
  const children = hasKids
    ? kids.map((child) => buildReactRouterBranch(child, record.path, hierarchy))
    : undefined
  /** React element rendering this route's component or `<Navigate />` redirect. */
  const element = createElement(ReactRouterRouteElement, { record })
  /** Optional React Router `loader` wired for `guard` and/or `loader`. */
  const loader =
    record.guard !== undefined || record.loader !== undefined
      ? createReactRouterLoader(record)
      : undefined
  /** Optional React Router `action` wired for `record.action`. */
  const action = record.action !== undefined ? createReactRouterAction(record) : undefined

  if (rrPath === '/' && !hasKids) {
    return {
      id: record.id,
      index: true,
      element,
      ...(loader !== undefined ? { loader } : {}),
      ...(action !== undefined ? { action } : {})
    }
  }
  if (rrPath === '/' && hasKids) {
    return {
      id: record.id,
      element,
      ...(loader !== undefined ? { loader } : {}),
      ...(action !== undefined ? { action } : {}),
      children
    }
  }

  /** Relative child path stripped of its leading slash under `__part_root__` or parent. */
  const normalizedPath = rrPath.startsWith('/') ? rrPath.slice(1) : rrPath
  return {
    id: record.id,
    path: normalizedPath,
    element,
    ...(loader !== undefined ? { loader } : {}),
    ...(action !== undefined ? { action } : {}),
    ...(children !== undefined ? { children } : {})
  }
}

/** Builds a complete React Router v8 `RouteObject[]` tree with root bridge shell and `*` 404 route. */
export function buildReactRouterRoutes(routes: readonly IRouteRecord[]): RouteObject[] {
  routePrefetchRegistry.registerRoutes(routes)
  /** O(n) indexed parent-child route hierarchy. */
  const hierarchy = buildRouteHierarchy(routes)
  /** Top-level route branches attached under `__part_root__`. */
  const branches = hierarchy.roots.map((r) => buildReactRouterBranch(r, undefined, hierarchy))
  /** Wildcard 404 fallback route catching any unmatched pathname. */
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

/** Creates a real React Router v8 data router (`createBrowserRouter` default, or `hash`/`memory`). */
export function createReactDataRouter(
  mode: IRouterMode,
  routeObjects: RouteObject[],
  initialPath?: string,
  basepath?: string
) {
  /** Optional basename option forwarded when mounting under a subpath like `/studio`. */
  const opts = basepath && basepath !== '/' ? { basename: basepath } : undefined
  if (mode === 'memory' || typeof window === 'undefined') {
    return createMemoryRouter(routeObjects, {
      initialEntries: [initialPath ?? '/'],
      ...opts
    })
  }
  if (mode === 'hash') return createHashRouter(routeObjects, opts)
  return createBrowserRouter(routeObjects, opts)
}
