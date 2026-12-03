/**
 * Slotted overlay trigger: wraps the node a page puts in an overlay's `trigger` slot in one inline
 * element, so the primitive's `asChild` trigger can attach its props, ref and events to it while
 * the node keeps its own content and events. It is `inline-flex`, not `display: contents`, so an
 * anchored popover can measure its box.
 */
import type { CSSProperties, ReactNode } from 'react'

/** Props of `TriggerSlot`: the slotted node plus whatever the `asChild` trigger passes. */
export type ITriggerSlotProps = {
  readonly children: ReactNode
  readonly className?: string
  readonly style?: CSSProperties
} & Readonly<Record<string, unknown>>

/** Renders the slotted trigger node inside the element the overlay primitive controls. */
export function TriggerSlot(props: ITriggerSlotProps) {
  /** Trigger attributes, ref and events passed by the primitive, without the slotted node. */
  const { children, className, ...rest } = props
  return (
    <span data-slot="trigger" className={`inline-flex ${className ?? ''}`} {...rest}>
      {children}
    </span>
  )
}
