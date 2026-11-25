/**
 * Browser gesture & modifier controllers (`framework/browser/gestures.ts`, Browser R1): Implements
 * `OutsideClickWatcher`, `LongpressController`, `SwipeController`, `DragController`,
 * `matchesExactModifiers`, and `exactFilter` with zero nested callbacks and explicit `#` state.
 */
import type { IHandler } from './modifiers.ts'

/** Supported keyboard modifier key names for `exact` filtering. */
export type IModifierKey = 'shift' | 'ctrl' | 'alt' | 'meta'

/** Cardinal swipe/drag direction names. */
export type ISwipeDirection = 'left' | 'right' | 'up' | 'down'

/** Gesture attachment kinds wired through `useGestureEvent`. */
export type IGestureKind = 'outside' | 'longpress' | 'swipe' | 'drag'

/** Normalized payload emitted by `longpress`, `swipe`, and `drag` controllers. */
export type IGesturePayload = {
  readonly dx: number
  readonly dy: number
  readonly direction?: ISwipeDirection
  readonly phase?: 'start' | 'move' | 'end'
  readonly x?: number
  readonly y?: number
}

/** Optional configuration accepted by gesture controllers. */
export type IGestureOptions = {
  readonly ms?: number
  readonly threshold?: number
  readonly direction?: ISwipeDirection
  readonly enabled?: boolean
}

/** Event shape inspected by `matchesExactModifiers`. */
type IModifierKeyEvent = {
  readonly shiftKey?: boolean
  readonly ctrlKey?: boolean
  readonly altKey?: boolean
  readonly metaKey?: boolean
}

/** Computes the dominant cardinal direction from a pointer delta `(dx, dy)`. */
function resolveDirection(dx: number, dy: number): ISwipeDirection | undefined {
  if (dx === 0 && dy === 0) return undefined
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

/**
 * True when an event's modifier flags (`shift`, `ctrl`, `alt`, `meta`) match `keys` exactly with no
 * extra modifier keys held down.
 */
export function matchesExactModifiers(ev: unknown, keys: readonly IModifierKey[] = []): boolean {
  /** Candidate DOM or synthetic event exposing modifier booleans. */
  const event = ev as IModifierKeyEvent | undefined
  if (!event || typeof event !== 'object') return false
  /** Expected pressed modifier keys for O(1) lookup. */
  const expected = new Set<IModifierKey>(keys)
  if (Boolean(event.shiftKey) !== expected.has('shift')) return false
  if (Boolean(event.ctrlKey) !== expected.has('ctrl')) return false
  if (Boolean(event.altKey) !== expected.has('alt')) return false
  if (Boolean(event.metaKey) !== expected.has('meta')) return false
  return true
}

/** Modifier wrapper running `handler` only when pressed modifier keys match `keys` exactly. */
export function exactFilter(handler: IHandler, keys: readonly IModifierKey[] = []): IHandler {
  return (detail) => {
    if (!matchesExactModifiers(detail, keys)) return
    handler(detail)
  }
}

/** Watches document `pointerdown` events outside a target element and invokes `handler`. */
export class OutsideClickWatcher {
  /** Element defining the "inside" DOM boundary. */
  readonly #element: Element
  /** Listener invoked when a pointerdown occurs outside `#element`. */
  readonly #handler: IHandler
  /** True while document listener is attached. */
  #active = false

  /** Attaches the outside pointerdown watcher on `document`. */
  constructor(element: Element, handler: IHandler) {
    this.#element = element
    this.#handler = handler
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', this.#onPointerDown, true)
      this.#active = true
    }
  }

  /** Fires `#handler` whenever a document pointerdown target lies outside `#element`. */
  #onPointerDown = (event: PointerEvent): void => {
    /** Event target node checked against `#element`. */
    const target = event.target
    if (target instanceof Node && this.#element.contains(target)) return
    this.#handler(event)
  }

  /** Detaches the document pointerdown listener. */
  dispose = (): void => {
    if (!this.#active) return
    this.#active = false
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this.#onPointerDown, true)
    }
  }
}

