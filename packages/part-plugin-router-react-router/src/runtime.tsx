/**
 * React Router v8 adapter runtime (`plugins/router-react-router/runtime.tsx`). Exports
 * `ReactRouterApp` with props identical to `TanstackRouterApp` (`routes`, `notFound?`, `mode?:
 * 'browser' | 'hash' | 'memory'`, `basepath?`, `initialPath?`) wired into `RouterBridgeProvider`.
 */
import { useMemo, type ReactNode } from 'react'
import { RouterProvider } from 'react-router'
import {
  clearLeaveGuards,
  clearPrefetchedRoutes,
  getLastBlockedNav,
  getPrefetchedRoutes,
  getRegisteredRoutes,
  navigateRoute,
  prefetchRoute,
  preloadRoute,
  registerLeaveGuard,
  resolveRouteDocumentTitle,
  resolveRouteMatch,
  resolveRouteTitleValue,
  setLeaveGuardBlocked,
  setLeaveGuardConfirmHandler,
  submitRouteAction,
  usePageTitle,
  useRoute,
  useRouteData,
  useRouteParam,
  useRouteParams,
  useRouteQuery,
  useRouteQueryParam,
  useRouterPathname,
  useRouteState,
  useRouteValue
} from '@migaia/part-plugin-router/runtime'
import type {
  IBlockedNavEvent,
  IMatchedRouteInfo,
  INavigateOptions,
  IRouteController,
  IRouteDocumentTitleOptions,
  IRouteQuery,
  IRouteRecord,
  IRouterAppProps,
  IRouterMode,
  IRouteScrollMode,
  IRouteState
} from '@migaia/part-plugin-router/runtime'
import { buildReactRouterRoutes, createReactDataRouter } from './helpers.ts'
import { ReactRouterNotFoundContext } from './not-found-shell.tsx'
import { ReactRouterManageTitleContext, ReactRouterRoutesContext } from './root-shell.tsx'

/** Reads runtime router basename from explicit prop or `__PART_ROUTER_BASENAME__` global. */
function readRuntimeBasepath(explicit: string | undefined): string | undefined {
  if (explicit !== undefined && explicit.length > 0) return explicit
  const raw = (globalThis as Record<string, unknown>).__PART_ROUTER_BASENAME__
  return typeof raw === 'string' && raw.length > 0 && raw !== '/' ? raw : undefined
}

/**
 * React Router v8 application router exposing identical props, DOM, nested outlet, param, query,
 * loader, action, guard, leave-guard, scroll, prefetch, redirect, 404, and document title semantics
 * as `TanstackRouterApp`.
 */
export function ReactRouterApp(props: IRouterAppProps): ReactNode {
  /** Resolved history mode (`'browser'` default in DOM, `'memory'` when `initialPath` set or SSR). */
  const resolvedMode: IRouterMode =
    props.mode ??
    (props.initialPath !== undefined || typeof window === 'undefined' ? 'memory' : 'browser')
  /** Effective mount basename (explicit prop or subpath-hosted prod bundle global). */
  const resolvedBasepath = readRuntimeBasepath(props.basepath)

  /** Live React Router v8 data router instance built from declarative `props.routes`. */
  const router = useMemo(() => {
    /** React Router v8 route object table with root shell and `*` 404 fallback. */
    const routeObjects = buildReactRouterRoutes(props.routes)
    return createReactDataRouter(resolvedMode, routeObjects, props.initialPath, resolvedBasepath)
  }, [props.routes, resolvedMode, props.initialPath, resolvedBasepath])

  return (
    <ReactRouterNotFoundContext.Provider value={props.notFound}>
      <ReactRouterManageTitleContext.Provider value={props.manageTitle ?? true}>
        <ReactRouterRoutesContext.Provider value={props.routes}>
          <RouterProvider router={router} />
        </ReactRouterRoutesContext.Provider>
      </ReactRouterManageTitleContext.Provider>
    </ReactRouterNotFoundContext.Provider>
  )
}

export {
  clearLeaveGuards,
  clearPrefetchedRoutes,
  getLastBlockedNav,
  getPrefetchedRoutes,
  getRegisteredRoutes,
  navigateRoute,
  prefetchRoute,
  preloadRoute,
  registerLeaveGuard,
  resolveRouteDocumentTitle,
  resolveRouteMatch,
  resolveRouteTitleValue,
  setLeaveGuardBlocked,
  setLeaveGuardConfirmHandler,
  submitRouteAction,
  usePageTitle,
  useRoute,
  useRouteData,
  useRouteParam,
  useRouteParams,
  useRouteQuery,
  useRouteQueryParam,
  useRouterPathname,
  useRouteState,
  useRouteValue
}
export type {
  IBlockedNavEvent,
  IMatchedRouteInfo,
  INavigateOptions,
  IRouteController,
  IRouteDocumentTitleOptions,
  IRouteQuery,
  IRouteRecord,
  IRouterAppProps,
  IRouterMode,
  IRouteScrollMode,
  IRouteState
}
