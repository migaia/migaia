/**
 * TanStack Router v1 Outlet adapter component (`plugins/router-tanstack/outlet.tsx`). Implements
 * `IRouterBridge['Outlet']` on top of real `@tanstack/react-router` `<Outlet />`.
 */
import type { ReactNode } from 'react'
import { Outlet } from '@tanstack/react-router'
import type { IRouterOutletProps } from '@migaia/part-plugin-router/runtime'

/** Native `@tanstack/react-router` Outlet component rendering matched nested child routes. */
export function TanstackAdapterOutlet(_props: IRouterOutletProps): ReactNode {
  return <Outlet />
}
