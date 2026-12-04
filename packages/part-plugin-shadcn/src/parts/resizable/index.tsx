/**
 * Shadcn resizable part (`shadcn:resizable`): a two-panel split group. Metadata composes a
 * `shadcn:resizable-panel` on the `start` side, a `shadcn:resizable-handle` and a panel on the
 * `end` side. Dragging the handle or pressing arrow keys on it resizes the start panel within the
 * bounds and reports the new size in percent on `resize`.
 */
import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import {
  clampPercent,
  pointerPercent,
  ResizableScope,
  type IResizableDirection,
  type IResizableScope
} from '../../resizable-scope.ts'

/** Props accepted by `ShadcnResizable`. */
type IShadcnResizableProps = {
  readonly direction?: IResizableDirection
  readonly defaultSize?: number
  readonly minSize?: number
  readonly maxSize?: number
  readonly testId?: string
  readonly children?: ReactNode
  readonly onResize?: (sizePercent: number) => void
} & IRootProps

export default definePart({
  escape: {
    reason: 'measures the group to turn a pointer drag into a panel size',
    kind: 'dom-measure',
    transient: ['size']
  },
  library: 'shadcn',
  component: 'ShadcnResizable',
  container: true,
  props: {
    direction: { type: 'string', options: ['horizontal', 'vertical'] },
    defaultSize: 'number',
    minSize: 'number',
    maxSize: 'number',
    className: 'string',
    testId: 'string'
  },
  events: ['resize'],
  eventPayloads: { resize: { type: 'number' } },
  editor: {
    category: 'layout',
    title: { zh: '可调分栏', en: 'Resizable' },
    label: 'Resizable',
    description: {
      zh: '两栏分栏，拖动或用方向键调整比例',
      en: 'Two-panel split resized by dragging its handle or with arrow keys.'
    },
    examples: [
      {
        direction: 'horizontal',
        defaultSize: 50,
        minSize: 15,
        maxSize: 85,
        className: 'h-24',
        testId: 'shadcn-resizable'
      }
    ],
    dropConstraints: {
      accepts: ['shadcn:resizable-panel', 'shadcn:resizable-handle'],
      maxChildren: 3
    }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Sets and reports `next` as the start panel size. */
function applySize(props: IShadcnResizableProps, setSize: (size: number) => void, next: number) {
  setSize(next)
  props.onResize?.(next)
}

/** Split group holding the start panel size while it is dragged or stepped. */
export function ShadcnResizable(props: IShadcnResizableProps) {
  /** Split direction. */
  const direction = props.direction ?? 'horizontal'
  /** Smallest start panel size in percent. */
  const min = props.minSize ?? 15
  /** Largest start panel size in percent. */
  const max = props.maxSize ?? 85
  /** Start panel size in percent; UI-only, reported on every change. */
  const [size, setSize] = useState(() => clampPercent(props.defaultSize ?? 50, min, max))
  /** True while a drag that started on the handle is in progress. */
  const dragging = useRef(false)
  /** Scope for the panels and handle; rebuilt when the size, bounds or a listener changes. */
  const scope = useMemo<IResizableScope>(
    () => ({
      direction,
      size,
      min,
      max,
      startDrag: () => {
        dragging.current = true
      },
      stepBy: (delta) => applySize(props, setSize, clampPercent(size + delta, min, max))
    }),
    [direction, size, min, max, props.onResize]
  )
  return (
    <ResizableScope.Provider value={scope}>
      <div
        data-slot="resizable-panel-group"
        data-direction={direction}
        className={`flex min-h-24 w-full flex-row overflow-hidden rounded-lg border data-[direction=vertical]:flex-col ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
        onPointerMove={(event: PointerEvent<HTMLDivElement>) => {
          if (!dragging.current) return
          const rect = event.currentTarget.getBoundingClientRect()
          const raw = pointerPercent(direction, rect, event.clientX, event.clientY)
          applySize(props, setSize, clampPercent(raw, min, max))
        }}
        onPointerUp={() => {
          dragging.current = false
        }}
      >
        {props.children}
      </div>
    </ResizableScope.Provider>
  )
}
