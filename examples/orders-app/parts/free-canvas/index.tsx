import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** A free-layout board: children are placed at x/y snapped to the editor grid. */
export default definePart({
  component: 'FreeCanvas',
  props: { height: 'number' },
  container: true,
  layout: 'free'
})

/** Dashed board; generated code wraps each child in an absolutely positioned box. */
export function FreeCanvas(props: { height?: number; children?: ReactNode } & IRootProps) {
  return (
    <div
      {...props.attrs}
      style={{ height: props.height ?? 220, ...props.style }}
      className="relative rounded-xl border border-dashed bg-muted/40"
    >
      {props.children}
    </div>
  )
}
