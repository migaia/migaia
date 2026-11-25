/**
 * React Router v8 Outlet adapter component (`plugins/router-react-router/outlet.tsx`). Implements
 * `IRouterBridge['Outlet']` on top of real `react-router` `<Outlet />`.
 */
import type { ReactNode } from 'react'
import { Outlet } from 'react-router'
import type { IRouterOutletProps } from '@migaia/part-plugin-router/runtime'

/** Native `react-router` Outlet component rendering matched nested child routes. */
export function ReactRouterAdapterOutlet(_props: IRouterOutletProps): ReactNode {
  return <Outlet />
}
