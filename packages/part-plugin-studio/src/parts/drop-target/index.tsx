/**
 * Drop target leaf (`studio:drop-target`): an element around the nodes metadata composes inside it
 * that accepts part drops. A drag over it allows the drop and marks the element with
 * `data-drop-over`, so metadata classes can style it; leaving or dropping clears the mark. A drop
 * reports the part id read from the browser drag data, or the `fallback` id when the drag carries
 * none. Press and pointer enter and leave are reported too, so a tree row needs no other wrapper.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StudioDropTarget`. */
export type IStudioDropTargetProps = {
  /** Part id reported when a drop carries none, usually the part being dragged from the palette. */
  readonly fallback?: string
  readonly className?: string
  readonly testId?: string
  readonly children?: ReactNode
  /** Called with the dropped part id. */
  readonly onDrop?: (partId: string) => void
  readonly onPress?: () => void
  readonly onHoverStart?: () => void
  readonly onHoverEnd?: () => void
} & IRootProps

/** Element a drag event targets; the DOM element in a browser. */
type IDropElement = {
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
}

/** Drag event surface the leaf reads; the DOM `DragEvent` in a browser. */
type IDropEvent = {
  readonly currentTarget: IDropElement
  readonly dataTransfer: { getData(type: string): string }
  preventDefault(): void
  stopPropagation(): void
}

/**
 * Drag data types a part drop is read from, in priority order: the types `studio:drag-source`
 * writes, then plain text other drag sources write.
 */
const PART_DROP_TYPES = ['text/part', 'application/x-part-id', 'text/plain'] as const

/** Attribute marking the element while a drag is over it. */
const DROP_OVER_ATTR = 'data-drop-over'

export default definePart({
  escape: {
    reason: 'accepts browser drops and reads their drag data, which metadata cannot',
    kind: 'dom-measure'
  },
  library: 'studio',
  component: 'StudioDropTarget',
  container: true,
  marker: 'attrs',
  examples: [{ fallback: 'shadcn:button', className: 'rounded-md border px-2', testId: 'drop' }],
  props: { fallback: 'string', className: 'string', testId: 'string' },
  events: ['drop', 'press', 'hoverStart', 'hoverEnd'],
  eventPayloads: {
    drop: { type: 'string' },
    press: 'studio-action',
    hoverStart: 'studio-action',
    hoverEnd: 'studio-action'
  }
})

/** Part id of a drop: the first drag type holding one, else `fallback`, else empty. */
function droppedPartId(event: IDropEvent, fallback: string | undefined): string {
  // Bounded: PART_DROP_TYPES is a 3-entry `as const` list.
  for (const type of PART_DROP_TYPES) {
    /** Text the drag carries under this type. */
    const value = event.dataTransfer.getData(type)
    if (value !== '') return value
  }
  return fallback ?? ''
}

/** Allows the drop under a drag and marks the element. */
function onDragOver(event: IDropEvent): void {
  event.preventDefault()
  event.stopPropagation()
  event.currentTarget.setAttribute(DROP_OVER_ATTR, 'true')
}

/** Clears the drop-over mark when the drag leaves the element. */
function onDragLeave(event: IDropEvent): void {
  event.currentTarget.removeAttribute(DROP_OVER_ATTR)
}

/** Takes a drop: clears the mark and reports the part id, if there is one. */
function onDropEvent(event: IDropEvent, props: IStudioDropTargetProps): void {
  event.preventDefault()
  event.stopPropagation()
  event.currentTarget.removeAttribute(DROP_OVER_ATTR)
  /** Dropped part id. */
  const partId = droppedPartId(event, props.fallback)
  if (partId !== '') props.onDrop?.(partId)
}

/** Element accepting part drops and reporting press and pointer enter and leave. */
export function StudioDropTarget(props: IStudioDropTargetProps) {
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className={props.className}
      data-testid={props.testId}
      onDragOver={(event: IDropEvent) => onDragOver(event)}
      onDragLeave={(event: IDropEvent) => onDragLeave(event)}
      onDrop={(event: IDropEvent) => onDropEvent(event, props)}
      onClick={() => props.onPress?.()}
      onMouseEnter={() => props.onHoverStart?.()}
      onMouseLeave={() => props.onHoverEnd?.()}
    >
      {props.children}
    </div>
  )
}
