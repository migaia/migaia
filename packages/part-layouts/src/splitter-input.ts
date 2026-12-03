/**
 * Pointer and keyboard input of `layout:splitter`: drag sessions and arrow-key steps that resize a
 * region through its `LayoutController` (which clamps and persists the size).
 */
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MutableRefObject,
  PointerEvent as ReactPointerEvent
} from 'react'
import { SplitterDragSession, type ISplitterResizeHandler } from './drag.ts'
import {
  DEFAULT_MAX_SIDEBAR_WIDTH,
  DEFAULT_MIN_SIDEBAR_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  LayoutRegionId,
  type ILayoutSnapshot,
  type LayoutController
} from './runtime.ts'

/** Resize bounds, current width and visibility a splitter shows for its target region. */
export type ISplitterBounds = {
  readonly minWidth: number
  readonly maxWidth: number
  readonly currentWidth: number
  /** True when the target sidebar is hidden inline (collapsed or in drawer mode). */
  readonly isHidden: boolean
}

/** Reads the bounds of region `regionId` from the layout `snapshot` (defaults when detached). */
export function readSplitterBounds(
  snapshot: ILayoutSnapshot | undefined,
  regionId: string
): ISplitterBounds {
  /** True when the target is the sidebar, whose width the snapshot keeps apart. */
  const isSidebar = regionId === LayoutRegionId.sidebar
  return {
    minWidth: snapshot?.minSidebarWidth ?? DEFAULT_MIN_SIDEBAR_WIDTH,
    maxWidth: snapshot?.maxSidebarWidth ?? DEFAULT_MAX_SIDEBAR_WIDTH,
    currentWidth: isSidebar
      ? (snapshot?.sidebarWidth ?? DEFAULT_SIDEBAR_WIDTH)
      : (snapshot?.sizes[regionId] ?? DEFAULT_SIDEBAR_WIDTH),
    isHidden:
      isSidebar &&
      snapshot !== undefined &&
      (snapshot.drawerMode ||
        snapshot.drawerOpen ||
        snapshot.collapsed[LayoutRegionId.sidebar] === true)
  }
}

/** Default pixel delta applied on `ArrowLeft` / `ArrowRight` keyboard resize. */
export const DEFAULT_KEYBOARD_STEP = 20

/** Disposes any active `SplitterDragSession` stored in `dragRef`. */
function disposeActiveDrag(dragRef: MutableRefObject<SplitterDragSession | null>): void {
  if (dragRef.current !== null) {
    dragRef.current.dispose()
    dragRef.current = null
  }
}

/** Returns an unmount cleanup disposer for `dragRef` without nesting callbacks in `useEffect`. */
export function createDragCleanup(
  dragRef: MutableRefObject<SplitterDragSession | null>
): () => void {
  return () => disposeActiveDrag(dragRef)
}

/**
 * Handles keyboard resize steps (`ArrowLeft`, `ArrowRight`, `Home`, `End`) on the splitter
 * separator.
 */
export function handleSplitterKeyDown(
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
export function startSplitterDrag(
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
