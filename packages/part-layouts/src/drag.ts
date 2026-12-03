/**
 * Pointer-drag session shared by every layout splitter (`layout:splitter` and
 * `layout:scale-region`): listens to `pointermove`, `pointerup` and `pointercancel` on `window` via
 * `EventListenerObject`, turns pointer travel along one axis into a clamped size, and reports it
 * through `onSize`. This is the only module of the plugin that listens to pointer movement.
 */

/** Resize notification detail emitted when a splitter changes a region size. */
export type ISplitterResizeDetail = {
  readonly regionId: string
  readonly width: number
}

/** Callback invoked when a splitter updates the target region size. */
export type ISplitterResizeHandler = (detail: ISplitterResizeDetail) => void

/** Axis a splitter resizes along: `x` reads `clientX` (width), `y` reads `clientY` (height). */
export type ISplitterAxis = 'x' | 'y'

/**
 * Edge of the region the separator sits on: `end` (right/bottom edge, dragging right/down grows the
 * region) or `start` (left/top edge of a right- or bottom-docked region, dragging left/up grows
 * it).
 */
export type ISplitterEdge = 'start' | 'end'

/** Options of one drag session. */
export type ISplitterDragSessionOptions = {
  /** Axis to follow; defaults to `x`. */
  readonly axis?: ISplitterAxis
  /** Edge the separator sits on; defaults to `end`. */
  readonly edge?: ISplitterEdge
  /** Pointer coordinate along the axis when the drag started. */
  readonly startCoord: number
  /** Region size in pixels when the drag started. */
  readonly startSize: number
  /** Lower pixel bound applied before `onSize`, when given. */
  readonly min?: number
  /** Upper pixel bound applied before `onSize`, when given. */
  readonly max?: number
  /** Pointer captured on the separator, when the browser reports one. */
  readonly pointerId?: number
  /** Separator element that holds pointer capture during the drag. */
  readonly captureTarget?: HTMLElement
  /** Receives every clamped size the drag produces. */
  readonly onSize: (nextSize: number) => void
}

/** Clamps `size` into the optional `[min, max]` bounds and rounds it to whole pixels. */
export function clampSplitterSize(size: number, min?: number, max?: number): number {
  /** Size after the lower bound. */
  const low = min === undefined ? size : Math.max(min, size)
  return Math.round(max === undefined ? low : Math.min(max, low))
}

/**
 * Tracks one active pointer drag on a splitter separator. Implements DOM `EventListenerObject`
 * (`handleEvent`) so disposal removes exactly the listeners it added; it ends on `pointerup`,
 * `pointercancel` or `dispose()`, and ignores events after that.
 */
export class SplitterDragSession {
  /** Session options fixed when the drag started. */
  readonly #options: ISplitterDragSessionOptions
  /** Guards against duplicate disposal on overlapping pointer end events. */
  #disposed = false

  /** Captures the pointer on the separator and begins listening to global pointer events. */
  constructor(options: ISplitterDragSessionOptions) {
    this.#options = options
    /** Separator that should hold pointer capture. */
    const target = options.captureTarget
    if (
      target !== undefined &&
      options.pointerId !== undefined &&
      typeof target.setPointerCapture === 'function'
    ) {
      try {
        target.setPointerCapture(options.pointerId)
      } catch {
        // Synthetic pointer events carry no active browser pointer; dragging still works through
        // the window listeners below, so there is nothing to report.
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this)
      window.addEventListener('pointerup', this)
      window.addEventListener('pointercancel', this)
    }
  }

  /** Processes global `pointermove`, `pointerup`, and `pointercancel` events for this drag. */
  handleEvent(event: Event): void {
    if (this.#disposed) return
    if (event.type === 'pointermove') {
      this.#options.onSize(this.#sizeAt(event as PointerEvent))
      return
    }
    if (event.type === 'pointerup' || event.type === 'pointercancel') this.dispose()
  }

  /** Detaches all global pointer listeners and releases any held pointer capture. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this)
      window.removeEventListener('pointerup', this)
      window.removeEventListener('pointercancel', this)
    }
    /** Separator that may hold pointer capture. */
    const target = this.#options.captureTarget
    /** Captured pointer id. */
    const pointerId = this.#options.pointerId
    if (target === undefined || pointerId === undefined) return
    if (typeof target.releasePointerCapture !== 'function') return
    try {
      if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId)
    } catch {
      // The browser already dropped the capture (synthetic events); nothing is left to release.
    }
  }

  /** Clamped size for the pointer position of `event`, following the axis and edge. */
  #sizeAt(event: PointerEvent): number {
    /** Session options. */
    const options = this.#options
    /** Pointer coordinate along the session axis. */
    const coord = options.axis === 'y' ? event.clientY : event.clientX
    /** Signed travel; a start-edge separator grows the region when moved towards the start. */
    const travel =
      options.edge === 'start' ? options.startCoord - coord : coord - options.startCoord
    return clampSplitterSize(options.startSize + travel, options.min, options.max)
  }
}
