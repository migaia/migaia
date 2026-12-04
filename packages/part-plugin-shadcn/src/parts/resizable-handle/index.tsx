/**
 * Shadcn resizable handle part (`shadcn:resizable-handle`): the separator between the panels of the
 * enclosing `shadcn:resizable`. A press on it starts a drag, and arrow keys step the size by 5%.
 * `withHandle` shows a grip on the bar.
 */
import { useContext } from 'react'
import { GripVertical } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { arrowStep, ResizableScope } from '../../resizable-scope.ts'

/** Props accepted by `ShadcnResizableHandle`. */
type IShadcnResizableHandleProps = {
  readonly withHandle?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnResizableHandle',
  props: { withHandle: 'boolean', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:resizable' }] },
    category: 'layout',
    title: { zh: '分栏手柄', en: 'Resizable handle' },
    label: 'Resizable handle',
    description: {
      zh: '两栏之间的分隔条，可拖动或用方向键调整',
      en: 'Separator between the panels, dragged or stepped with arrow keys.'
    },
    examples: [{ withHandle: true, className: 'bg-muted', testId: 'shadcn-resizable-handle' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Focusable separator bar with an optional grip. */
export function ShadcnResizableHandle(props: IShadcnResizableHandleProps) {
  /** Enclosing group. */
  const scope = useContext(ResizableScope)
  return (
    <div
      role="separator"
      tabIndex={0}
      data-slot="resizable-handle"
      data-direction={scope.direction}
      aria-orientation={scope.direction}
      aria-valuenow={scope.size}
      aria-valuemin={scope.min}
      aria-valuemax={scope.max}
      className={`relative flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-border hover:bg-ring/50 data-[direction=vertical]:h-1.5 data-[direction=vertical]:w-full data-[direction=vertical]:cursor-row-resize ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onPointerDown={(event) => {
        scope.startDrag()
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onKeyDown={(event) => {
        const delta = arrowStep(event.key)
        if (delta === 0) return
        event.preventDefault()
        scope.stepBy(delta)
      }}
    >
      <span hidden={props.withHandle === false} className="contents">
        <GripVertical aria-hidden className="size-3 text-muted-foreground" />
      </span>
    </div>
  )
}
