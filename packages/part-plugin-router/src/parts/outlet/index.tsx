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
  library: 'router',
  component: 'RouterOutlet',
  container: true,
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