/** Detects pointer hold gestures exceeding `ms` milliseconds within a movement `threshold`. */
export class LongpressController {
  /** Observed DOM element. */
  readonly #element: Element
  /** Listener invoked with `{ dx, dy, x, y }` when longpress completes. */
  readonly #handler: (detail: IGesturePayload) => void
  /** Hold duration in milliseconds before firing. */
  readonly #ms: number
  /** Maximum pointer travel in pixels before cancelling the hold. */
  readonly #threshold: number
  /** Pending timeout handle, if a press is active. */
  #timer: ReturnType<typeof setTimeout> | undefined
  /** Initial pointer X coordinate. */
  #startX = 0
  /** Initial pointer Y coordinate. */
  #startY = 0
  /** Latest pointer X coordinate. */
  #lastX = 0
  /** Latest pointer Y coordinate. */
  #lastY = 0

  /** Attaches pointer listeners to `element` to detect longpress gestures. */
  constructor(
    element: Element,
    handler: (detail: IGesturePayload) => void,
    options?: IGestureOptions
  ) {
    this.#element = element
    this.#handler = handler
    this.#ms = options?.ms ?? 500
    this.#threshold = options?.threshold ?? 10
    element.addEventListener('pointerdown', this.#onPointerDown as EventListener)
    element.addEventListener('pointermove', this.#onPointerMove as EventListener)
    element.addEventListener('pointerup', this.#cancel as EventListener)
    element.addEventListener('pointercancel', this.#cancel as EventListener)
  }

  /** Starts the hold timer on pointerdown. */
  #onPointerDown = (event: PointerEvent): void => {
    this.#cancel()
    this.#startX = event.clientX
    this.#startY = event.clientY
    this.#lastX = event.clientX
    this.#lastY = event.clientY
    this.#timer = setTimeout(this.#onTimer, this.#ms)
  }

  /** Cancels the hold if pointer travel exceeds `#threshold`. */
  #onPointerMove = (event: PointerEvent): void => {
    if (this.#timer === undefined) return
    this.#lastX = event.clientX
    this.#lastY = event.clientY
    /** Delta from press origin. */
    const dx = event.clientX - this.#startX
    const dy = event.clientY - this.#startY
    if (Math.hypot(dx, dy) > this.#threshold) this.#cancel()
  }

  /** Fires `#handler` when the longpress duration elapses without cancellation. */
  #onTimer = (): void => {
    this.#timer = undefined
    this.#handler({
      dx: this.#lastX - this.#startX,
      dy: this.#lastY - this.#startY,
      x: this.#lastX,
      y: this.#lastY
    })
  }

  /** Clears any active longpress timer. */
  #cancel = (): void => {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
  }

  /** Removes pointer listeners and clears any pending timer. */
  dispose = (): void => {
    this.#cancel()
    this.#element.removeEventListener('pointerdown', this.#onPointerDown as EventListener)
    this.#element.removeEventListener('pointermove', this.#onPointerMove as EventListener)
    this.#element.removeEventListener('pointerup', this.#cancel as EventListener)
    this.#element.removeEventListener('pointercancel', this.#cancel as EventListener)
  }
}

/** Detects directional swipe gestures on `element` and emits `{ dx, dy, direction }`. */
export class SwipeController {
  /** Observed DOM element. */
  readonly #element: Element
  /** Listener invoked when a qualifying swipe ends. */
  readonly #handler: (detail: IGesturePayload) => void
  /** Minimum pixel distance required to recognize a swipe. */
  readonly #threshold: number
  /** Optional required direction filter. */
  readonly #direction: ISwipeDirection | undefined
  /** Whether a pointer interaction is currently active. */
  #tracking = false
  /** Initial pointer X coordinate. */
  #startX = 0
  /** Initial pointer Y coordinate. */
  #startY = 0

