/**
 * Scale region part (`layout:scale-region`): a layout region the end user resizes along one axis
 * with an accessible separator. Size, keyboard, drag and grid-track logic live in
 * `scale-region-input.ts`; the size is remembered per `storageKey` and never written to metadata.
 */
import { useRef, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { joinClasses, REGION_CELL_CLASS } from '../../classes.ts'
import type { ISplitterResizeHandler } from '../../drag.ts'
import * as scale from '../../scale-region-input.ts'
import { useScaleRegion } from '../../scale-region-state.ts'
import { ScaleSeparator } from '../../scale-separator.tsx'

/** Props accepted by `LayoutScaleRegion`. */
export type ILayoutScaleRegionProps = scale.IScaleAxisProps & {
  /** Size used before the user has resized the region. */
  readonly defaultSize?: number
  /** CSS custom property on the grid container that sizes this region's grid tracks. */
  readonly trackVar?: string
  readonly 'aria-label'?: string
  readonly onResize?: ISplitterResizeHandler
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  examples: [
    { axis: 'x', edge: 'end', minWidth: 200, maxWidth: 480, step: 20, defaultSize: 280 },
    { storageKey: 'layout:demo/side', className: 'bg-muted/20' },
    { axis: 'y', edge: 'start', minHeight: 120, maxHeight: 400, trackVar: '--rows-main' }
  ],
  escape: {
    reason: 'measures its laid-out size and resizes by pointer drag and keyboard',
    kind: 'dom-measure',
    transient: ['state', 'measured']
  },
  library: 'layout',
  component: 'LayoutScaleRegion',
  container: true,
  resizableRegion: true,
  editor: {
    title: { zh: '可伸缩区块', en: 'Scale region' },
    description: {
      zh: '用户可沿一个方向拖动调整大小的布局区块',
      en: 'Layout region the user resizes along one axis'
    },
    category: { zh: '布局', en: 'Layout' },
    preview: { placeholder: { zh: '可伸缩区块', en: 'Scale region' } }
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
    trackVar: 'string',
    className: 'string'
  },
  events: ['resize']
})

/** Resizable layout region with an accessible, focusable separator on the edge it resizes. */
export function LayoutScaleRegion(props: ILayoutScaleRegionProps) {
  /** Region element, measured when no size is known yet. */
  const regionRef = useRef<HTMLElement>(null)
  /** Size state of the region. */
  const state = useScaleRegion(props, regionRef)
  /** Region label from the prop or the node aria layer. */
  const label = props['aria-label'] ?? (props.attrs?.['aria-label'] as string | undefined)
  /** Separator placed on the region edge it resizes. */
  const separator = <ScaleSeparator state={state} label={label} onResize={props.onResize} />
  return (
    <section
      {...(props.attrs as object)}
      ref={regionRef}
      aria-label={label}
      style={scale.ownSizeStyle(state.options.axis, state.size, props.trackVar)}
      className={joinClasses(scale.REGION_AXIS_CLASS[state.options.axis], props.className)}
    >
      {state.options.edge === 'start' ? separator : null}
      <div className={`flex-1 ${REGION_CELL_CLASS}`}>{props.children}</div>
      {state.options.edge === 'end' ? separator : null}
    </section>
  )
}
