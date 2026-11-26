/**
 * Shared single-loop animation frame scheduler (`FrameScheduler`) and reduced-motion query for
 * `graphics:*` parts. Keeps all active graphics canvases synchronized on one
 * `requestAnimationFrame` with visibility pause, off-screen `IntersectionObserver` pause, and a
 * per-frame execution budget guard.
 */

/** Single frame callback invoked with the high-resolution timestamp in milliseconds. */
export type IFrameTick = (time: number) => void

/** Per-frame execution time budget in milliseconds before deferring remaining callbacks. */
const DEFAULT_FRAME_BUDGET_MS = 12

/**
 * Page-wide single `requestAnimationFrame` loop. Subscribers are stored in a Set for O(1) add and
 * remove; the animation loop halts automatically when the last subscriber unsubscribes or when the
 * document becomes hidden.
 */
export class FrameScheduler {
  /** Registered frame subscribers invoked in insertion order each tick. */
  readonly #ticks = new Set<IFrameTick>()
  /** Pending `requestAnimationFrame` handle, or `undefined` when idle. */
  #pending: number | undefined
  /** Whether the document visibility listener is currently attached. */
  #visibilityAttached = false
  /** Reusable listener object for `document` `visibilitychange` events. */
  readonly #visibilityListener = {
    handleEvent: (): void => this.#handleVisibilityChange()
  }
  /** Total number of animation frames requested since instantiation. */
  requests = 0
  /** Total number of animation frames executed since instantiation. */
  ticks = 0
  /** Per-frame time budget in milliseconds. */
  budgetMs = DEFAULT_FRAME_BUDGET_MS

  /** Subscribes `tick` to the shared loop and returns an idempotent unsubscribe callback. */
  subscribe(tick: IFrameTick): () => void {
    this.#ticks.add(tick)
    this.#attachVisibility()
    this.#request()
    return () => this.#unsubscribe(tick)
  }

  /**
   * Subscribes `tick` only while `element` is intersecting the viewport, the document is visible,
   * and reduced motion is not active. Returns an idempotent cleanup callback.
   */
  subscribeVisible(element: Element | null, tick: IFrameTick): () => void {
    if (prefersReducedMotion()) return () => {}
    if (element === null || typeof IntersectionObserver !== 'function') {
      return this.subscribe(tick)
    }
    /** Active scheduler unsubscribe handle while the element is visible on screen. */
    let unsub: (() => void) | undefined = this.subscribe(tick)
    /** Observer toggling subscription as the element enters or leaves the viewport. */
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting)
      if (visible && unsub === undefined && !prefersReducedMotion()) {
        unsub = this.subscribe(tick)
      } else if (!visible && unsub !== undefined) {
        unsub()
        unsub = undefined
      }
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      unsub?.()
      unsub = undefined
    }
  }

  /** Number of currently active subscribers. */
  get size(): number {
    return this.#ticks.size
  }

  /** Attaches the singleton document visibility listener once while subscribers exist. */
  #attachVisibility(): void {
    if (this.#visibilityAttached || typeof document === 'undefined') return
    document.addEventListener('visibilitychange', this.#visibilityListener)
    this.#visibilityAttached = true
  }

  /** Detaches the document visibility listener when no subscribers remain. */
  #detachVisibility(): void {
    if (!this.#visibilityAttached || typeof document === 'undefined') return
    document.removeEventListener('visibilitychange', this.#visibilityListener)
    this.#visibilityAttached = false
  }

  /** Pauses or resumes the shared frame loop when tab visibility changes. */
  #handleVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      if (this.#pending !== undefined && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.#pending)
        this.#pending = undefined
      }
      return
    }
    this.#request()
  }

  /** Schedules the next animation frame when subscribers exist, tab is visible, and idle. */
  #request(): void {
    if (this.#pending !== undefined || this.#ticks.size === 0) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (typeof requestAnimationFrame !== 'function') return
    this.requests += 1
    this.#pending = requestAnimationFrame((time) => this.#run(time))
  }

  /** Executes subscribers within the frame-time budget and schedules the next frame if needed. */
  #run(time: number): void {
    this.#pending = undefined
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    this.ticks += 1
    /** Frame start timestamp for budget enforcement. */
    const start = typeof performance !== 'undefined' ? performance.now() : time
    /** Snapshot avoids mutation hazards if a subscriber unsubscribes mid-tick. */
    const snapshot = Array.from(this.#ticks)
    for (let i = 0; i < snapshot.length; i += 1) {
      const tick = snapshot[i]
      if (!this.#ticks.has(tick)) continue
      tick(time)
      if (i + 1 < snapshot.length && typeof performance !== 'undefined') {
        if (performance.now() - start > this.budgetMs) break
      }
    }
    this.#request()
  }

  /** Removes `tick` from the subscriber set and cancels any pending frame if none remain. */
  #unsubscribe(tick: IFrameTick): void {
    this.#ticks.delete(tick)
    if (this.#ticks.size > 0) return
    if (this.#pending !== undefined && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.#pending)
      this.#pending = undefined
    }
    this.#detachVisibility()
  }
}

/** Shared singleton frame scheduler used by all `graphics:*` canvas parts. */
export const frames = new FrameScheduler()

/** Returns true when the host environment requests reduced motion. */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
