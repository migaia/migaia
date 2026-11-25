/**
 * React hook wrappers for browser behavior & gesture controllers
 * (`framework/react/behavior-hook.ts`, Browser R1/R2): `useNodeBehavior` (focus trap/return,
 * Esc/outside dismiss, layer z-index) and `useGestureEvent` (`outside`, `longpress`, `swipe`,
 * `drag`).
 */
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import {
  BehaviorController,
  DragController,
  LongpressController,
  OutsideClickWatcher,
  SwipeController,
  type IBehaviorDismissReason,
  type IGestureKind,
  type IGestureOptions
} from '@migaia/part-plugin-dom'

/** Options passed to `useNodeBehavior` by generated page nodes. */
export type IUseNodeBehaviorOptions = {
  readonly id?: string
  readonly open: boolean
  readonly escDismiss?: boolean
  readonly outsideDismiss?: boolean
  readonly focusTrap?: boolean
  readonly returnFocus?: boolean
  readonly onDismiss?: (reason: IBehaviorDismissReason) => void
}

/** Return value of `useNodeBehavior`. */
export type IUseNodeBehaviorResult = {
  readonly zIndex: number | undefined
}

/**
 * Instantiates the browser controller for one gesture modifier (`outside`, `longpress`, `swipe`,
 * `drag`).
 */
function createGestureController(
  el: Element,
  kind: IGestureKind,
  latest: RefObject<(detail?: unknown) => void>,
  options?: IGestureOptions
): () => void {
  if (kind === 'outside') {
    return new OutsideClickWatcher(el, (ev) => latest.current(ev)).dispose
  }
  if (kind === 'longpress') {
    return new LongpressController(el, (payload) => latest.current(payload), options).dispose
  }
  if (kind === 'swipe') {
    return new SwipeController(el, (payload) => latest.current(payload), options).dispose
  }
  return new DragController(el, (payload) => latest.current(payload), options).dispose
}

/** Instantiates a `BehaviorController` bound to `el` forwarding dismiss callbacks via `dismissRef`. */
function createBehaviorController(
  el: HTMLElement,
  layerId: string,
  dismissRef: RefObject<((reason: IBehaviorDismissReason) => void) | undefined>,
  options: IUseNodeBehaviorOptions
): BehaviorController {
  return new BehaviorController(el, {
    id: layerId,
    escDismiss: options.escDismiss,
    outsideDismiss: options.outsideDismiss,
    focusTrap: options.focusTrap,
    returnFocus: options.returnFocus,
    onDismiss: (reason) => dismissRef.current?.(reason)
  })
}

/**
 * Wires `LayerStack` z-index ordering, `FocusTrapController` focus trapping/restoration, and
 * Esc/outside-click dismiss onto a mounted node element while `options.open` is true.
 */
export function useNodeBehavior(
  ref: RefObject<HTMLElement | null>,
  options: IUseNodeBehaviorOptions
): IUseNodeBehaviorResult {
  /** Fallback unique layer id when `options.id` is omitted. */
  const generatedId = useId()
  /** Effective layer identifier registered in `LayerStack`. */
  const layerId = options.id ?? generatedId
  /** Ref holding the latest dismiss callback without re-creating the controller. */
  const dismissRef = useRef(options.onDismiss)
  dismissRef.current = options.onDismiss
  /** Active assigned z-index from `LayerStack` while open. */
  const [zIndex, setZIndex] = useState<number | undefined>(undefined)

  useEffect(() => {
    /** Mounted container DOM element. */
    const el = ref.current
    if (!options.open || el === null) {
      setZIndex(undefined)
      return
    }
    /** Active browser behavior controller for this open lifecycle. */
    const controller = createBehaviorController(el, layerId, dismissRef, options)
    setZIndex(controller.zIndex)
    return controller.dispose
  }, [
    ref,
    layerId,
    options.open,
    options.escDismiss,
    options.outsideDismiss,
    options.focusTrap,
    options.returnFocus
  ])

  return { zIndex }
}

/**
 * Attaches a browser gesture controller (`outside`, `longpress`, `swipe`, `drag`) to `ref` and
 * forwards emitted events/payloads to the latest `handler`.
 */
export function useGestureEvent(
  ref: RefObject<Element | null>,
  kind: IGestureKind,
  handler: (detail?: unknown) => void,
  options?: IGestureOptions
): void {
  /** Ref holding the latest handler without re-attaching DOM listeners on every render. */
  const latest = useRef(handler)
  latest.current = handler

  useEffect(() => {
    if (options?.enabled === false) return
    /** Observed DOM element. */
    const el = ref.current
    if (el === null) return
    return createGestureController(el, kind, latest, options)
  }, [ref, kind, options?.ms, options?.threshold, options?.direction, options?.enabled])
}
