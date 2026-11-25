/**
 * Top 44px studio toolbar container spanning all three workbench columns.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  library: 'studio',
  component: 'StudioToolbar',
  container: true,
  props: {},
  events: []
})

/** Single-row top toolbar bar. */
export function StudioToolbar(props: { readonly children?: ReactNode } & IRootProps) {
  return (
    <header
      {...(props.attrs as object)}
      style={props.style}
      className={
        props.className ??
        'col-span-3 flex h-11 items-center gap-2 overflow-hidden border-b border-border bg-background px-3 text-xs'
      }
    >
      {props.children}
    </header>
  )
}
