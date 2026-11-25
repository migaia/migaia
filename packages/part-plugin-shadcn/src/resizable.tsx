/** Tree-shaken `@migaia/part-plugin-shadcn/resizable` component (`shadcn:resizable`). */
import type { ReactNode } from 'react'

/** Resizable panel group container. */
export function Resizable(props: { readonly children?: ReactNode }): ReactNode {
  return <div data-slot="resizable">{props.children}</div>
}
