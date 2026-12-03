/**
 * Accessible workspace splitter part (`layout:splitter`): Exposes `role="separator"` with
 * `aria-orientation="vertical"` and `aria-valuenow`, supporting both pointer drag and
 * `ArrowLeft`/`ArrowRight` (20px step) keyboard resizing persisted through the owning
 * `LayoutController`.
 */
import { useEffect, useRef, type CSSProperties } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type {
  ISplitterResizeDetail,
  ISplitterResizeHandler,
  SplitterDragSession
} from '../../drag.ts'
import { LayoutRegionId, useLayoutSnapshot, useOptionalLayoutController } from '../../runtime.ts'
import {
  createDragCleanup,
  DEFAULT_KEYBOARD_STEP,
  handleSplitterKeyDown,
  readSplitterBounds,
  startSplitterDrag
} from '../../splitter-input.ts'

/** Props accepted by `LayoutSplitter`. */
export type ILayoutSplitterProps = {
  readonly regionId?: string
  readonly step?: number
  readonly label?: string
  readonly testId?: string
  readonly onResize?: ISplitterResizeHandler
} & IRootProps

export default definePart({
  examples: [
    {
      regionId: 'sidebar',
      step: 20,
      label: { zh: '调整侧栏宽度', en: 'Resize sidebar' },
      className: 'bg-border',
      testId: 'sidebar-splitter'
    }
  ],
  escape: { reason: 'pointer drag and keyboard resizing of a region', kind: 'dom-measure' },
  library: 'layout',
  component: 'LayoutSplitter',
  editor: {
    title: { zh: '分栏容器', en: 'Splitter' },
    description: { zh: '可拖拽调整宽度的分栏隔条', en: 'Resizable pane splitter' },
    category: { zh: '布局', en: 'Layout' },
    preview: {
      wrapper: 'div',
      wrapperClassName: 'flex h-28 w-56 overflow-hidden rounded border border-border',
      before: {
        tag: 'div',
        className:
          'flex flex-1 items-center justify-center bg-muted/40 p-2 text-xs text-muted-foreground',
        text: { zh: '左侧', en: 'Left' }
      },
      after: {
        tag: 'div',
        className:
          'flex flex-1 items-center justify-center bg-card p-2 text-xs text-muted-foreground',
        text: { zh: '右侧', en: 'Right' }
      }
    }
  },
  props: {
    regionId: 'string',
    step: 'number',
    label: 'string',
    className: 'string',
    testId: 'string'
  },
  events: ['resize']
})

/**
 * Accessible vertical resize splitter updating and persisting sidebar width via pointer drag or
 * arrow keys.
 */
export function LayoutSplitter(props: ILayoutSplitterProps) {
  /** Owning layout controller provided by `layout:shell-grid`. */
  const controller = useOptionalLayoutController()
  /** Live reactive layout snapshot when attached to a controller. */
  const snapshot = useLayoutSnapshot(controller)
  /** Target region identifier resized by this splitter (defaults to `'sidebar'`). */
  const regionId = props.regionId ?? LayoutRegionId.sidebar
  /** Keyboard step delta in pixels (defaults to 20px). */
  const step =
    props.step !== undefined && props.step > 0 ? Math.round(props.step) : DEFAULT_KEYBOARD_STEP
  /** Active pointer drag session reference cleaned up on unmount. */
  const dragRef = useRef<SplitterDragSession | null>(null)

  useEffect(() => createDragCleanup(dragRef), [])

  /** Bounds, current width and visibility of the target region. */
  const { minWidth, maxWidth, currentWidth, isHidden } = readSplitterBounds(snapshot, regionId)
  /** Inline flex order positioning the splitter between `sidebar` and `main`. */
  const mergedStyle: CSSProperties = {
    order: 2,
    flex: '0 0 8px',
    touchAction: 'none',
    ...props.style
  }
  /** Resize event callback narrowed for drag and keyboard helpers. */
  const onResize: ((detail: ISplitterResizeDetail) => void) | undefined = props.onResize

  return (
    <div
      {...(props.attrs as object)}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={props.label ?? regionId}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={currentWidth}
      data-testid={props.testId ?? 'layout-splitter'}
      data-region-target={regionId}
      data-width={currentWidth}
      hidden={isHidden}
      style={mergedStyle}
      onPointerDown={(event) => startSplitterDrag(event, controller, regionId, dragRef, onResize)}
      onKeyDown={(event) =>
        handleSplitterKeyDown(event, controller, regionId, step, minWidth, maxWidth, onResize)
      }
      className={`group flex w-2 cursor-col-resize select-none items-center justify-center bg-border/40 transition-colors hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none ${props.className ?? ''}`}
    >
      <span
        aria-hidden="true"
        className="h-8 w-0.5 rounded-full bg-muted-foreground/50 group-hover:bg-primary"
      />
    </div>
  )
}