  /** Attaches pointer listeners to detect swipes on `element`. */
  constructor(
    element: Element,
    handler: (detail: IGesturePayload) => void,
    options?: IGestureOptions
  ) {
    this.#element = element
    this.#handler = handler
    this.#threshold = options?.threshold ?? 30
    this.#direction = options?.direction
    element.addEventListener('pointerdown', this.#onPointerDown as EventListener)
    element.addEventListener('pointerup', this.#onPointerUp as EventListener)
    element.addEventListener('pointercancel', this.#onCancel as EventListener)
  }

  /** Records the starting coordinates of a potential swipe. */
  #onPointerDown = (event: PointerEvent): void => {
    this.#tracking = true
    this.#startX = event.clientX
    this.#startY = event.clientY
  }

  /** Computes swipe distance and direction on pointer release. */
  #onPointerUp = (event: PointerEvent): void => {
    if (!this.#tracking) return
    this.#tracking = false
    /** Horizontal and vertical displacement in pixels. */
    const dx = event.clientX - this.#startX
    const dy = event.clientY - this.#startY
    if (Math.hypot(dx, dy) < this.#threshold) return
    /** Dominant cardinal direction of the swipe. */
    const direction = resolveDirection(dx, dy)
    if (this.#direction !== undefined && direction !== this.#direction) return
    this.#handler({ dx, dy, direction, x: event.clientX, y: event.clientY })
  }

  /** Resets tracking on pointer cancellation. */
  #onCancel = (): void => {
    this.#tracking = false
  }

  /** Detaches all swipe pointer listeners. */
  dispose = (): void => {
    this.#tracking = false
    this.#element.removeEventListener('pointerdown', this.#onPointerDown as EventListener)
    this.#element.removeEventListener('pointerup', this.#onPointerUp as EventListener)
    this.#element.removeEventListener('pointercancel', this.#onCancel as EventListener)
  }
}

/** Tracks pointer drag gestures and emits `{ dx, dy, direction, phase, x, y }`. */
export class DragController {
  /** Observed DOM element initiating the drag. */
  readonly #element: Element
  /** Listener invoked on drag movement and completion. */
  readonly #handler: (detail: IGesturePayload) => void
  /** Minimum movement threshold before drag begins. */
  readonly #threshold: number
  /** True while pointer is pressed down. */
  #pressed = false
  /** True once movement crossed `#threshold`. */
  #dragging = false
  /** Drag origin X coordinate. */
  #startX = 0
  /** Drag origin Y coordinate. */
  #startY = 0

  /** Attaches drag start listener to `element`. */
  constructor(
    element: Element,
    handler: (detail: IGesturePayload) => void,
    options?: IGestureOptions
  ) {
    this.#element = element
    this.#handler = handler
    this.#threshold = options?.threshold ?? 0
    element.addEventListener('pointerdown', this.#onPointerDown as EventListener)
  }

  /** Begins pointer tracking and attaches global move/up listeners. */
  #onPointerDown = (event: PointerEvent): void => {
    this.#pressed = true
    this.#dragging = false
    this.#startX = event.clientX
    this.#startY = event.clientY
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this.#onPointerMove)
      window.addEventListener('pointerup', this.#onPointerUp)
      window.addEventListener('pointercancel', this.#onPointerUp)
    }
  }

  /** Emits drag movement updates once `#threshold` is met. */
  #onPointerMove = (event: PointerEvent): void => {
    if (!this.#pressed) return
    /** Displacement from drag origin. */
    const dx = event.clientX - this.#startX
    const dy = event.clientY - this.#startY
    if (!this.#dragging) {
      if (Math.hypot(dx, dy) < this.#threshold) return
      this.#dragging = true
    }
    this.#handler({
      dx,
      dy,
      direction: resolveDirection(dx, dy),
      phase: 'move',
      x: event.clientX,
      y: event.clientY
    })
  }

  /** Finalizes an active drag and detaches global listeners. */
  #onPointerUp = (event: PointerEvent): void => {
    if (!this.#pressed) return
    /** Whether a drag had crossed threshold before release. */
    const wasDragging = this.#dragging
    this.#pressed = false
    this.#dragging = false
    this.#detachWindowListeners()
    if (!wasDragging) return
    /** Final displacement from drag origin. */
    const dx = event.clientX - this.#startX
    const dy = event.clientY - this.#startY
    this.#handler({
      dx,
      dy,
      direction: resolveDirection(dx, dy),
      phase: 'end',
      x: event.clientX,
      y: event.clientY
    })
  }

  /** Removes temporary global pointer listeners. */
  #detachWindowListeners(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this.#onPointerMove)
      window.removeEventListener('pointerup', this.#onPointerUp)
      window.removeEventListener('pointercancel', this.#onPointerUp)
    }
  }

  /** Detaches all drag listeners. */
  dispose = (): void => {
    this.#pressed = false
    this.#dragging = false
    this.#detachWindowListeners()
    this.#element.removeEventListener('pointerdown', this.#onPointerDown as EventListener)
  }
}
