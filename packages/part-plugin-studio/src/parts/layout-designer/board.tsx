/**
 * Layout designer board: editor DOM (not the preview frame) that lays the regions out with the same
 * grid geometry as the generated CSS (columns, row height, gap). Regions are moved and resized by
 * handles; a release snaps to whole cells and the grid engine pushes the other regions out of the
 * way, so regions never overlap.
 */
import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type RefObject
} from 'react'
import { snapToCell, type ILayoutCell } from '../../canvas/layout-grid.ts'
import type { studioMessages } from '../../studio-helpers/messages.ts'
import { changedCells, engineOf, type ILayoutDesignerRegion } from './model.ts'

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

/** Drag in progress: the region, the handle and where the pointer grabbed the region. */
type IBoardDrag = {
  readonly id: string
  readonly handle: RegionHandle
  readonly pointerId: number
  /** Pointer offset inside the region at pointer down, in px. */
  readonly grabX: number
  readonly grabY: number
}

/** Props of `LayoutBoard`. */
export type ILayoutBoardProps = {
  readonly regions: readonly ILayoutDesignerRegion[]
  readonly geometry: IBoardGeometry
  readonly selectedId: string | undefined
  readonly readOnly: boolean
  readonly t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
  readonly onSelect: (id: string) => void
  readonly onCells: (cells: Record<string, ILayoutCell>) => void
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
  /** Width of one column track. */
  const columnWidth = (width - geometry.gap * (geometry.columns - 1)) / geometry.columns
  /** Distance between two column starts. */
  const pitchX = columnWidth + geometry.gap
  /** Distance between two row starts. */
  const pitchY = geometry.rowHeight + geometry.gap
  if (drag.handle === RegionHandle.move) {
    /** Snapped top-left cell of the moved region. */
    const start = snapToCell(
      { x: point.x - drag.grabX, y: point.y - drag.grabY },
      { width, columns: geometry.columns, gap: geometry.gap, rowHeight: geometry.rowHeight }
    )
    return { ...cell, colStart: start.colStart, rowStart: start.rowStart }
  }
  /** Left edge of the region in px. */
  const left = (cell.colStart - 1) * pitchX
  /** Top edge of the region in px. */
  const top = (cell.rowStart - 1) * pitchY
  /** True when the drag moves the right edge. */
  const east = drag.handle === RegionHandle.e || drag.handle === RegionHandle.se
  /** True when the drag moves the bottom edge. */
  const south = drag.handle === RegionHandle.s || drag.handle === RegionHandle.se
  return {
    ...cell,
    colSpan: east
      ? Math.max(1, Math.round((point.x - left + geometry.gap) / pitchX))
      : cell.colSpan,
    rowSpan: south ? Math.max(1, Math.round((point.y - top + geometry.gap) / pitchY)) : cell.rowSpan
  }
}

/** Drag state of a board, shared by its region tiles and their handles. */
type IBoardDragState = {
  readonly drag: IBoardDrag | undefined
  readonly setDrag: (drag: IBoardDrag | undefined) => void
  readonly setGhost: (ghost: ILayoutCell | undefined) => void
  readonly boardRef: RefObject<HTMLDivElement | null>
}

