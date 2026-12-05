/**
 * Drag geometry of the layout board: regions are moved and resized by handles; a release snaps to
 * whole cells with the same grid geometry as the generated CSS (columns, row height, gap), and the
 * grid engine pushes the other regions out of the way, so regions never overlap.
 */
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { snapToCell, type ILayoutCell } from '../canvas/layout-grid.ts'
import { changedCells, engineOf } from './layout-model.ts'
import type { studioMessages } from './messages.ts'

/** Handle a drag starts from: moving the region or resizing one of its edges. */
export const RegionHandle = {
  move: 'move',
  e: 'e',
  s: 's',
  se: 'se'
} as const

export type RegionHandle = keyof typeof RegionHandle

/** Grid geometry of the board in px. */
export type IBoardGeometry = {
  readonly columns: number
  readonly gap: number
  readonly rowHeight: number
}

/** One region tile on the board, labelled by the editor. */
export type IBoardRegion = {
  readonly id: string
  /** Region label, or its position when it has none. */
  readonly title: string
  /** Region id, with the primary-region mark when it holds the page content. */
  readonly caption: string
  readonly cell: ILayoutCell
}

/** Drag in progress: the region, the handle and where the pointer grabbed the region. */
export type IBoardDrag = {
  readonly id: string
  readonly handle: RegionHandle
  readonly pointerId: number
  /** Pointer offset inside the region at pointer down, in px. */
  readonly grabX: number
  readonly grabY: number
}

/**
 * Cell a drag ends in, from the pointer position relative to the board. Moving keeps the grab
 * offset; resizing rounds the dragged edge to the nearest track line.
 */
export function dragTargetCell(
  drag: IBoardDrag,
  cell: ILayoutCell,
  point: { readonly x: number; readonly y: number },
  width: number,
  geometry: IBoardGeometry
): ILayoutCell {
  /** Distance between two column starts. */
  const pitchX = (width - geometry.gap * (geometry.columns - 1)) / geometry.columns + geometry.gap
  /** Distance between two row starts. */
  const pitchY = geometry.rowHeight + geometry.gap
  if (drag.handle === RegionHandle.move) {
    /** Snapped top-left cell of the moved region. */
    const start = snapToCell(
      { x: point.x - drag.grabX, y: point.y - drag.grabY },
      { width, ...geometry }
    )
    return { ...cell, colStart: start.colStart, rowStart: start.rowStart }
  }
  /** True when the drag moves the right edge. */
  const east = drag.handle !== RegionHandle.s
  /** True when the drag moves the bottom edge. */
  const south = drag.handle !== RegionHandle.e
  return {
    ...cell,
    colSpan: east ? dragSpan(point.x, cell.colStart, pitchX, geometry.gap) : cell.colSpan,
    rowSpan: south ? dragSpan(point.y, cell.rowStart, pitchY, geometry.gap) : cell.rowSpan
  }
}

/**
 * Span of a dragged edge along one axis: from the region start line to the track the pointer is
 * nearest.
 */
function dragSpan(at: number, start: number, pitch: number, gap: number): number {
  return Math.max(1, Math.round((at - (start - 1) * pitch + gap) / pitch))
}

/** Drag a pointer down on a handle starts: the region and where it was grabbed. */
export function dragAt(
  event: ReactPointerEvent<HTMLElement>,
  id: string,
  handle: RegionHandle
): IBoardDrag {
  event.stopPropagation()
  event.currentTarget.setPointerCapture(event.pointerId)
  /** Region element the handle belongs to. */
  const region = event.currentTarget.parentElement?.getBoundingClientRect()
  return {
    id,
    handle,
    pointerId: event.pointerId,
    grabX: region === undefined ? 0 : event.clientX - region.left,
    grabY: region === undefined ? 0 : event.clientY - region.top
  }
}

/** Snapped target cell of a drag at the pointer, or `undefined` before the board is laid out. */
export function targetOf(
  drag: IBoardDrag,
  event: ReactPointerEvent<HTMLElement>,
  board: HTMLElement | null,
  cell: ILayoutCell,
  geometry: IBoardGeometry
): ILayoutCell | undefined {
  /** Board box in viewport px. */
  const box = board?.getBoundingClientRect()
  if (box === undefined || box.width === 0) return undefined
  /** Pointer relative to the board. */
  const point = { x: event.clientX - box.left, y: event.clientY - box.top }
  return dragTargetCell(drag, cell, point, box.width, geometry)
}

