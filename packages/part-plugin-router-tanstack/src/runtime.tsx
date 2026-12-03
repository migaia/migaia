/**
 * TanStack Router v1 adapter runtime (`plugins/router-tanstack/runtime.tsx`). Exports
 * `TanstackRouterApp` with props identical to `ReactRouterApp` (`routes`, `notFound?`, `mode?:
 * 'browser' | 'hash' | 'memory'`, `basepath?`, `initialPath?`) wired into `RouterBridgeProvider`.
 */
import { useMemo, type ReactNode } from 'react'
import { createRouter, RouterProvider } from '@tanstack/react-router'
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
import { buildTanstackRouteTree, createTanstackHistory } from './helpers.ts'
import { TanstackNotFoundContext, TanstackNotFoundShell } from './not-found-shell.tsx'
import { TanstackManageTitleContext, TanstackRoutesContext } from './root-shell.tsx'

/** Reads runtime router basename from explicit prop or `__PART_ROUTER_BASENAME__` global. */
function readRuntimeBasepath(explicit: string | undefined): string | undefined {
  if (explicit !== undefined && explicit.length > 0) return explicit
  const raw = (globalThis as Record<string, unknown>).__PART_ROUTER_BASENAME__
  return typeof raw === 'string' && raw.length > 0 && raw !== '/' ? raw : undefined
}

/**
 * TanStack Router v1 application router exposing identical props, DOM, nested outlet, param, query,
 * loader, action, guard, leave-guard, scroll, prefetch, redirect, 404, and document title semantics
 * as `ReactRouterApp`.
 */
export function TanstackRouterApp(props: IRouterAppProps): ReactNode {
  /** Resolved history mode (`'browser'` default in DOM, `'memory'` when `initialPath` set or SSR). */
  const resolvedMode: IRouterMode =
    props.mode ??
    (props.initialPath !== undefined || typeof window === 'undefined' ? 'memory' : 'browser')
  /** Effective mount basename (explicit prop or subpath-hosted prod bundle global). */
  const resolvedBasepath = readRuntimeBasepath(props.basepath)

  /** TanStack Router history backing instance. */
  const history = useMemo(
    () => createTanstackHistory(resolvedMode, props.initialPath),
    [resolvedMode, props.initialPath]
  )

  /** Live TanStack Router instance built from declarative `props.routes`. */
  const router = useMemo(() => {
    /** TanStack Router route tree with root bridge shell and 404 fallback. */
    const routeTree = buildTanstackRouteTree(props.routes)
    return createRouter({
      routeTree,
      history,
      ...(resolvedBasepath && resolvedBasepath !== '/' ? { basepath: resolvedBasepath } : {}),
      notFoundMode: 'root',
      defaultNotFoundComponent: TanstackNotFoundShell
    })
  }, [props.routes, history, resolvedBasepath])

  return (
    <TanstackNotFoundContext.Provider value={props.notFound}>
      <TanstackManageTitleContext.Provider value={props.manageTitle ?? true}>
        <TanstackRoutesContext.Provider value={props.routes}>
          <RouterProvider router={router} />
        </TanstackRoutesContext.Provider>
      </TanstackManageTitleContext.Provider>
    </TanstackNotFoundContext.Provider>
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
