/**
 * Scale region part (`layout:scale-region`): a custom layout region the end user resizes along one
 * axis with a separator (pointer drag through the shared `SplitterDragSession`, arrow keys by
 * `step`, Home/End to the bounds). The size is clamped to the min/max props and remembered per
 * `storageKey` in browser storage; it never writes back to metadata. Inside a generated grid the
 * region writes only the CSS custom property named by `trackVar` on its grid container, so the
 * neighbouring regions give way through the grid tracks; outside a grid it sizes itself.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SetStateAction
} from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { joinClasses, REGION_CELL_CLASS } from '../../classes.ts'
import {
  clampSplitterSize,
  SplitterDragSession,
  type ISplitterAxis,
  type ISplitterEdge,
  type ISplitterResizeHandler
} from '../../drag.ts'
import { readPersistedLayout, storageKeyForLayout, writePersistedLayout } from '../../storage.ts'

/** Pixel change applied per arrow key press when `step` is not given. */
const DEFAULT_SCALE_STEP = 10

/** Key under `sizes` that holds the remembered size in the persisted layout payload. */
const SCALE_SIZE_ENTRY = 'size'

/** Props accepted by `LayoutScaleRegion`. */
export type ILayoutScaleRegionProps = {
  /** Resize axis: `x` changes the width, `y` the height. Defaults to `x`. */
  readonly axis?: ISplitterAxis
  /** Edge the separator sits on; `start` for a right- or bottom-docked region. Defaults to `end`. */
  readonly edge?: ISplitterEdge
  readonly minWidth?: number
  readonly minHeight?: number
  readonly maxWidth?: number
  readonly maxHeight?: number
  /** Pixels per arrow key press. */
  readonly step?: number
  /** Size used before the user has resized the region. */
  readonly defaultSize?: number
  /** Browser storage key of the remembered size, unique per layout and region. */
  readonly storageKey?: string
  /** CSS custom property on the grid container that sizes this region's grid tracks. */
  readonly trackVar?: string
  readonly 'aria-label'?: string
  readonly onResize?: ISplitterResizeHandler
  readonly children?: ReactNode
} & IRootProps

/** Size state of one mounted region, tied to the storage key it was read from. */
type IScaleState = {
  readonly key: string | undefined
  /** Size in pixels, or `undefined` until the user resizes a region without a default or memory. */
  readonly size: number | undefined
}

/** Bounds and options of one region along its axis. */
type IScaleAxisOptions = {
  readonly axis: ISplitterAxis
  readonly edge: ISplitterEdge
  readonly min: number | undefined
  readonly max: number | undefined
  readonly step: number
  readonly storageKey: string | undefined
}

