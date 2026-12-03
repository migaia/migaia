/**
 * Scale region part (`layout:scale-region`): a layout region the end user resizes along one axis
 * with an accessible separator. Size, keyboard, drag and grid-track logic live in
 * `scale-region-input.ts`; the size is remembered per `storageKey` and never written to metadata.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { joinClasses, REGION_CELL_CLASS } from '../../classes.ts'
import type { SplitterDragSession, ISplitterResizeHandler } from '../../drag.ts'
import * as scale from '../../scale-region-input.ts'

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
  /** Axis-specific bounds and options. */
  const options = scale.scaleAxisOptions(props)
  /** Size state tied to the storage key it was read from. */
  const [state, setState] = useState<scale.IScaleState>(() =>
    scale.initialScaleState(props.storageKey, props.defaultSize, options.min, options.max)
  )
  /** Size state for this render; a new storage key starts from its own memory or default. */
  const current =
    state.key === props.storageKey
      ? state
      : scale.initialScaleState(props.storageKey, props.defaultSize, options.min, options.max)
  if (current !== state) setState(current)
  /** Region element, measured when no size is known yet. */
  const regionRef = useRef<HTMLElement>(null)
  /** Active pointer drag. */
  const dragRef = useRef<SplitterDragSession | null>(null)
  /** Region label from the prop or the node aria layer. */
  const label = props['aria-label'] ?? (props.attrs?.['aria-label'] as string | undefined)
  /** Laid-out size, used while the region has no size of its own. */
  const [measured, setMeasured] = useState(0)
  /** Size reported to assistive technology and used as the drag start. */
  const valueNow = current.size ?? measured

  useEffect(() => scale.scaleDragCleanup(dragRef), [])
  useLayoutEffect(
    () => scale.syncMeasuredSize(regionRef.current, options.axis, current.size, setMeasured),
    [options.axis, current.size]
  )
  useLayoutEffect(
    () => scale.applyTrackSize(regionRef.current, props.trackVar, options.axis, current.size),
    [props.trackVar, options.axis, current.size]
  )

  /** Separator placed on the region edge it resizes. */
  const separator = (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={options.axis === 'x' ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={valueNow}
      aria-valuemin={options.min}
      aria-valuemax={options.max}
      onPointerDown={(event) =>
        scale.startScaleDrag(event, valueNow, options, dragRef, setState, props.onResize)
      }
      onKeyDown={(event) =>
        scale.handleScaleKeyDown(event, valueNow, options, setState, props.onResize)
      }
      className={scale.SEPARATOR_CLASS[options.axis]}
    />
  )
  return (
    <section
      {...(props.attrs as object)}
      ref={regionRef}
      aria-label={label}
      style={scale.ownSizeStyle(options.axis, current.size, props.trackVar)}
      className={joinClasses(scale.REGION_AXIS_CLASS[options.axis], props.className)}
    >
      {options.edge === 'start' ? separator : null}
      <div className={`flex-1 ${REGION_CELL_CLASS}`}>{props.children}</div>
      {options.edge === 'end' ? separator : null}
    </section>
  )
}
