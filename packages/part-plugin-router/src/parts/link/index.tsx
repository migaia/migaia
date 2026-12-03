/**
 * Router Link part (`router:link`): Renders the active router adapter's native `Link` component via
 * `RouterBridgeContext`, supporting `query` serialization, `scroll` override, and `prefetch`
 * (`'intent' | 'render' | 'none'`).
 */
import { useContext, type ReactNode } from 'react'
import { definePart } from '@migaia/part-host'
import { RouterBridgeContext } from '../../context.tsx'
import { fillRouteParams, serializeNavigationTarget } from '../../extras.ts'
import type { IRouterLinkProps } from '../../types.ts'
import { useLinkHandlers } from './handlers.ts'

export default definePart({
  examples: [
    { to: '/orders', label: { zh: '查看订单', en: 'View orders' } },
    {
      to: '/orders/:id',
      params: { id: 'o-1' },
      replace: true,
      scroll: 'preserve',
      prefetch: 'intent',
      testId: 'order-link',
      className: 'font-medium'
    }
  ],
  escape: {
    reason: "renders the active router adapter's own Link component",
    kind: 'third-party'
  },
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
  events: ['press', 'pointerEnter', 'focus']
})

/** Engine-agnostic navigation link delegating to the active adapter's `Link` component. */
export function RouterLink(props: IRouterLinkProps): ReactNode {
  /** Active router adapter bridge, if mounted inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  /** Destination path with `:name` segments filled from `props.params`. */
  const target = fillRouteParams(props.to, props.params)
  /** Destination URL with any `props.query` entries serialized. */
  const resolvedTo = serializeNavigationTarget(target, props.query)
  /** Prefetch, scroll and navigation handlers. */
  const handlers = useLinkHandlers(props, target)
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
        onPress={handlers.onAdapterPress}
        onPointerEnter={handlers.onPointerEnter}
        onFocus={handlers.onFocus}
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
      onPointerEnter={handlers.onPointerEnter}
      onFocus={handlers.onFocus}
      onClick={handlers.onFallbackClick}
    >
      {props.children ?? props.label ?? target}
    </a>
  )
}
