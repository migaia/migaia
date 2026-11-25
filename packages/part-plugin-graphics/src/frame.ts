/** One frame of the shared loop. */
export type IFrameTick = (time: number) => void

/**
 * The page's single `requestAnimationFrame` loop. Subscribers are kept in a Set (add and remove
 * O(1)); the loop stops when nobody subscribes. `requests` counts frames requested (tests assert
 * one per frame).
 */
export class FrameScheduler {
  /** Subscribers. */
  readonly #ticks = new Set<IFrameTick>()
  /** Pending frame request, if any. */
  #pending: number | undefined
  /** Frames requested so far. */
  requests = 0
  /** Frames run so far. */
  ticks = 0

  /** Adds a subscriber; returns its removal. */
  subscribe(tick: IFrameTick): () => void {
    this.#ticks.add(tick)
    this.#request()
    return () => this.#unsubscribe(tick)
  }

  /** Number of subscribers. */
  get size(): number {
    return this.#ticks.size
  }

  /** Requests the next frame when there are subscribers and none is pending. */
  #request(): void {
    if (this.#pending !== undefined || this.#ticks.size === 0) return
    this.requests += 1
    this.#pending = requestAnimationFrame((time) => this.#run(time))
  }

  /** Runs every subscriber, then requests the next frame. */
  #run(time: number): void {
    this.#pending = undefined
    this.ticks += 1
    for (const tick of this.#ticks) tick(time)
    this.#request()
  }

  /** Removes a subscriber; the last removal cancels the pending frame. */
  #unsubscribe(tick: IFrameTick): void {
    this.#ticks.delete(tick)
    if (this.#ticks.size > 0 || this.#pending === undefined) return
    cancelAnimationFrame(this.#pending)
    this.#pending = undefined
  }
}

/** The shared scheduler of the page. */
export const frames = new FrameScheduler()

/** Whether the system asks for reduced motion. */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
