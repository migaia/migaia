/**
 * Router Outlet part (`router:outlet`): Renders the active router adapter's nested child route
 * `Outlet` inside layout pages.
 */
import { useContext, type ReactNode } from 'react'
import { definePart } from '@migaia/part-host'
import { RouterBridgeContext } from '../../context.tsx'
import type { IRouterOutletProps } from '../../types.ts'

export default definePart({
  examples: [{ testId: 'outlet-example' }],
  escape: {
    reason: "renders the active router adapter's own nested-route Outlet",
    kind: 'third-party'
  },
  library: 'router',
  component: 'RouterOutlet',
  container: true,
  editor: {
    title: { zh: '路由出口', en: 'Route Outlet' },
    description: {
      zh: '在布局页中渲染当前匹配的嵌套子路由页面',
      en: 'Renders the active matched nested child route inside layout pages'
    },
    category: 'navigation',
    preview: {
      placeholder: { zh: '子路由页面区域', en: 'Nested route content' }
    }
  },
  props: {},
  events: []
})

/** Engine-agnostic nested route outlet delegating to the active adapter's `Outlet` component. */
export function RouterOutlet(props: IRouterOutletProps): ReactNode {
  /** Active router adapter bridge, if mounted inside a router adapter. */
  const bridge = useContext(RouterBridgeContext)
  if (bridge !== undefined) {
    /** Active adapter's native Outlet component. */
    const AdapterOutlet = bridge.Outlet
    return <AdapterOutlet>{props.children}</AdapterOutlet>
  }
  return <>{props.children ?? null}</>
}
