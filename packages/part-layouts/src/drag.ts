/**
 * Pointer-drag session controller for `layout:splitter` (`plugins/layout/drag.ts`): Handles
 * `pointermove`, `pointerup`, and `pointercancel` via `EventListenerObject` so dragging updates and
 * persists sidebar width without `bind` or nested closures.
 */
import type { LayoutController } from './runtime.ts'

/** Resize notification detail emitted when a splitter drag updates width. */
export type ISplitterResizeDetail = {
  readonly regionId: string
  readonly width: number
}

/** Callback invoked when a splitter updates the target region width. */
export type ISplitterResizeHandler = (detail: ISplitterResizeDetail) => void

/**
 * Tracks one active pointer drag on a vertical layout splitter. Implements DOM
 * `EventListenerObject` (`handleEvent`) for clean listener disposal.
 */
export class SplitterDragSession {
  /** Owning layout controller updated on pointer movement. */
  readonly #controller: LayoutController
  /** Target region identifier being resized (typically `'sidebar'`). */
  readonly #regionId: string
  /** Pointer X coordinate recorded when the drag started. */
  readonly #startX: number
  /** Region pixel width recorded when the drag started. */
  readonly #startWidth: number
  /** Optional resize callback notified after width changes. */
  readonly #onResize: ISplitterResizeHandler | undefined
  /** Splitter element that optionally holds pointer capture. */
  readonly #captureTarget: HTMLElement | undefined
  /** Pointer identifier captured on `pointerdown`. */
  readonly #pointerId: number
  /** Guards against duplicate disposal on overlapping pointer end events. */
  #disposed = false

  /** Begins listening to global pointer events for an active splitter drag. */
  constructor(
    controller: LayoutController,
    regionId: string,
    startX: number,
    startWidth: number,
    pointerId: number,
    captureTarget: HTMLElement | undefined,
    onResize?: ISplitterResizeHandler
  ) {
    this.#controller = controller
    this.#regionId = regionId
    this.#startX = startX
    this.#startWidth = startWidth
    this.#pointerId = pointerId
    this.#captureTarget = captureTarget
    this.#onResize = onResize

    if (captureTarget !== undefined && typeof captureTarget.setPointerCapture === 'function') {
      try {
        captureTarget.setPointerCapture(pointerId)
      } catch {
        /* ignore synthetic pointer events without an active browser pointer */
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this)
      window.addEventListener('pointerup', this)
      window.addEventListener('pointercancel', this)
    }
  }

  /** Processes global `pointermove`, `pointerup`, and `pointercancel` events for this drag session. */
  handleEvent(event: Event): void {
    if (this.#disposed) return
    if (event.type === 'pointermove') {
      /** Narrowed pointer move event carrying current horizontal coordinate. */
      const moveEvent = event as PointerEvent
      /** Horizontal pointer displacement in pixels since drag start. */
      const delta = moveEvent.clientX - this.#startX
      /** Clamped and persisted width applied to the target region. */
      const nextWidth = this.#controller.setSize(this.#regionId, this.#startWidth + delta)
      this.#onResize?.({ regionId: this.#regionId, width: nextWidth })
      return
    }
    if (event.type === 'pointerup' || event.type === 'pointercancel') {
      this.dispose()
    }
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
    if (
      this.#captureTarget !== undefined &&
      typeof this.#captureTarget.releasePointerCapture === 'function'
    ) {
      try {
        if (this.#captureTarget.hasPointerCapture?.(this.#pointerId)) {
          this.#captureTarget.releasePointerCapture(this.#pointerId)
        }
      } catch {
        /* ignore pointer capture release failures after synthetic events */
      }
    }
  }
}
