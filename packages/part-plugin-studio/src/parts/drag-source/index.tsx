/**
 * Drag source leaf (`studio:drag-source`): a draggable element showing its label. It owns no nodes,
 * so an agent addressing a drag edits the source itself. Starting a drag writes the payload into
 * the browser drag data under every part drag type the canvas drop target reads, allows a copy, and
 * reports the payload. A source with its own `dragType` writes the payload under that type alone
 * and allows a move, so part drop targets never read it; a disabled source does not drag.
 */
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StudioDragSource`. */
export type IStudioDragSourceProps = {
  /** Text written into the drag data, usually a part id. */
  readonly payload?: string
  /** Text shown on the source. */
  readonly label?: string
  readonly className?: string
  readonly testId?: string
  /** Drag data type of a drag that is not a part drag, such as a step reorder. */
  readonly dragType?: string
  /** True while the element must not drag, such as in a read-only project. */
  readonly disabled?: boolean
  /** Called with the payload when a drag starts. */
  readonly onDragStart?: (payload: string) => void
  readonly onDragEnd?: () => void
} & IRootProps

/** Drag start surface the leaf reads; the DOM `DragEvent` in a browser. */
type IDragStartEvent = {
  readonly dataTransfer: IPartDragData
  preventDefault(): void
}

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
  marker: 'attrs',
  examples: [
    {
      payload: 'shadcn:button',
      label: 'Button',
      className: 'rounded-md border px-2',
      testId: 'drag'
    },
    { payload: 'press:steps|0', dragType: 'application/x-part-step', disabled: false }
  ],
  props: {
    payload: 'string',
    label: 'string',
    className: 'string',
    testId: 'string',
    dragType: 'string',
    disabled: 'boolean'
  },
  events: ['dragStart', 'dragEnd'],
  eventPayloads: { dragStart: { type: 'string' }, dragEnd: 'studio-action' }
})

/** Writes `payload` under every part drag type of `data` and allows a copy drop. */
function writePartDrag(data: IPartDragData, payload: string): void {
  // Bounded: PART_DRAG_TYPES is a 3-entry `as const` list.
  for (const type of PART_DRAG_TYPES) data.setData(type, payload)
  data.effectAllowed = 'copy'
}

/**
 * Starts a drag of `props`: cancels it while disabled, else writes the payload (under the source's
 * own drag type, or every part drag type) and reports it.
 */
function startDrag(event: IDragStartEvent, props: IStudioDragSourceProps): void {
  if (props.disabled === true) {
    event.preventDefault()
    return
  }
  /** Text the drag carries. */
  const payload = props.payload ?? ''
  if (props.dragType === undefined) writePartDrag(event.dataTransfer, payload)
  else {
    event.dataTransfer.setData(props.dragType, payload)
    event.dataTransfer.effectAllowed = 'move'
  }
  props.onDragStart?.(payload)
}

/**
 * Draggable element showing `label` that writes `payload` into the drag data and reports drag start
 * and end.
 */
export function StudioDragSource(props: IStudioDragSourceProps) {
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className={props.className}
      draggable={props.disabled !== true}
      data-testid={props.testId}
      onDragStart={(event: IDragStartEvent) => startDrag(event, props)}
      onDragEnd={() => props.onDragEnd?.()}
    >
      {props.label}
    </div>
  )
}
