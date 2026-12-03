/**
 * Accessible workspace splitter part (`layout:splitter`): Exposes `role="separator"` with
 * `aria-orientation="vertical"` and `aria-valuenow`, supporting both pointer drag and
 * `ArrowLeft`/`ArrowRight` (20px step) keyboard resizing persisted through the owning
 * `LayoutController`.
 */
import {
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  SplitterDragSession,
  type ISplitterResizeDetail,
  type ISplitterResizeHandler
} from '../../drag.ts'
import {
  DEFAULT_MAX_SIDEBAR_WIDTH,
  DEFAULT_MIN_SIDEBAR_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  LayoutRegionId,
  useLayoutSnapshot,
  useOptionalLayoutController,
  type LayoutController
} from '../../runtime.ts'

/** Default pixel delta applied on `ArrowLeft` / `ArrowRight` keyboard resize. */
const DEFAULT_KEYBOARD_STEP = 20

/** Props accepted by `LayoutSplitter`. */
export type ILayoutSplitterProps = {
  readonly regionId?: string
  readonly step?: number
  readonly label?: string
  readonly testId?: string
  readonly onResize?: ISplitterResizeHandler
} & IRootProps

/** Disposes any active `SplitterDragSession` stored in `dragRef`. */
function disposeActiveDrag(dragRef: MutableRefObject<SplitterDragSession | null>): void {
  if (dragRef.current !== null) {
    dragRef.current.dispose()
    dragRef.current = null
  }
}

/** Returns an unmount cleanup disposer for `dragRef` without nesting callbacks in `useEffect`. */
function createDragCleanup(dragRef: MutableRefObject<SplitterDragSession | null>): () => void {
  return () => disposeActiveDrag(dragRef)
}

/**
 * Handles keyboard resize steps (`ArrowLeft`, `ArrowRight`, `Home`, `End`) on the splitter
 * separator.
 */
function handleSplitterKeyDown(
  event: ReactKeyboardEvent<HTMLDivElement>,
  controller: LayoutController | undefined,
  regionId: string,
  step: number,
  minWidth: number,
  maxWidth: number,
  onResize: ISplitterResizeHandler | undefined
): void {
  if (controller === undefined) return
  /** Current pixel width before applying the keyboard step. */
  const current = controller.getSize(regionId)
  /** Candidate next width, or `undefined` when key is unrelated. */
  let nextCandidate: number | undefined
  if (event.key === 'ArrowRight') nextCandidate = current + step
  else if (event.key === 'ArrowLeft') nextCandidate = current - step
  else if (event.key === 'Home') nextCandidate = minWidth
  else if (event.key === 'End') nextCandidate = maxWidth
  if (nextCandidate === undefined) return
  event.preventDefault()
  /** Clamped and persisted width applied to `controller`. */
  const nextWidth = controller.setSize(regionId, nextCandidate)
  onResize?.({ regionId, width: nextWidth })
}

/** Starts a pointer drag session when the primary mouse/touch pointer presses down on the splitter. */
function startSplitterDrag(
  event: ReactPointerEvent<HTMLDivElement>,
  controller: LayoutController | undefined,
  regionId: string,
  dragRef: MutableRefObject<SplitterDragSession | null>,
  onResize: ISplitterResizeHandler | undefined
): void {
  if (controller === undefined || event.button !== 0) return
  event.preventDefault()
  disposeActiveDrag(dragRef)
  dragRef.current = new SplitterDragSession({
    axis: 'x',
    startCoord: event.clientX,
    startSize: controller.getSize(regionId),
    pointerId: event.pointerId,
    captureTarget: event.currentTarget,
    onSize: (size) => applySplitterSize(controller, regionId, size, onResize)
  })
}

/** Applies a dragged width through `controller` (which clamps and persists it) and reports it. */
function applySplitterSize(
  controller: LayoutController,
  regionId: string,
  size: number,
  onResize: ISplitterResizeHandler | undefined
): void {
  /** Clamped and persisted width applied to the target region. */
  const width = controller.setSize(regionId, size)
  onResize?.({ regionId, width })
}

export default definePart({
  examples: [
    { regionId: 'sidebar', step: 20, label: { zh: '调整侧栏宽度', en: 'Resize sidebar' } }
  ],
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

  /** Current minimum resize bound in pixels. */
  const minWidth = snapshot?.minSidebarWidth ?? DEFAULT_MIN_SIDEBAR_WIDTH
  /** Current maximum resize bound in pixels. */
  const maxWidth = snapshot?.maxSidebarWidth ?? DEFAULT_MAX_SIDEBAR_WIDTH
  /** Current persisted/live pixel width of the target region. */
  const currentWidth =
    regionId === LayoutRegionId.sidebar
      ? (snapshot?.sidebarWidth ?? DEFAULT_SIDEBAR_WIDTH)
      : (snapshot?.sizes[regionId] ?? DEFAULT_SIDEBAR_WIDTH)
  /** True when the target sidebar is hidden inline (collapsed or closed in drawer mode). */
  const isHidden =
    regionId === LayoutRegionId.sidebar &&
    snapshot !== undefined &&
    (snapshot.drawerMode ||
      snapshot.drawerOpen ||
      snapshot.collapsed[LayoutRegionId.sidebar] === true)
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
      aria-label={props.label ?? `Resize ${regionId}`}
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
