/**
 * Drag source leaf (`studio:drag-source`): a draggable element around the nodes metadata composes
 * inside it. Starting a drag writes the payload into the browser drag data under every part drag
 * type the canvas drop target reads, allows a copy, and reports the payload.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StudioDragSource`. */
export type IStudioDragSourceProps = {
  /** Text written into the drag data, usually a part id. */
  readonly payload?: string
  readonly className?: string
  readonly testId?: string
  readonly children?: ReactNode
  /** Called with the payload when a drag starts. */
  readonly onDragStart?: (payload: string) => void
  readonly onDragEnd?: () => void
} & IRootProps

/** Drag data surface the leaf writes; the DOM `DataTransfer` in a browser. */
type IPartDragData = {
  setData(type: string, value: string): void
  effectAllowed: string
}

/**
 * Drag data types a part drag carries, in write order. `text/part` and `application/x-part-id` are
 * read by the canvas drop target; `text/plain` lets other drop targets see the part id.
 */
const PART_DRAG_TYPES = ['text/part', 'application/x-part-id', 'text/plain'] as const

export default definePart({
  escape: {
    reason: 'writes the browser drag data of a drag start, which metadata cannot',
    kind: 'dom-measure'
  },
  library: 'studio',
  component: 'StudioDragSource',
  container: true,
  marker: 'attrs',
  examples: [{ payload: 'shadcn:button', className: 'rounded-md border px-2', testId: 'drag' }],
  props: { payload: 'string', className: 'string', testId: 'string' },
  events: ['dragStart', 'dragEnd'],
  eventPayloads: { dragStart: { type: 'string' }, dragEnd: 'studio-action' }
})

/** Writes `payload` under every part drag type of `data` and allows a copy drop. */
function writePartDrag(data: IPartDragData, payload: string): void {
  // Bounded: PART_DRAG_TYPES is a 3-entry `as const` list.
  for (const type of PART_DRAG_TYPES) data.setData(type, payload)
  data.effectAllowed = 'copy'
}

/** Draggable element that writes `payload` into the drag data and reports drag start and end. */
export function StudioDragSource(props: IStudioDragSourceProps) {
  /** Text the drag carries. */
  const payload = props.payload ?? ''
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className={props.className}
      draggable
      data-testid={props.testId}
      onDragStart={(event: { readonly dataTransfer: IPartDragData }) => {
        writePartDrag(event.dataTransfer, payload)
        props.onDragStart?.(payload)
      }}
      onDragEnd={() => props.onDragEnd?.()}
    >
      {props.children}
    </div>
  )
}
