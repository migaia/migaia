/**
 * Shared shadcn Resizable split container part (`shadcn:resizable`) with pointer and keyboard
 * resize handle.
 */
import { Children, useRef, useState, type ReactNode } from 'react'
import { GripVertical } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnResizable`. */
type IShadcnResizableProps = {
  readonly direction?: 'horizontal' | 'vertical'
  readonly defaultSize?: number
  readonly minSize?: number
  readonly maxSize?: number
  readonly withHandle?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onResize?: (sizePercent: number) => void
} & IRootProps

/** Clamps a resize percentage within `[min, max]`. */
function clampPercent(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

export default definePart({
  escape: { reason: 'resizes two panels by pointer drag and keyboard', kind: 'dom-measure' },
  library: 'shadcn',
  component: 'ShadcnResizable',
  container: true,
  props: {
    direction: { type: 'string', options: ['horizontal', 'vertical'] },
    defaultSize: 'number',
    minSize: 'number',
    maxSize: 'number',
    withHandle: 'boolean',
    testId: 'string'
  },
  events: ['resize'],
  eventPayloads: { resize: { type: 'number' } },
  editor: {
    category: 'layout',
    title: { zh: '可调分栏', en: 'Resizable' },
    label: 'Resizable',
    description: {
      zh: '支持拖拽调整比例的分栏容器',
      en: 'Two-pane resizable split container with draggable and keyboard-accessible separator.'
    },
    examples: [
      { direction: 'horizontal', defaultSize: 50, withHandle: true },
      { minSize: 1, maxSize: 1, testId: 'shadcn-resizable' }
    ],
    preview: {
      size: { className: 'h-24 w-56' },
      children: [
        {
          tag: 'div',
          className:
            'flex h-full items-center justify-center bg-muted/40 p-2 text-xs text-muted-foreground',
          text: { zh: '左侧面板', en: 'Left pane' }
        },
        {
          tag: 'div',
          className:
            'flex h-full items-center justify-center bg-card p-2 text-xs text-muted-foreground',
          text: { zh: '右侧面板', en: 'Right pane' }
        }
      ]
    },
    dropConstraints: { accepts: ['*'], maxChildren: 2 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn two-pane Resizable container emitting percentage size updates on `resize`. */
export function ShadcnResizable(props: IShadcnResizableProps) {
  /** Split orientation defaulting to horizontal. */
  const direction = props.direction ?? 'horizontal'
  /** Minimum first-pane percentage. */
  const minSize = props.minSize ?? 15
  /** Maximum first-pane percentage. */
  const maxSize = props.maxSize ?? 85
  /** Current first-pane percentage size. */
  const [size, setSize] = useState(() => clampPercent(props.defaultSize ?? 50, minSize, maxSize))
  /** Drag active flag for pointer capture. */
  const dragging = useRef(false)
  /** Root container element used to measure relative pointer coordinates. */
  const containerRef = useRef<HTMLDivElement | null>(null)
  /** Child panes normalized to an array. */
  const panes = Children.toArray(props.children)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <div
      ref={containerRef}
      data-slot="resizable-panel-group"
      data-direction={direction}
      className={`flex min-h-24 w-full overflow-hidden rounded-lg border ${direction === 'vertical' ? 'flex-col' : 'flex-row'} ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onPointerMove={(e) => {
        if (!dragging.current || !containerRef.current) return
        const rect = containerRef.current.getBoundingClientRect()
        const raw =
          direction === 'vertical'
            ? ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
            : ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
        const next = clampPercent(raw, minSize, maxSize)
        setSize(next)
        props.onResize?.(next)
      }}
      onPointerUp={() => {
        dragging.current = false
      }}
    >
      <div style={{ flexBasis: `${size}%` }} className="min-h-0 min-w-0 shrink-0 overflow-auto">
        {panes[0] ?? null}
      </div>
      <div
        role="separator"
        tabIndex={0}
        aria-orientation={direction}
        aria-valuenow={size}
        aria-valuemin={minSize}
        aria-valuemax={maxSize}
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onKeyDown={(e) => {
          const delta =
            e.key === 'ArrowLeft' || e.key === 'ArrowUp'
              ? -5
              : e.key === 'ArrowRight' || e.key === 'ArrowDown'
                ? 5
                : 0
          if (delta === 0) return
          e.preventDefault()
          const next = clampPercent(size + delta, minSize, maxSize)
          setSize(next)
          props.onResize?.(next)
        }}
        className={`relative flex shrink-0 items-center justify-center bg-border hover:bg-ring/50 ${
          direction === 'vertical' ? 'h-1.5 w-full cursor-row-resize' : 'w-1.5 cursor-col-resize'
        }`}
      >
        {props.withHandle !== false ? (
          <GripVertical className="size-3 text-muted-foreground" />
        ) : null}
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">{panes.slice(1)}</div>
    </div>
  )
}