/** Board with the regions and their move/resize handles. */
export function LayoutBoard(props: ILayoutBoardProps): ReactElement {
  /** Board element, measured when a drag ends. */
  const boardRef = useRef<HTMLDivElement>(null)
  /** Drag in progress, if any. */
  const [drag, setDrag] = useState<IBoardDrag | undefined>(undefined)
  /** Snapped cell under the pointer while dragging, drawn as an outline. */
  const [ghost, setGhost] = useState<ILayoutCell | undefined>(undefined)
  /** Drag state handed to every region tile. */
  const dragState: IBoardDragState = { drag, setDrag, setGhost, boardRef }
  const { geometry, regions } = props
  return (
    <div
      ref={boardRef}
      data-testid="layout-board"
      className="relative min-h-40 w-full shrink-0 rounded-[6px] bg-muted/30 ring-1 ring-border"
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${geometry.columns}, minmax(0, 1fr))`,
        gridAutoRows: `${geometry.rowHeight}px`,
        gap: `${geometry.gap}px`
      }}
    >
      {regions.map((region, index) => (
        <RegionTile
          key={region.id}
          board={props}
          region={region}
          index={index}
          dragState={dragState}
        />
      ))}
      {ghost === undefined ? null : (
        <div
          aria-hidden="true"
          className="pointer-events-none rounded-[6px] border-2 border-dashed border-primary/70"
          style={{
            gridColumn: `${ghost.colStart} / span ${ghost.colSpan}`,
            gridRow: `${ghost.rowStart} / span ${ghost.rowSpan}`
          }}
        />
      )}
    </div>
  )
}

/** Props of one region tile on the board. */
type IRegionTileProps = {
  readonly board: ILayoutBoardProps
  readonly region: ILayoutDesignerRegion
  readonly index: number
  readonly dragState: IBoardDragState
}

/** One region on the board: its label, id and, when editable, its move/resize handles. */
function RegionTile(props: IRegionTileProps): ReactElement {
  const { board, region } = props
  return (
    <div
      data-testid="layout-region"
      data-region-id={region.id}
      aria-selected={region.id === board.selectedId}
      className="group relative flex min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-[6px] border border-border bg-background/90 p-2 text-center text-xs aria-selected:border-primary aria-selected:ring-2 aria-selected:ring-primary/40"
      style={{
        gridColumn: `${region.cell.colStart} / span ${region.cell.colSpan}`,
        gridRow: `${region.cell.rowStart} / span ${region.cell.rowSpan}`
      }}
      onClick={() => board.onSelect(region.id)}
    >
      <span className="truncate font-medium text-foreground">
        {region.label || board.t.regionPlaceholder.replace('{n}', String(props.index + 1))}
      </span>
      <span className="truncate font-mono text-[10px] text-muted-foreground">
        {region.id}
        {region.primary ? ` · ${board.t.regionIsPrimary}` : ''}
      </span>
      {board.readOnly
        ? null
        : (Object.keys(RegionHandle) as RegionHandle[]).map((handle) => (
            <RegionHandleControl key={handle} tile={props} handle={handle} />
          ))}
    </div>
  )
}

/** Props of one move/resize handle. */
type IRegionHandleProps = {
  readonly tile: IRegionTileProps
  readonly handle: RegionHandle
}

/** A move or resize handle of a region; pointer events drive the drag of the board. */
function RegionHandleControl(props: IRegionHandleProps): ReactElement {
  const { tile, handle } = props
  return (
    <span
      data-testid={handle === 'move' ? 'region-move' : `region-resize-${handle}`}
      role="button"
      aria-label={handleLabel(handle, tile.board.t)}
      className={handleClass(handle)}
      onPointerDown={(event) => startDrag(event, tile.region.id, handle, tile.dragState.setDrag)}
      onPointerMove={(event) => moveDrag(event, tile)}
      onPointerUp={(event) => endDrag(event, tile)}
      onPointerCancel={() => cancelDrag(tile.dragState)}
    />
  )
}

/** Shows the snapped target cell under the pointer while this pointer drags. */
function moveDrag(event: ReactPointerEvent<HTMLSpanElement>, tile: IRegionTileProps): void {
  const { drag, boardRef, setGhost } = tile.dragState
  if (drag === undefined || drag.pointerId !== event.pointerId) return
  setGhost(targetOf(drag, event, boardRef.current, tile.region.cell, tile.board.geometry))
}

/** Ends this pointer's drag: selects the region and applies the cells the drag changed. */
function endDrag(event: ReactPointerEvent<HTMLSpanElement>, tile: IRegionTileProps): void {
  const { drag, boardRef } = tile.dragState
  if (drag === undefined || drag.pointerId !== event.pointerId) return
  cancelDrag(tile.dragState)
  tile.board.onSelect(tile.region.id)
  /** Cell the drag ends in. */
  const target = targetOf(drag, event, boardRef.current, tile.region.cell, tile.board.geometry)
  /** Cells the drag changed; empty for a click on the handle. */
  const changed =
    target === undefined ? {} : applyDrag(tile.board.regions, tile.board.geometry, drag, target)
  if (Object.keys(changed).length > 0) tile.board.onCells(changed)
}

/** Drops the drag and its outline, as when the browser cancels the pointer. */
function cancelDrag(state: IBoardDragState): void {
  state.setDrag(undefined)
  state.setGhost(undefined)
}

/** Starts a drag on a handle: captures the pointer and records where the region was grabbed. */
function startDrag(
  event: ReactPointerEvent<HTMLSpanElement>,
  id: string,
  handle: RegionHandle,
  setDrag: (drag: IBoardDrag | undefined) => void
): void {
  event.stopPropagation()
  event.currentTarget.setPointerCapture(event.pointerId)
  /** Region element the handle belongs to. */
  const region = event.currentTarget.parentElement?.getBoundingClientRect()
  setDrag({
    id,
    handle,
    pointerId: event.pointerId,
    grabX: region === undefined ? 0 : event.clientX - region.left,
    grabY: region === undefined ? 0 : event.clientY - region.top
  })
}

/** Snapped target cell of a drag at the pointer, or `undefined` before the board is laid out. */
function targetOf(
  drag: IBoardDrag,
  event: ReactPointerEvent<HTMLSpanElement>,
  board: HTMLDivElement | null,
  cell: ILayoutCell,
  geometry: IBoardGeometry
): ILayoutCell | undefined {
  /** Board box in viewport px. */
  const box = board?.getBoundingClientRect()
  if (box === undefined || box.width === 0) return undefined
  return dragTargetCell(
    drag,
    cell,
    { x: event.clientX - box.left, y: event.clientY - box.top },
    box.width,
    geometry
  )
}

/** Applies the drag result through the grid engine and returns every changed cell. */
function applyDrag(
  regions: readonly ILayoutDesignerRegion[],
  geometry: IBoardGeometry,
  drag: IBoardDrag,
  target: ILayoutCell
): Record<string, ILayoutCell> {
  /** Engine over the regions as shown. */
  const engine = engineOf(geometry.columns, regions)
  if (drag.handle === RegionHandle.move) engine.move(drag.id, target.colStart, target.rowStart)
  else engine.resize(drag.id, target.colSpan, target.rowSpan)
  return changedCells(regions, engine)
}

/** Accessible name of a handle. */
function handleLabel(
  handle: RegionHandle,
  t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (handle === RegionHandle.move) return t.regionMove
  if (handle === RegionHandle.e) return t.regionResizeE
  if (handle === RegionHandle.s) return t.regionResizeS
  return t.regionResizeSe
}

/** Position and cursor classes of a handle inside its region. */
function handleClass(handle: RegionHandle): string {
  /** Shared look of every handle. */
  const base =
    'absolute z-10 touch-none rounded-sm bg-primary/70 opacity-60 group-hover:opacity-100'
  if (handle === RegionHandle.move) return `${base} left-1 top-1 h-4 w-4 cursor-move`
  if (handle === RegionHandle.e)
    return `${base} right-0 top-1/2 h-6 w-1.5 -translate-y-1/2 cursor-ew-resize`
  if (handle === RegionHandle.s)
    return `${base} bottom-0 left-1/2 h-1.5 w-6 -translate-x-1/2 cursor-ns-resize`
  return `${base} bottom-0 right-0 h-2.5 w-2.5 cursor-nwse-resize`
}
