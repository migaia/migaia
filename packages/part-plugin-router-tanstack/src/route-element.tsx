/**
 * TanStack Router v1 per-route element renderer (`plugins/router-tanstack/route-element.tsx`).
 * Handles declarative `redirect` via TanStack Router `<Navigate />` and wraps `lazy` pages in
 * `<Suspense />`.
 */
import { Suspense, useMemo, type ReactNode } from 'react'
import { Navigate, useRouter } from '@tanstack/react-router'
import { parseQueryString, type IRouteRecord } from '@migaia/part-plugin-router/runtime'

/** Props accepted by `TanstackRouteElement`. */
export type ITanstackRouteElementProps = {
  /** Route record rendered at this matched TanStack Router node. */
  readonly record: IRouteRecord
}

/** Parsed redirect destination split into TanStack Router `to`, `search`, and `hash` props. */
type ITanstackRedirectParts = {
  readonly to: string
  readonly search: unknown
  readonly hash?: string
}

/**
 * Splits `redirectTo` into TanStack Router `to`, `search`, and optional `hash` while preserving
 * `currentSearch` when `redirectTo` does not declare its own query string.
 */
function parseTanstackRedirect(redirectTo: string, currentSearch: unknown): ITanstackRedirectParts {
  /** Hash delimiter offset inside `redirectTo`, if present. */
  const hashIdx = redirectTo.indexOf('#')
  /** Fragment stripped of leading `#`, if declared. */
  const hash = hashIdx >= 0 ? redirectTo.slice(hashIdx + 1) : undefined
  /** Path and optional query portion before any `#`. */
  const beforeHash = hashIdx >= 0 ? redirectTo.slice(0, hashIdx) : redirectTo
  /** Query delimiter offset inside `beforeHash`, if present. */
  const qIdx = beforeHash.indexOf('?')
  if (qIdx >= 0) {
    return {
      to: beforeHash.slice(0, qIdx),
      search: parseQueryString(beforeHash.slice(qIdx)),
      hash
    }
  }
  return {
    to: beforeHash,
    search: currentSearch,
    hash
  }
}

/** Performs one declarative TanStack redirect without subscribing to location updates. */
function TanstackRedirect(props: { readonly to: string }): ReactNode {
  /** Active TanStack Router instance read once for the incoming search object. */
  const router = useRouter()
  /** Parsed redirect props retaining current search unless overridden by `props.to`. */
  const target = useMemo(
    () => parseTanstackRedirect(props.to, router.state.location.search),
    [props.to, router]
  )
  return (
    <Navigate to={target.to as never} search={target.search as never} hash={target.hash} replace />
  )
}

/** Renders a route's redirect (`<Navigate replace />`) or page component (with optional `Suspense`). */
export function TanstackRouteElement(props: ITanstackRouteElementProps): ReactNode {
  if (props.record.redirect !== undefined) {
    return <TanstackRedirect to={props.record.redirect} />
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
