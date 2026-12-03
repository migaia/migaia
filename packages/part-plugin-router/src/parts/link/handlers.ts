/** Event handlers of `router:link`: intent prefetch, scroll bookkeeping and navigation. */
import { useCallback, useEffect, type MouseEvent } from 'react'
import { navigateRoute, prefetchRoute, useRouterPathname } from '../../context.tsx'
import { scrollManager } from '../../extras.ts'
import type { IRouterLinkProps } from '../../types.ts'

/**
 * Builds the link handlers for `props` navigating to `target` (`:name` segments already filled).
 * Prefetches on render or on intent per `props.prefetch`, saves the outgoing scroll position before
 * navigating, and forwards each event to the matching `on*` callback.
 */
export function useLinkHandlers(props: IRouterLinkProps, target: string) {
  /** Current pathname, saved for `'preserve'` scroll restoration before leaving. */
  const pathname = useRouterPathname()
  /** Effective prefetch mode (`'none'` by default). */
  const prefetch = props.prefetch ?? 'none'
  useEffect(() => {
    if (prefetch === 'render') void prefetchRoute(target)
  }, [prefetch, target])
  /** Prefetches the route chunk when the mode is `'intent'`. */
  const intent = useCallback(() => {
    if (prefetch === 'intent') void prefetchRoute(target)
  }, [prefetch, target])
  return {
    onPointerEnter: useCallback(() => {
      intent()
      props.onPointerEnter?.()
    }, [intent, props.onPointerEnter]),
    onFocus: useCallback(() => {
      intent()
      props.onFocus?.()
    }, [intent, props.onFocus]),
    onAdapterPress: useCallback(() => {
      scrollManager.savePosition(pathname)
      if (props.scroll !== undefined) scrollManager.setNextScrollMode(props.scroll)
      props.onPress?.()
    }, [pathname, props.scroll, props.onPress]),
    onFallbackClick: useCallback(
      (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault()
        scrollManager.savePosition(pathname)
        navigateRoute(target, { replace: props.replace, query: props.query, scroll: props.scroll })
        props.onPress?.()
      },
      [pathname, target, props.replace, props.query, props.scroll, props.onPress]
    )
  }
}