export default definePart({
  examples: [{ axis: 'x', minWidth: 200 }],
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
      optionLabels: {
        x: { zh: '水平', en: 'Horizontal' },
        y: { zh: '垂直', en: 'Vertical' }
      }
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

/** Reads the remembered size for `storageKey`, falling back to `defaultSize`, clamped. */
function initialScaleState(
  storageKey: string | undefined,
  defaultSize: number | undefined,
  min: number | undefined,
  max: number | undefined
): IScaleState {
  /** Size remembered in browser storage for this region. */
  const stored =
    storageKey === undefined
      ? undefined
      : readPersistedLayout(storageKeyForLayout(storageKey)).sizes?.[SCALE_SIZE_ENTRY]
  /** Size before clamping. */
  const raw = stored ?? defaultSize
  return { key: storageKey, size: raw === undefined ? undefined : clampSplitterSize(raw, min, max) }
}

/** Resolves the axis-specific bounds and options from the region props. */
function scaleAxisOptions(props: ILayoutScaleRegionProps): IScaleAxisOptions {
  /** Resize axis. */
  const axis = props.axis === 'y' ? 'y' : 'x'
  return {
    axis,
    edge: props.edge === 'start' ? 'start' : 'end',
    min: axis === 'x' ? props.minWidth : props.minHeight,
    max: axis === 'x' ? props.maxWidth : props.maxHeight,
    step: props.step !== undefined && props.step > 0 ? props.step : DEFAULT_SCALE_STEP,
    storageKey: props.storageKey
  }
}

/** Current rendered size of `element` along `axis` (0 when it is not laid out). */
function measureRegion(element: HTMLElement | null, axis: ISplitterAxis): number {
  if (element === null) return 0
  /** Layout box of the region. */
  const box = element.getBoundingClientRect()
  return Math.round(axis === 'x' ? box.width : box.height)
}

/**
 * Records the laid-out size of a region that has no size yet, so the separator reports it and the
 * first key press or drag starts from it.
 */
function syncMeasuredSize(
  element: HTMLElement | null,
  axis: ISplitterAxis,
  size: number | undefined,
  setMeasured: Dispatch<SetStateAction<number>>
): void {
  if (size === undefined) setMeasured(measureRegion(element, axis))
}

/**
 * Stores `size` as the region size: updates React state, remembers it under the storage key and
 * reports it through the event chain.
 */
function commitScaleSize(
  size: number,
  options: IScaleAxisOptions,
  setState: Dispatch<SetStateAction<IScaleState>>,
  onResize: ISplitterResizeHandler | undefined
): void {
  /** Clamped size. */
  const next = clampSplitterSize(size, options.min, options.max)
  setState({ key: options.storageKey, size: next })
  if (options.storageKey !== undefined) {
    writePersistedLayout(storageKeyForLayout(options.storageKey), {
      sizes: { [SCALE_SIZE_ENTRY]: next }
    })
  }
  onResize?.({ regionId: options.storageKey ?? '', width: next })
}

/** Size change for a key press, or `undefined` when the key does not resize. */
function keyedScaleSize(
  key: string,
  current: number,
  options: IScaleAxisOptions
): number | undefined {
  /** Key that grows the region: towards the edge the separator sits on. */
  const grow =
    options.axis === 'x'
      ? options.edge === 'start'
        ? 'ArrowLeft'
        : 'ArrowRight'
      : options.edge === 'start'
        ? 'ArrowUp'
        : 'ArrowDown'
  /** Key that shrinks the region. */
  const shrink =
    options.axis === 'x'
      ? options.edge === 'start'
        ? 'ArrowRight'
        : 'ArrowLeft'
      : options.edge === 'start'
        ? 'ArrowDown'
        : 'ArrowUp'
  if (key === grow) return current + options.step
  if (key === shrink) return current - options.step
  if (key === 'Home') return options.min
  if (key === 'End') return options.max
  return undefined
}

/** Handles arrow, Home and End keys on the separator. */
function handleScaleKeyDown(
  event: ReactKeyboardEvent<HTMLDivElement>,
  current: number,
  options: IScaleAxisOptions,
  setState: Dispatch<SetStateAction<IScaleState>>,
  onResize: ISplitterResizeHandler | undefined
): void {
  /** Requested size, when the key resizes. */
  const next = keyedScaleSize(event.key, current, options)
  if (next === undefined) return
  event.preventDefault()
  commitScaleSize(next, options, setState, onResize)
}

/** Starts a pointer drag through the shared `SplitterDragSession` on a primary-button press. */
function startScaleDrag(
  event: ReactPointerEvent<HTMLDivElement>,
  current: number,
  options: IScaleAxisOptions,
  dragRef: MutableRefObject<SplitterDragSession | null>,
  setState: Dispatch<SetStateAction<IScaleState>>,
  onResize: ISplitterResizeHandler | undefined
): void {
  if (event.button !== 0) return
  event.preventDefault()
  disposeScaleDrag(dragRef)
  dragRef.current = new SplitterDragSession({
    axis: options.axis,
    edge: options.edge,
    startCoord: options.axis === 'y' ? event.clientY : event.clientX,
    startSize: current,
    ...(options.min === undefined ? {} : { min: options.min }),
    ...(options.max === undefined ? {} : { max: options.max }),
    ...(event.pointerId === undefined ? {} : { pointerId: event.pointerId }),
    captureTarget: event.currentTarget,
    onSize: (size) => commitScaleSize(size, options, setState, onResize)
  })
}

/** Disposes the active drag session held in `dragRef`, if any. */
function disposeScaleDrag(dragRef: MutableRefObject<SplitterDragSession | null>): void {
  dragRef.current?.dispose()
  dragRef.current = null
}

/** Returns the unmount cleanup that ends an active drag. */
function scaleDragCleanup(dragRef: MutableRefObject<SplitterDragSession | null>): () => void {
  return () => disposeScaleDrag(dragRef)
}

/** Number of grid tracks the region spans along `axis`, read from its computed placement. */
function spannedTracks(element: HTMLElement, axis: ISplitterAxis): number {
  /** Computed style of the region. */
  const style = getComputedStyle(element)
  /** Computed grid line where the region starts. */
  const start = axis === 'x' ? style.gridColumnStart : style.gridRowStart
  /** Computed grid line or span where the region ends. */
  const end = axis === 'x' ? style.gridColumnEnd : style.gridRowEnd
  /** `span N` form of the end line. */
  const span = /^span\s+(\d+)$/.exec(end)
  if (span !== null) return Number(span[1])
  /** Line count between the numeric start and end. */
  const lines = Number(end) - Number(start)
  return Number.isInteger(lines) && lines > 0 ? lines : 1
}

/**
 * Writes `size` into the grid container's `trackVar` as a track list for the tracks the region
 * spans (gaps subtracted), and returns the cleanup that removes it so the container falls back to
 * its static tracks.
 */
function applyTrackSize(
  element: HTMLElement | null,
  trackVar: string | undefined,
  axis: ISplitterAxis,
  size: number | undefined
): (() => void) | undefined {
  /** Grid container that owns the tracks. */
  const container = element?.parentElement ?? null
  if (element === null || container === null || trackVar === undefined || size === undefined) {
    return undefined
  }
  /** Tracks covered by the region. */
  const tracks = spannedTracks(element, axis)
  /** Gap between two tracks in pixels. */
  const gap = Number.parseFloat(
    axis === 'x' ? getComputedStyle(container).columnGap : getComputedStyle(container).rowGap
  )
  /** Size of one track. */
  const track = Math.max(0, (size - (tracks - 1) * (Number.isFinite(gap) ? gap : 0)) / tracks)
  container.style.setProperty(trackVar, `repeat(${tracks},${track}px)`)
  return () => container.style.removeProperty(trackVar)
}

/** Region size style used outside a generated grid (no `trackVar`). */
function ownSizeStyle(
  axis: ISplitterAxis,
  size: number | undefined,
  trackVar: string | undefined
): CSSProperties | undefined {
  if (trackVar !== undefined || size === undefined) return undefined
  return axis === 'x' ? { width: `${size}px` } : { height: `${size}px` }
}

/**
 * Resizable layout region with an accessible separator (`role="separator"`, focusable, with
 * orientation, value and bounds). Pointer drags go through `SplitterDragSession`.
 */
export function LayoutScaleRegion(props: ILayoutScaleRegionProps) {
  /** Axis-specific bounds and options. */
  const options = scaleAxisOptions(props)
  /** Size state tied to the storage key it was read from. */
  const [state, setState] = useState<IScaleState>(() =>
    initialScaleState(props.storageKey, props.defaultSize, options.min, options.max)
  )
  /** Size state for this render; a new storage key starts from its own memory or default. */
  const current =
    state.key === props.storageKey
      ? state
      : initialScaleState(props.storageKey, props.defaultSize, options.min, options.max)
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

  useEffect(() => scaleDragCleanup(dragRef), [])
  useLayoutEffect(
    () => syncMeasuredSize(regionRef.current, options.axis, current.size, setMeasured),
    [options.axis, current.size]
  )
  useLayoutEffect(
    () => applyTrackSize(regionRef.current, props.trackVar, options.axis, current.size),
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
        startScaleDrag(event, valueNow, options, dragRef, setState, props.onResize)
      }
      onKeyDown={(event) => handleScaleKeyDown(event, valueNow, options, setState, props.onResize)}
      className={
        options.axis === 'x'
          ? 'w-2 shrink-0 cursor-col-resize touch-none select-none bg-border/40 hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none'
          : 'h-2 shrink-0 cursor-row-resize touch-none select-none bg-border/40 hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none'
      }
    />
  )
  return (
    <section
      {...(props.attrs as object)}
      ref={regionRef}
      aria-label={label}
      style={ownSizeStyle(options.axis, current.size, props.trackVar)}
      className={joinClasses(
        options.axis === 'x' ? 'flex min-h-0 min-w-0 flex-row' : 'flex min-h-0 min-w-0 flex-col',
        props.className
      )}
    >
      {options.edge === 'start' ? separator : null}
      <div className={`flex-1 ${REGION_CELL_CLASS}`}>{props.children}</div>
      {options.edge === 'end' ? separator : null}
    </section>
  )
}
