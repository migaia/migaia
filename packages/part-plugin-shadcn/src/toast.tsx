/** Tree-shaken `@migaia/part-plugin-shadcn/toast` component (`shadcn:toast`). */
import type { ReactNode } from 'react'

/** Toast viewport container. */
export function Toaster(props: { readonly position?: string }): ReactNode {
  return <div data-slot="toaster" data-position={props.position ?? 'bottom-right'} />
}
