/**
 * Drag region part (`layout:drag-region`): a custom layout region the end user moves at run time.
 * Its move handle trades the region's grid cell with another movable region of the same grid, by
 * arrow keys or by pointer drag; only the generated cell classes change hands. The cells are
 * remembered per grid in browser storage and never written to metadata.
 */
import { useRef, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { joinClasses, REGION_CELL_CLASS } from '../../classes.ts'
import { MoveHandle } from '../../move-handle.tsx'
import {
  noteDragLeave,
  noteDragOver,
  useRegionMove,
  type IRegionMoveHandler
} from '../../region-move-input.ts'

/** Flex column that stacks the move handle above the region content. */
const DRAG_REGION_CLASS = 'flex min-h-0 min-w-0 flex-col'

/** Props accepted by `LayoutDragRegion`. */
export type ILayoutDragRegionProps = {
  /** `<grid key>/<region id>`; the generator passes it. Without it the region cannot move. */
  readonly storageKey?: string
  /** Verb of the move handle's accessible name; `Move` when left out. */
  readonly moveLabel?: string
  readonly 'aria-label'?: string
  readonly onMove?: IRegionMoveHandler
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  examples: [{ storageKey: 'layout:demo/main', moveLabel: 'Move', className: 'p-4' }],
  escape: {
    reason: 'trades its grid cell with another region by pointer drag and keyboard',
    kind: 'ui-state',
    transient: ['version']
  },
  library: 'layout',
  component: 'LayoutDragRegion',
  container: true,
  movableRegion: true,
  editor: {
    title: { zh: '可拖动区块', en: 'Draggable region' },
    description: {
      zh: '用户可拖到其他格位的布局区块',
      en: 'Layout region the user moves to another cell'
    },
    category: { zh: '布局', en: 'Layout' },
    preview: { placeholder: { zh: '可拖动区块', en: 'Draggable region' } }
  },
  props: { storageKey: 'string', moveLabel: 'string', className: 'string' },
  events: ['move']
})

/** Layout region with a move handle that trades its grid cell with another region. */
export function LayoutDragRegion(props: ILayoutDragRegionProps) {
  /** Region element; its parent is the grid the region moves in. */
  const regionRef = useRef<HTMLElement>(null)
  /** Region label from the prop or the node aria layer. */
  const label = props['aria-label'] ?? (props.attrs?.['aria-label'] as string | undefined)
  /** Group target and class name with the cell the region holds. */
  const move = useRegionMove(props, regionRef)
  /** Group target of the region. */
  const target = move.target
  return (
    <section
      {...(props.attrs as object)}
      ref={regionRef}
      aria-label={label}
      className={joinClasses(DRAG_REGION_CLASS, move.className)}
      onPointerOver={() => noteDragOver(target)}
      onPointerLeave={() => noteDragLeave(target)}
    >
      {target === undefined ? null : (
        <MoveHandle target={target} label={label} moveLabel={props.moveLabel} />
      )}
      <div className={`flex-1 ${REGION_CELL_CLASS}`}>{props.children}</div>
    </section>
  )
}
