/**
 * React Router v8 per-route element renderer (`plugins/router-react-router/route-element.tsx`).
 * Handles declarative `redirect` via React Router `<Navigate />` and wraps `lazy` pages in
 * `<Suspense />`.
 */
import { Suspense, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { resolveRedirectTarget, type IRouteRecord } from '@migaia/part-plugin-router/runtime'

/** Props accepted by `ReactRouterRouteElement`. */
export type IReactRouterRouteElementProps = {
  /** Route record rendered at this matched route node. */
  readonly record: IRouteRecord
}

/** Performs one declarative React Router redirect while retaining active query parameters. */
function ReactRouterRedirect(props: { readonly to: string }): ReactNode {
  /** Active React Router location used to preserve query parameters across declarative redirects. */
  const location = useLocation()
  /** Redirect destination retaining current search query unless the redirect defines its own. */
  const target = resolveRedirectTarget(props.to, location.search)
  return <Navigate to={target} replace />
}

/** Renders a route's redirect (`<Navigate replace />`) or page component (with optional `Suspense`). */
export function ReactRouterRouteElement(props: IReactRouterRouteElementProps): ReactNode {
  if (props.record.redirect !== undefined) {
    return <ReactRouterRedirect to={props.record.redirect} />
  }
  /** Matched page component, if defined. */
  const Comp = props.record.component
  if (Comp === undefined) return null
  if (props.record.lazy === true) {
    return (
      <Suspense fallback={null}>
        <Comp />
      </Suspense>
    )
  }
  return <Comp />
}
