/**
 * Layout designer board (`studio:layout-board`): the regions of a custom layout laid out with the
 * same grid geometry as the generated CSS. Handles move and resize a region; a release snaps to
 * whole cells and reports every cell the grid engine changed. The designer around it (names, grid
 * settings, region inspector, saving) is composed by the editor page.
 */
import { useRef, useState } from 'react'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import type { ILayoutCell } from '../../canvas/layout-grid.ts'
import type {
  IBoardCellsAction,
  IBoardDrag,
  IBoardRegion,
  IBoardSession
} from '../../studio-helpers/layout-board-drag.ts'
import { DragGhost, RegionTile } from '../../studio-helpers/layout-board-tiles.tsx'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Props accepted by `StudioLayoutBoard`. */
export type IStudioLayoutBoardProps = {
  readonly regions?: readonly IBoardRegion[]
  readonly columns?: number
  readonly gapPx?: number
  readonly rowHeightPx?: number
  readonly selected?: string
  readonly readOnly?: boolean
  readonly locale?: 'en' | 'zh'
  readonly testId?: string
  readonly onSelect?: (detail: { readonly id: string }) => void
  readonly onCells?: (action: IBoardCellsAction) => void
} & IRootProps

export default definePart({
  escape: {
    reason:
      'places each region at a grid cell computed from data and hit-tests pointer drags against the measured board, which nodes cannot bind',
    kind: 'native-render',
    transient: ['drag', 'ghost']
  },
  library: 'studio',
  component: 'StudioLayoutBoard',
  editor: {
    title: { zh: '布局画板', en: 'Layout board' },
    description: {
      zh: '拖动或缩放布局区块，松手时吸附到整格',
      en: 'Moves and resizes layout regions, snapping to whole cells on release'
    }
  },
  examples: [
    {
      regions: [
        {
          id: 'main',
          title: 'Main',
          caption: 'main',
          cell: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 1 }
        }
      ],
      columns: 12,
      gapPx: 8,
      rowHeightPx: 80,
      selected: 'main',
      readOnly: false,
      locale: 'en',
      testId: 'layout-board'
    }
  ],
  props: {
    regions: 'array',
    columns: 'number',
    gapPx: 'number',
    rowHeightPx: 'number',
    selected: 'string',
    readOnly: 'boolean',
    locale: 'string',
    testId: 'string'
  },
  events: ['select', 'cells'],
  eventPayloads: { select: 'studio-action', cells: 'studio-action' }
})

/** Board with the regions and, when editable, their move and resize handles. */
export function StudioLayoutBoard(props: IStudioLayoutBoardProps) {
  /** Board element, measured when a drag moves or ends. */
  const boardRef = useRef<HTMLDivElement>(null)
  /** Drag in progress, if any. */
  const [drag, setDrag] = useState<IBoardDrag | undefined>(undefined)
  /** Snapped cell under the pointer while dragging, drawn as an outline. */
  const [ghost, setGhost] = useState<ILayoutCell | undefined>(undefined)
  /** Grid geometry of the board in px. */
  const geometry = {
    columns: props.columns ?? 12,
    gap: props.gapPx ?? 0,
    rowHeight: props.rowHeightPx ?? 80
  }
  /** Drag state and sinks every handle works on. */
  const session: IBoardSession = {
    regions: props.regions ?? [],
    geometry,
    drag,
    setDrag,
    setGhost,
    boardRef,
    onSelect: props.onSelect,
    onCells: props.onCells
  }
  /** Handle labels in the UI language. */
  const t = studioMessages[normalizeUiLocale(props.locale)]
  return (
    <div
      {...(props.attrs as object)}
      ref={boardRef}
      data-testid={props.testId}
      className="relative grid min-h-40 w-full shrink-0 rounded-[6px] bg-muted/30 ring-1 ring-border"
      style={{
        ...props.style,
        gridTemplateColumns: `repeat(${geometry.columns}, minmax(0, 1fr))`,
        gridAutoRows: `${geometry.rowHeight}px`,
        gap: `${geometry.gap}px`
      }}
    >
      {session.regions.map((region) => (
        <RegionTile
          key={region.id}
          session={session}
          region={region}
          selected={region.id === props.selected}
          readOnly={props.readOnly === true}
          t={t}
        />
      ))}
      {ghost === undefined ? null : <DragGhost cell={ghost} />}
    </div>
  )
}
