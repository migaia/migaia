/**
 * TanStack Router v1 per-route element renderer (`plugins/router-tanstack/route-element.tsx`).
 * Handles declarative `redirect` via TanStack Router `<Navigate />` and wraps `lazy` pages in
 * `<Suspense />`.
 */
import { Suspense, type ReactNode } from 'react'
import { Navigate } from '@tanstack/react-router'
import type { IRouteRecord } from '@migaia/part-plugin-router/runtime'

/** Props accepted by `TanstackRouteElement`. */
export type ITanstackRouteElementProps = {
  /** Route record rendered at this matched TanStack Router node. */
  readonly record: IRouteRecord
}

/** Renders a route's redirect (`<Navigate replace />`) or page component (with optional `Suspense`). */
export function TanstackRouteElement(props: ITanstackRouteElementProps): ReactNode {
  if (props.record.redirect !== undefined) {
    return <Navigate to={props.record.redirect as never} replace />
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
