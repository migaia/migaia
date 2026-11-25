/**
 * React Router v8 404 fallback shell (`plugins/router-react-router/not-found-shell.tsx`). Renders
 * either the custom `notFound` component passed to `ReactRouterApp` or the canonical default 404
 * element matching `TanstackRouterApp`.
 */
import { createContext, useContext, type ComponentType, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { normalizePathname } from '@migaia/part-plugin-router/runtime'

/** Internal React Context carrying an optional custom 404 component from `ReactRouterApp`. */
export const ReactRouterNotFoundContext = createContext<
  ComponentType<{ readonly pathname: string }> | undefined
>(undefined)

/** Renders the custom or default 404 fallback for unmatched React Router paths. */
export function ReactRouterNotFoundShell(): ReactNode {
  /** Optional custom 404 component supplied via `ReactRouterApp` props. */
  const CustomNotFound = useContext(ReactRouterNotFoundContext)
  /** Active React Router location object. */
  const loc = useLocation()
  /** Normalized unmatched pathname. */
  const pathname = normalizePathname(loc.pathname || '/')
  if (CustomNotFound !== undefined) {
    return <CustomNotFound pathname={pathname} />
  }
  return <div data-router-not-found="true">Not Found: {pathname}</div>
}