/** Applies the drag result through the grid engine and returns every changed cell. */
export function applyDrag(
  regions: readonly IBoardRegion[],
  columns: number,
  drag: IBoardDrag,
  target: ILayoutCell
): Record<string, ILayoutCell> {
  /** Engine over the regions as shown. */
  const engine = engineOf(columns, regions)
  if (drag.handle === RegionHandle.move) engine.move(drag.id, target.colStart, target.rowStart)
  else engine.resize(drag.id, target.colSpan, target.rowSpan)
  return changedCells(regions, engine)
}

/** Accessible name of a handle. */
export function handleLabel(
  handle: RegionHandle,
  t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (handle === RegionHandle.move) return t.regionMove
  if (handle === RegionHandle.e) return t.regionResizeE
  if (handle === RegionHandle.s) return t.regionResizeS
  return t.regionResizeSe
}

/** Shared look of every handle. */
const HANDLE_BASE =
  'absolute z-10 touch-none rounded-sm bg-primary/70 opacity-60 group-hover:opacity-100'

/** Position and cursor classes of each handle inside its region. */
export const HANDLE_CLASS: Readonly<Record<RegionHandle, string>> = {
  move: `${HANDLE_BASE} left-1 top-1 h-4 w-4 cursor-move`,
  e: `${HANDLE_BASE} right-0 top-1/2 h-6 w-1.5 -translate-y-1/2 cursor-ew-resize`,
  s: `${HANDLE_BASE} bottom-0 left-1/2 h-1.5 w-6 -translate-x-1/2 cursor-ns-resize`,
  se: `${HANDLE_BASE} bottom-0 right-0 h-2.5 w-2.5 cursor-nwse-resize`
}

/** Grid placement style of a cell. */
export function cellStyle(cell: ILayoutCell): { gridColumn: string; gridRow: string } {
  return {
    gridColumn: `${cell.colStart} / span ${cell.colSpan}`,
    gridRow: `${cell.rowStart} / span ${cell.rowSpan}`
  }
}

/** Cells a board drag changed, reported as one designer action. */
export type IBoardCellsAction = {
  readonly type: 'cells'
  readonly cells: Readonly<Record<string, ILayoutCell>>
}

/** Board state and sinks a drag works on, shared by every region handle. */
export type IBoardSession = {
  readonly regions: readonly IBoardRegion[]
  readonly geometry: IBoardGeometry
  readonly drag: IBoardDrag | undefined
  readonly setDrag: (drag: IBoardDrag | undefined) => void
  /** Shows the snapped cell under the pointer as an outline; `undefined` hides it. */
  readonly setGhost: (ghost: ILayoutCell | undefined) => void
  readonly boardRef: RefObject<HTMLDivElement | null>
  readonly onSelect: ((detail: { readonly id: string }) => void) | undefined
  readonly onCells: ((action: IBoardCellsAction) => void) | undefined
}

/** Shows the snapped target cell under the pointer while this pointer drags `region`. */
export function moveDrag(
  session: IBoardSession,
  region: IBoardRegion,
  event: ReactPointerEvent<HTMLElement>
): void {
  const { drag, boardRef, geometry } = session
  if (drag === undefined || drag.pointerId !== event.pointerId) return
  session.setGhost(targetOf(drag, event, boardRef.current, region.cell, geometry))
}

/** Drops the drag and its outline, as when the browser cancels the pointer. */
export function cancelDrag(session: IBoardSession): void {
  session.setDrag(undefined)
  session.setGhost(undefined)
}

/** Ends this pointer's drag: selects the region and reports the cells the drag changed. */
export function endDrag(
  session: IBoardSession,
  region: IBoardRegion,
  event: ReactPointerEvent<HTMLElement>
): void {
  const { drag, boardRef, geometry } = session
  if (drag === undefined || drag.pointerId !== event.pointerId) return
  cancelDrag(session)
  session.onSelect?.({ id: region.id })
  /** Cell the drag ends in. */
  const target = targetOf(drag, event, boardRef.current, region.cell, geometry)
  /** Cells the drag changed; empty for a click on the handle. */
  const cells =
    target === undefined ? {} : applyDrag(session.regions, geometry.columns, drag, target)
  if (Object.keys(cells).length > 0) session.onCells?.({ type: 'cells', cells })
}
