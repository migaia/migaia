/**
 * Router Link part (`router:link`): Renders the active router adapter's native `Link` component via
 * `RouterBridgeContext`, supporting `query` serialization, `scroll` override, and `prefetch`
 * (`'intent' | 'render' | 'none'`).
 */
import { useCallback, useContext, useEffect, type MouseEvent, type ReactNode } from 'react'
import { definePart } from '@migaia/part-host'
import {
  navigateRoute,
  prefetchRoute,
  RouterBridgeContext,
  useRouterPathname
} from '../../context.tsx'
import { fillRouteParams, scrollManager, serializeNavigationTarget } from '../../extras.ts'
import type { IRouterLinkProps } from '../../types.ts'

export default definePart({
  examples: [{ to: '/orders', label: { zh: '查看订单', en: 'View orders' } }],
  library: 'router',
  component: 'RouterLink',
  container: true,
  editor: {
    title: { zh: '链接', en: 'Link' },
    description: { zh: '路由导航链接', en: 'Route navigation link' },
    category: 'navigation',
    preview: { placeholder: false }
  },
  props: {
    to: 'string',
    params: 'object',
    label: 'string',
    replace: 'boolean',
    scroll: 'string',
    prefetch: 'string',
    testId: 'string',
    className: 'string'
  },
  events: ['press']
})

/** Engine-agnostic navigation link delegating to the active adapter's `Link` component. */
export function RouterLink(props: IRouterLinkProps): ReactNode {
  /** Active router adapter bridge, if mounted inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  /** Current normalized pathname saved for `'preserve'` scroll restoration before leaving. */
  const currentPathname = useRouterPathname()
  /** Destination path with `:name` segments filled from `props.params`. */
  const target = fillRouteParams(props.to, props.params)
  /** Destination URL with any `props.query` entries serialized. */
  const resolvedTo = serializeNavigationTarget(target, props.query)
  /** Effective prefetch mode (`'none'` by default). */
  const prefetchMode = props.prefetch ?? 'none'

  useEffect(() => {
    if (prefetchMode === 'render') {
      void prefetchRoute(target)
    }
  }, [prefetchMode, target])

  /** Triggers intent-based chunk prefetching on hover or keyboard focus. */
  const handleIntentPrefetch = useCallback(() => {
    if (prefetchMode === 'intent') {
      void prefetchRoute(target)
    }
  }, [prefetchMode, target])

  /** Handles pointer enter forwarding any user callback alongside intent prefetching. */
  const handlePointerEnter = useCallback(() => {
    handleIntentPrefetch()
    props.onPointerEnter?.()
  }, [handleIntentPrefetch, props.onPointerEnter])

  /** Handles focus forwarding any user callback alongside intent prefetching. */
  const handleFocus = useCallback(() => {
    handleIntentPrefetch()
    props.onFocus?.()
  }, [handleIntentPrefetch, props.onFocus])

  /** Saves outgoing scroll position and applies any link-level scroll override before navigating. */
  const handleAdapterPress = useCallback(() => {
    scrollManager.savePosition(currentPathname)
    if (props.scroll !== undefined) scrollManager.setNextScrollMode(props.scroll)
    props.onPress?.()
  }, [currentPathname, props.scroll, props.onPress])

  /** Fallback anchor click handler used only outside a mounted router adapter. */
  const handleFallbackClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault()
      scrollManager.savePosition(currentPathname)
      navigateRoute(target, {
        replace: props.replace,
        query: props.query,
        scroll: props.scroll
      })
      props.onPress?.()
    },
    [currentPathname, target, props.replace, props.query, props.scroll, props.onPress]
  )

  if (bridge !== undefined) {
    /** Active adapter's native Link component. */
    const AdapterLink = bridge.Link
    return (
      <AdapterLink
        to={resolvedTo}
        label={props.label}
        replace={props.replace}
        testId={props.testId}
        className={props.className}
        style={props.style}
        attrs={props.attrs}
        onPress={handleAdapterPress}
        onPointerEnter={handlePointerEnter}
        onFocus={handleFocus}
      >
        {props.children}
      </AdapterLink>
    )
  }

  /** Optional explicit `data-testid` attribute when `testId` is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <a
      {...(props.attrs as object)}
      {...testAttr}
      href={resolvedTo}
      className={props.className}
      style={props.style}
      onPointerEnter={handlePointerEnter}
      onFocus={handleFocus}
      onClick={handleFallbackClick}
    >
      {props.children ?? props.label ?? target}
    </a>
  )
}
