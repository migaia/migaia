/**
 * Shared browser observer pool (`framework/browser/`): Manages `IntersectionObserver`,
 * `ResizeObserver`, `MutationObserver`, window resize/scroll, and CSS `media-query` subscriptions.
 */
import { watchMediaQuery } from './env.ts'

/** Browser-native observer source names supported by `ObserverPool`. */
export type IObserverSource =
  | 'visible'
  | 'hidden'
  | 'reach-end'
  | 'resize'
  | 'mutate'
  | 'window-resize'
  | 'window-scroll'
  | 'media-query'

/** Options configuring IntersectionObserver, media-query, and dynamic `enabled` state. */
export type IObserverOptions = {
  readonly threshold?: number
  readonly rootMargin?: string
  readonly query?: string
  readonly enabled?: boolean
}

/** Resize listener payload delivered by `ObserverPool`. */
type IResizeDetail = {
  readonly width: number
  readonly height: number
}

/** Named window event watcher avoiding nested/local function declarations inside `ObserverPool`. */
class WindowEventWatcher {
  /** Window DOM event name (`resize` or `scroll`). */
  readonly #eventName: 'resize' | 'scroll'
  /** Listener receiving normalized window dimensions or scroll offsets. */
  readonly #listener: (detail: unknown) => void

  /** Attaches the window listener immediately. */
  constructor(eventName: 'resize' | 'scroll', listener: (detail: unknown) => void) {
    this.#eventName = eventName
    this.#listener = listener
    if (typeof window !== 'undefined') {
      window.addEventListener(
        eventName,
        this.#onEvent,
        eventName === 'scroll' ? { passive: true } : undefined
      )
    }
  }

  /** Emits current viewport or scroll coordinates to `#listener`. */
  #onEvent = (): void => {
    if (typeof window === 'undefined') return
    if (this.#eventName === 'resize') {
      this.#listener({ width: window.innerWidth, height: window.innerHeight })
    } else {
      this.#listener({ scrollX: window.scrollX, scrollY: window.scrollY })
    }
  }

  /** Removes the window event listener. */
  dispose = (): void => {
    if (typeof window !== 'undefined') {
      window.removeEventListener(this.#eventName, this.#onEvent)
    }
  }
}

/** Shared observer pool managing DOM observers, window events, and media query subscriptions. */
export class ObserverPool {
  /** Shared `ResizeObserver` instance lazily allocated on first resize subscription. */
  #resizeObserver: ResizeObserver | undefined
  /** Active resize listeners grouped by observed DOM element. */
  readonly #resizeMap = new Map<Element, Set<(detail: IResizeDetail) => void>>()

  /** Dispatches batched resize entries to registered element listeners. */
  #handleResize = (entries: ResizeObserverEntry[]): void => {
    for (const entry of entries) {
      /** Listener set registered for this resized target element. */
      const listeners = this.#resizeMap.get(entry.target)
      if (!listeners) continue
      /** Normalized box dimensions from `contentRect`. */
      const detail: IResizeDetail = {
        width: entry.contentRect.width,
        height: entry.contentRect.height
      }
      for (const listener of listeners) listener(detail)
    }
  }

  /** Observes an element or window/media source for declarative observer events. */
  observe(
    element: Element | null,
    source: IObserverSource,
    listener: (detail: unknown) => void,
    options?: IObserverOptions
  ): () => void {
    if (source === 'window-resize') return new WindowEventWatcher('resize', listener).dispose
    if (source === 'window-scroll') return new WindowEventWatcher('scroll', listener).dispose
    if (source === 'media-query')
      return watchMediaQuery(options?.query ?? '(prefers-color-scheme: dark)', listener)
    if (element === null) return () => {}
    if (source === 'resize')
      return this.#observeResize(element, listener as (detail: IResizeDetail) => void)
    if (source === 'mutate') return this.#observeMutate(element, listener)
    return this.#observeIntersection(element, source, listener, options)
  }

  /** Attaches a resize listener backed by the pool's shared `ResizeObserver`. */
  #observeResize(element: Element, listener: (detail: IResizeDetail) => void): () => void {
    if (!this.#resizeObserver && typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(this.#handleResize)
    }
    /** Per-element listener set in `#resizeMap`. */
    const set = this.#resizeMap.get(element) ?? new Set<(detail: IResizeDetail) => void>()
    set.add(listener)
    this.#resizeMap.set(element, set)
    this.#resizeObserver?.observe(element)
    return () => {
      set.delete(listener)
      if (set.size === 0) {
        this.#resizeMap.delete(element)
        this.#resizeObserver?.unobserve(element)
      }
    }
  }

  /** Attaches a `MutationObserver` reporting mutation batch counts. */
  #observeMutate(element: Element, listener: (detail: unknown) => void): () => void {
    if (typeof MutationObserver === 'undefined') return () => {}
    /** Dedicated mutation observer for this subscription. */
    const mo = new MutationObserver((records) => listener({ count: records.length }))
    mo.observe(element, { childList: true, subtree: true, attributes: true, characterData: true })
    return () => mo.disconnect()
  }

  /** Attaches an `IntersectionObserver` for `visible`, `hidden`, or `reach-end`. */
  #observeIntersection(
    element: Element,
    source: 'visible' | 'hidden' | 'reach-end',
    listener: (detail: unknown) => void,
    options?: IObserverOptions
  ): () => void {
    if (typeof IntersectionObserver === 'undefined') return () => {}
    /** Visibility ratio threshold. */
    const threshold = options?.threshold ?? (source === 'reach-end' ? 0 : 0.1)
    /** Previous visibility state for edge-triggered `visible` and `hidden` notifications. */
    let wasVisible = false
    /** Dedicated intersection observer for this subscription. */
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          /** Current visibility according to threshold. */
          const visible = entry.isIntersecting && entry.intersectionRatio >= threshold
          if (source === 'visible' && visible && !wasVisible)
            listener({ ratio: entry.intersectionRatio })
          if (source === 'hidden' && !visible && wasVisible)
            listener({ ratio: entry.intersectionRatio })
          if (source === 'reach-end' && entry.isIntersecting) listener({})
          wasVisible = visible
        }
      },
      { threshold, rootMargin: options?.rootMargin }
    )
    io.observe(element)
    return () => io.disconnect()
  }
}

/** Singleton shared observer pool for generated browser code. */
export const observerPool = new ObserverPool()
