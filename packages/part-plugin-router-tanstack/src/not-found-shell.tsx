/**
 * TanStack Router v1 404 fallback shell (`plugins/router-tanstack/not-found-shell.tsx`). Renders
 * either the custom `notFound` component passed to `TanstackRouterApp` or the canonical default 404
 * element matching `ReactRouterApp`.
 */
import { createContext, useContext, type ComponentType, type ReactNode } from 'react'
import { useLocation } from '@tanstack/react-router'
import { normalizePathname } from '@migaia/part-plugin-router/runtime'

/** Internal React Context carrying an optional custom 404 component from `TanstackRouterApp`. */
export const TanstackNotFoundContext = createContext<
  ComponentType<{ readonly pathname: string }> | undefined
>(undefined)

/** Renders the custom or default 404 fallback for unmatched TanStack Router paths. */
export function TanstackNotFoundShell(): ReactNode {
  /** Optional custom 404 component supplied via `TanstackRouterApp` props. */
  const CustomNotFound = useContext(TanstackNotFoundContext)
  /** Active TanStack Router location state. */
  const loc = useLocation()
  /** Normalized unmatched pathname. */
  const pathname = normalizePathname(loc.pathname || '/')
  if (CustomNotFound !== undefined) {
    return <CustomNotFound pathname={pathname} />
  }
  return <div data-router-not-found="true">Not Found: {pathname}</div>
}
