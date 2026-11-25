/**
 * Shared single-loop animation frame scheduler (`FrameScheduler`) and reduced-motion query for
 * `graphics:*` parts. Keeps all active graphics canvases synchronized on one
 * `requestAnimationFrame`.
 */

/** Single frame callback invoked with the high-resolution timestamp in milliseconds. */
export type IFrameTick = (time: number) => void

/**
 * Page-wide single `requestAnimationFrame` loop. Subscribers are stored in a Set for O(1) add and
 * remove; the animation loop halts automatically when the last subscriber unsubscribes.
 */
export class FrameScheduler {
  /** Registered frame subscribers invoked in insertion order each tick. */
  readonly #ticks = new Set<IFrameTick>()
  /** Pending `requestAnimationFrame` handle, or `undefined` when idle. */
  #pending: number | undefined
  /** Total number of animation frames requested since instantiation. */
  requests = 0
  /** Total number of animation frames executed since instantiation. */
  ticks = 0

  /** Subscribes `tick` to the shared loop and returns an idempotent unsubscribe callback. */
  subscribe(tick: IFrameTick): () => void {
    this.#ticks.add(tick)
    this.#request()
    return () => this.#unsubscribe(tick)
  }

  /** Number of currently active subscribers. */
  get size(): number {
    return this.#ticks.size
  }

  /** Schedules the next animation frame when subscribers exist and no frame is pending. */
  #request(): void {
    if (this.#pending !== undefined || this.#ticks.size === 0) return
    if (typeof requestAnimationFrame !== 'function') return
    this.requests += 1
    this.#pending = requestAnimationFrame((time) => this.#run(time))
  }

  /** Executes every subscriber for the current frame and schedules the next frame if needed. */
  #run(time: number): void {
    this.#pending = undefined
    this.ticks += 1
    for (const tick of this.#ticks) tick(time)
    this.#request()
  }

  /** Removes `tick` from the subscriber set and cancels any pending frame if none remain. */
  #unsubscribe(tick: IFrameTick): void {
    this.#ticks.delete(tick)
    if (this.#ticks.size > 0 || this.#pending === undefined) return
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.#pending)
    this.#pending = undefined
  }
}

/** Shared singleton frame scheduler used by all `graphics:*` canvas parts. */
export const frames = new FrameScheduler()

/** Returns true when the host environment requests reduced motion. */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
