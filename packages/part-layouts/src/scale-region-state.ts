/**
 * Size state of a resizable region (`layout:scale-region`, `layout:drag-scale-region`): the size
 * remembered per storage key, the laid-out size used until the user resizes, the active separator
 * drag, and the grid-track size written when the region has a `trackVar`.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction
} from 'react'
import type { SplitterDragSession } from './drag.ts'
import * as scale from './scale-region-input.ts'

/** Props a resizable region reads for its size. */
export type IScaleRegionStateProps = scale.IScaleAxisProps & {
  /** Size used before the user has resized the region. */
  readonly defaultSize?: number
  /** CSS custom property on the grid container that sizes the region's tracks. */
  readonly trackVar?: string
}

/** Size state of one mounted resizable region. */
export type IScaleRegionState = {
  readonly options: scale.IScaleAxisOptions
  /** Size the user set or remembered; undefined until there is one. */
  readonly size: number | undefined
  /** Size reported to assistive technology and used as the start of a drag or key press. */
  readonly valueNow: number
  readonly dragRef: MutableRefObject<SplitterDragSession | null>
  readonly setState: Dispatch<SetStateAction<scale.IScaleState>>
}

/** Size state of the region whose element is `regionRef`. */
export function useScaleRegion(
  props: IScaleRegionStateProps,
  regionRef: RefObject<HTMLElement | null>
): IScaleRegionState {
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
  /** Active pointer drag. */
  const dragRef = useRef<SplitterDragSession | null>(null)
  /** Laid-out size, used while the region has no size of its own. */
  const [measured, setMeasured] = useState(0)
  useEffect(() => scale.scaleDragCleanup(dragRef), [])
  useLayoutEffect(
    () => scale.syncMeasuredSize(regionRef.current, options.axis, current.size, setMeasured),
    [regionRef, options.axis, current.size]
  )
  useLayoutEffect(
    () => scale.applyTrackSize(regionRef.current, props.trackVar, options.axis, current.size),
    [regionRef, props.trackVar, options.axis, current.size]
  )
  return { options, size: current.size, valueNow: current.size ?? measured, dragRef, setState }
}
