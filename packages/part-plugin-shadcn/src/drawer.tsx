/** Tree-shaken `@migaia/part-plugin-shadcn/drawer` component (`shadcn:drawer`). */
import type { ReactNode } from 'react'

/** Drawer container component. */
export function Drawer(props: {
  readonly open?: boolean
  readonly children?: ReactNode
}): ReactNode {
  if (!props.open) return null
  return (
    <aside role="dialog" data-slot="drawer">
      {props.children}
    </aside>
  )
}
