/** Tree-shaken `@migaia/part-plugin-shadcn/carousel` component (`shadcn:carousel`). */
import type { ReactNode } from 'react'

/** Carousel container component. */
export function Carousel(props: { readonly children?: ReactNode }): ReactNode {
  return <div data-slot="carousel">{props.children}</div>
}
