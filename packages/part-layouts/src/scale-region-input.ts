/**
 * Size, keyboard, pointer-drag and grid-track logic of `layout:scale-region`: the remembered size
 * per storage key, arrow/Home/End resizing, drags through the shared `SplitterDragSession`, and the
 * `trackVar` track list written on a generated grid container.
 */
import type {
  CSSProperties,
  Dispatch,
  KeyboardEvent as ReactKeyboardEvent,
  MutableRefObject,
  PointerEvent as ReactPointerEvent,
  SetStateAction
} from 'react'
import {
  clampSplitterSize,
  SplitterDragSession,
  type ISplitterAxis,
  type ISplitterEdge,
  type ISplitterResizeHandler
} from './drag.ts'
import { readPersistedLayout, storageKeyForLayout, writePersistedLayout } from './storage.ts'

/** Pixel change applied per arrow key press when `step` is not given. */
const DEFAULT_SCALE_STEP = 10

/** Key under `sizes` that holds the remembered size in the persisted layout payload. */
const SCALE_SIZE_ENTRY = 'size'

/** Region flex direction classes per resize axis. */
export const REGION_AXIS_CLASS: Readonly<Record<ISplitterAxis, string>> = {
  x: 'flex min-h-0 min-w-0 flex-row',
  y: 'flex min-h-0 min-w-0 flex-col'
}

/** Separator classes per resize axis. */
export const SEPARATOR_CLASS: Readonly<Record<ISplitterAxis, string>> = {
  x: 'w-2 shrink-0 cursor-col-resize touch-none select-none bg-border/40 hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none',
  y: 'h-2 shrink-0 cursor-row-resize touch-none select-none bg-border/40 hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none'
}

/** Region props that decide its axis, bounds and keyboard step. */
export type IScaleAxisProps = {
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
  /** Browser storage key of the remembered size, unique per layout and region. */
  readonly storageKey?: string
}

/** Size state of one mounted region, tied to the storage key it was read from. */
export type IScaleState = {
  readonly key: string | undefined
  /** Size in pixels, or `undefined` until the user resizes a region without a default or memory. */
  readonly size: number | undefined
}

/** Bounds and options of one region along its axis. */
export type IScaleAxisOptions = {
  readonly axis: ISplitterAxis
  readonly edge: ISplitterEdge
  readonly min: number | undefined
  readonly max: number | undefined
  readonly step: number
  readonly storageKey: string | undefined
}

/** Reads the remembered size for `storageKey`, falling back to `defaultSize`, clamped. */
export function initialScaleState(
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
export function scaleAxisOptions(props: IScaleAxisProps): IScaleAxisOptions {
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
export function measureRegion(element: HTMLElement | null, axis: ISplitterAxis): number {
  if (element === null) return 0
  /** Layout box of the region. */
  const box = element.getBoundingClientRect()
  return Math.round(axis === 'x' ? box.width : box.height)
}

/**
 * Records the laid-out size of a region that has no size yet, so the separator reports it and the
 * first key press or drag starts from it.
 */
export function syncMeasuredSize(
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
export function commitScaleSize(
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
export function keyedScaleSize(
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
export function handleScaleKeyDown(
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
export function startScaleDrag(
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
export function disposeScaleDrag(dragRef: MutableRefObject<SplitterDragSession | null>): void {
  dragRef.current?.dispose()
  dragRef.current = null
}

/** Returns the unmount cleanup that ends an active drag. */
export function scaleDragCleanup(
  dragRef: MutableRefObject<SplitterDragSession | null>
): () => void {
  return () => disposeScaleDrag(dragRef)
}

/** Number of grid tracks the region spans along `axis`, read from its computed placement. */
export function spannedTracks(element: HTMLElement, axis: ISplitterAxis): number {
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
export function applyTrackSize(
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
export function ownSizeStyle(
  axis: ISplitterAxis,
  size: number | undefined,
  trackVar: string | undefined
): CSSProperties | undefined {
  if (trackVar !== undefined || size === undefined) return undefined
  return axis === 'x' ? { width: `${size}px` } : { height: `${size}px` }
}
