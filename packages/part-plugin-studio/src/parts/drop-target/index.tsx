/**
 * Drop target leaf (`studio:drop-target`): an element around the nodes metadata composes inside it
 * that accepts part drops. A drag over it allows the drop and marks the element with
 * `data-drop-over`, so metadata classes can style it; leaving or dropping clears the mark. A drop
 * reports the part id read from the browser drag data, or the `fallback` id when the drag carries
 * none. Press and pointer enter and leave are reported too, so a tree row needs no other wrapper. A
 * target that `accept`s one drag type takes only drags of that type and reports their data as is.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StudioDropTarget`. */
export type IStudioDropTargetProps = {
  /** Part id reported when a drop carries none, usually the part being dragged from the palette. */
  readonly fallback?: string
  readonly className?: string
  readonly testId?: string
  /** Only drag data type the target takes, such as a step reorder; unset takes part drops. */
  readonly accept?: string
  readonly children?: ReactNode
  /** Called with the dropped part id, or the data of an accepted drag type. */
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
  readonly dataTransfer: { readonly types: readonly string[]; getData(type: string): string }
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
  examples: [
    { fallback: 'shadcn:button', className: 'rounded-md border px-2', testId: 'drop' },
    { accept: 'application/x-part-step' }
  ],
  props: { fallback: 'string', className: 'string', testId: 'string', accept: 'string' },
  events: ['drop', 'press', 'hoverStart', 'hoverEnd'],
  eventPayloads: {
    drop: { type: 'string' },
    press: 'studio-action',
    hoverStart: 'studio-action',
    hoverEnd: 'studio-action'
  }
})

/** Reported data of a drop: the accepted type's data, else the part id. */
function droppedData(event: IDropEvent, props: IStudioDropTargetProps): string {
  if (props.accept !== undefined) return event.dataTransfer.getData(props.accept)
  return droppedPartId(event, props.fallback)
}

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

/** Allows the drop under a drag the target takes and marks the element. */
function onDragOver(event: IDropEvent, accept: string | undefined): void {
  if (accept !== undefined && !event.dataTransfer.types.includes(accept)) return
  event.preventDefault()
  event.stopPropagation()
  event.currentTarget.setAttribute(DROP_OVER_ATTR, 'true')
}

/** Clears the drop-over mark when the drag leaves the element. */
function onDragLeave(event: IDropEvent): void {
  event.currentTarget.removeAttribute(DROP_OVER_ATTR)
}

/**
 * Takes a drop: clears the mark and reports the dropped data, if there is one. A drop of a type an
 * `accept` target does not take is left to the elements around it.
 */
function onDropEvent(event: IDropEvent, props: IStudioDropTargetProps): void {
  event.currentTarget.removeAttribute(DROP_OVER_ATTR)
  /** Dropped data. */
  const data = droppedData(event, props)
  if (props.accept !== undefined && data === '') return
  event.preventDefault()
  event.stopPropagation()
  if (data !== '') props.onDrop?.(data)
}

/** Element accepting part drops and reporting press and pointer enter and leave. */
export function StudioDropTarget(props: IStudioDropTargetProps) {
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className={props.className}
      data-testid={props.testId}
      onDragOver={(event: IDropEvent) => onDragOver(event, props.accept)}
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
