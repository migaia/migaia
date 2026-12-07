/**
 * Drag-scale region part (`layout:drag-scale-region`): a custom layout region the end user both
 * moves and resizes at run time. It moves like `layout:drag-region` and resizes itself along one
 * axis with the separator of `layout:scale-region`. It sizes only itself, never the grid tracks,
 * because it can leave the cells those tracks belong to. Cells and size are remembered in browser
 * storage and never written to metadata.
 */
import { useRef, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { joinClasses, REGION_CELL_CLASS } from '../../classes.ts'
import type { ISplitterResizeHandler } from '../../drag.ts'
import { MoveHandle } from '../../move-handle.tsx'
import {
  noteDragLeave,
  noteDragOver,
  useRegionMove,
  type IRegionMoveHandler
} from '../../region-move-input.ts'
import * as scale from '../../scale-region-input.ts'
import { useScaleRegion } from '../../scale-region-state.ts'
import { ScaleSeparator } from '../../scale-separator.tsx'

/** Props accepted by `LayoutDragScaleRegion`. */
export type ILayoutDragScaleRegionProps = scale.IScaleAxisProps & {
  /** Size used before the user has resized the region. */
  readonly defaultSize?: number
  /** Verb of the move handle's accessible name; `Move` when left out. */
  readonly moveLabel?: string
  readonly 'aria-label'?: string
  readonly onMove?: IRegionMoveHandler
  readonly onResize?: ISplitterResizeHandler
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  examples: [
    { axis: 'x', minWidth: 200, maxWidth: 480, step: 20, defaultSize: 280 },
    {
      axis: 'y',
      edge: 'start',
      minHeight: 120,
      maxHeight: 400,
      storageKey: 'layout:demo/log',
      moveLabel: 'Move',
      className: 'bg-muted/20'
    }
  ],
  escape: {
    reason: 'moves to another grid cell and resizes itself by pointer drag and keyboard',
    kind: 'dom-measure',
    transient: ['version', 'state', 'measured']
  },
  library: 'layout',
  component: 'LayoutDragScaleRegion',
  container: true,
  movableRegion: true,
  editor: {
    title: { zh: '拖动伸缩区块', en: 'Drag & scale region' },
    description: {
      zh: '用户可拖到其他格位并调整大小的布局区块',
      en: 'Layout region the user moves to another cell and resizes'
    },
    category: { zh: '布局', en: 'Layout' },
    preview: { placeholder: { zh: '拖动伸缩区块', en: 'Drag & scale region' } }
  },
  props: {
    axis: {
      type: 'string',
      options: ['x', 'y'],
      optionLabels: { x: { zh: '水平', en: 'Horizontal' }, y: { zh: '垂直', en: 'Vertical' } }
    },
    edge: {
      type: 'string',
      options: ['end', 'start'],
      optionLabels: {
        end: { zh: '末端（右侧或下方）', en: 'End (right or bottom)' },
        start: { zh: '起始端（左侧或上方）', en: 'Start (left or top)' }
      }
    },
    minWidth: 'number',
    minHeight: 'number',
    maxWidth: 'number',
    maxHeight: 'number',
    step: 'number',
    defaultSize: 'number',
    storageKey: 'string',
    moveLabel: 'string',
    className: 'string'
  },
  events: ['move', 'resize']
})

/** Layout region with a move handle and a separator that resizes it. */
export function LayoutDragScaleRegion(props: ILayoutDragScaleRegionProps) {
  /** Region element; its parent is the grid the region moves in. */
  const regionRef = useRef<HTMLElement>(null)
  /** Size state of the region (own size only: no `trackVar`). */
  const state = useScaleRegion(props, regionRef)
  /** Group target and class name with the cell the region holds. */
  const move = useRegionMove(props, regionRef)
  /** Group target of the region. */
  const target = move.target
  /** Region label from the prop or the node aria layer. */
  const label = props['aria-label'] ?? (props.attrs?.['aria-label'] as string | undefined)
  /** Separator placed on the region edge it resizes. */
  const separator = <ScaleSeparator state={state} label={label} onResize={props.onResize} />
  return (
    <section
      {...(props.attrs as object)}
      ref={regionRef}
      aria-label={label}
      style={scale.ownSizeStyle(state.options.axis, state.size, undefined)}
      className={joinClasses(scale.REGION_AXIS_CLASS[state.options.axis], move.className)}
      onPointerOver={() => noteDragOver(target)}
      onPointerLeave={() => noteDragLeave(target)}
    >
      {state.options.edge === 'start' ? separator : null}
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col`}>
        {target === undefined ? null : (
          <MoveHandle target={target} label={label} moveLabel={props.moveLabel} />
        )}
        <div className={`flex-1 ${REGION_CELL_CLASS}`}>{props.children}</div>
      </div>
      {state.options.edge === 'end' ? separator : null}
    </section>
  )
}
