/**
 * Region tiles of the layout board: each region at its grid cell with its title and caption and,
 * when editable, its move and resize handles, plus the outline of the snapped cell under a drag.
 */
import type { ILayoutCell } from '../canvas/layout-grid.ts'
import {
  cancelDrag,
  cellStyle,
  dragAt,
  endDrag,
  HANDLE_CLASS,
  handleLabel,
  moveDrag,
  RegionHandle,
  type IBoardRegion,
  type IBoardSession
} from './layout-board-drag.ts'
import type { studioMessages } from './messages.ts'

/** Handles of a region, in drawing order. */
const HANDLES = Object.keys(RegionHandle) as RegionHandle[]

/** Props of one region tile. */
type IRegionTileProps = {
  readonly session: IBoardSession
  readonly region: IBoardRegion
  readonly selected: boolean
  readonly readOnly: boolean
  readonly t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
}

/** One region on the board; a click selects it. */
export function RegionTile(props: IRegionTileProps) {
  const { session, region } = props
  return (
    <div
      data-testid="layout-region"
      data-region-id={region.id}
      aria-selected={props.selected}
      className="group relative flex min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-[6px] border border-border bg-background/90 p-2 text-center text-xs aria-selected:border-primary aria-selected:ring-2 aria-selected:ring-primary/40"
      style={cellStyle(region.cell)}
      onClick={() => session.onSelect?.({ id: region.id })}
    >
      <span className="truncate font-medium text-foreground">{region.title}</span>
      <span className="truncate font-mono text-[10px] text-muted-foreground">{region.caption}</span>
      {props.readOnly
        ? null
        : HANDLES.map((handle) => <RegionHandleControl key={handle} {...props} handle={handle} />)}
    </div>
  )
}

/**
 * A move or resize handle of a region; pointer events drive the drag of the board. The release
 * already selects the region, so the click the browser sends after it stops at the handle.
 */
function RegionHandleControl(props: IRegionTileProps & { readonly handle: RegionHandle }) {
  const { session, region, handle } = props
  return (
    <span
      data-testid={handle === RegionHandle.move ? 'region-move' : `region-resize-${handle}`}
      role="button"
      aria-label={handleLabel(handle, props.t)}
      className={HANDLE_CLASS[handle]}
      onPointerDown={(event) => session.setDrag(dragAt(event, region.id, handle))}
      onPointerMove={(event) => moveDrag(session, region, event)}
      onPointerUp={(event) => endDrag(session, region, event)}
      onPointerCancel={() => cancelDrag(session)}
      onClick={(event) => event.stopPropagation()}
    />
  )
}

/** Outline of the snapped cell under a drag. */
export function DragGhost(props: { readonly cell: ILayoutCell }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none rounded-[6px] border-2 border-dashed border-primary/70"
      style={cellStyle(props.cell)}
    />
  )
}
