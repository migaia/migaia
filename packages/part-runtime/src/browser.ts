/**
 * Browser native primitives for generated code, reusing `@migaia/utils` primitives (`debounce`,
 * `throttle`, `yieldToHost`, `noop`) instead of re-implementing utilities.
 */
import { noop } from '@migaia/utils/function'
import {
  debounce as utilsDebounce,
  throttle as utilsThrottle,
  yieldToHost
} from '@migaia/utils/scheduler'

/** Schedules `fn` to run after `ms` of inactivity (delegates to `@migaia/utils/scheduler`). */
export function debounce<A extends unknown[]>(
  fn: (...args: A) => unknown,
  ms: number
): (...args: A) => void {
  /** Controlled debounced function from `@migaia/utils/scheduler`. */
  const controlled = utilsDebounce(fn, ms)
  return (...args: A) => {
    controlled(...args)
  }
}

/**
 * Runs `fn` at most once per `ms` window on the leading edge (delegates to
 * `@migaia/utils/scheduler`).
 */
export function throttle<A extends unknown[]>(
  fn: (...args: A) => unknown,
  ms: number
): (...args: A) => void {
  /** Controlled leading-edge throttled function from `@migaia/utils/scheduler`. */
  const controlled = utilsThrottle(fn, ms, {
    leading: true,
    trailing: false
  })
  return (...args: A) => {
    controlled(...args)
  }
}

/** Runs `fn` only on the first invocation. */
export function once<A extends unknown[]>(fn: (...args: A) => unknown): (...args: A) => void {
  /** Whether `fn` has already executed. */
  let done = false
  return (...args: A) => {
    if (done) return
    done = true
    void fn(...args)
  }
}

/** Calls `preventDefault()` when the first argument is a DOM-like event, then forwards to `fn`. */
export function prevent<A extends unknown[]>(fn: (...args: A) => unknown): (...args: A) => void {
  return (...args: A) => {
    ;(args[0] as { preventDefault?: () => void } | undefined)?.preventDefault?.()
    void fn(...args)
  }
}

/** Calls `stopPropagation()` when the first argument is a DOM-like event, then forwards to `fn`. */
export function stop<A extends unknown[]>(fn: (...args: A) => unknown): (...args: A) => void {
  return (...args: A) => {
    ;(args[0] as { stopPropagation?: () => void } | undefined)?.stopPropagation?.()
    void fn(...args)
  }
}

/** Runs `fn` only when `event.target === event.currentTarget`. */
export function selfOnly<A extends unknown[]>(fn: (...args: A) => unknown): (...args: A) => void {
  return (...args: A) => {
    /** Event object candidate. */
    const ev = args[0] as { target?: unknown; currentTarget?: unknown } | undefined
    if (ev && ev.target !== ev.currentTarget) return
    void fn(...args)
  }
}

/** Runs `fn` only when a keyboard event matches `key`. */
export function keyFilter<A extends unknown[]>(
  fn: (...args: A) => unknown,
  key: string
): (...args: A) => void {
  return (...args: A) => {
    /** Keyboard event candidate. */
    const ev = args[0] as { key?: string } | undefined
    if (ev && ev.key !== key) return
    void fn(...args)
  }
}

/** Supported browser scheduling modes for event-chain steps. */
export type IScheduleMode = 'sync' | 'microtask' | 'task' | 'frame' | 'idle' | 'yield'

/**
 * Waits for the requested browser scheduling turn
 * (`sync`/`microtask`/`task`/`frame`/`idle`/`yield`).
 */
export function waitSchedule(mode: IScheduleMode): Promise<void> {
  if (mode === 'sync') return Promise.resolve()
  if (mode === 'microtask') return new Promise((resolve) => queueMicrotask(() => resolve()))
  if (mode === 'frame') {
    if (typeof requestAnimationFrame === 'function')
      return new Promise((resolve) => requestAnimationFrame(() => resolve()))
    return new Promise((resolve) => setTimeout(resolve, 0))
  }
  if (mode === 'idle') {
    /** Global object typed for optional `requestIdleCallback`. */
    const g = globalThis as unknown as { requestIdleCallback?: (cb: () => void) => number }
    if (typeof g.requestIdleCallback === 'function')
      return new Promise((resolve) => g.requestIdleCallback!(() => resolve()))
    return new Promise((resolve) => setTimeout(resolve, 0))
  }
  if (mode === 'yield') return yieldToHost()
  /** Global scheduler API for `postTask`. */
  const sched = (
    globalThis as unknown as { scheduler?: { postTask?: (cb: () => void) => Promise<void> } }
  ).scheduler
  if (typeof sched?.postTask === 'function') return sched.postTask(() => undefined)
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** Supported observer-backed event sources. */
export type IObserverSource = 'visible' | 'hidden' | 'reach-end' | 'resize' | 'mutate'

/** Options for observer subscriptions. */
export type IObserverOptions = {
  readonly threshold?: number
  readonly rootMargin?: string
}

/** Shared DOM observer pool avoiding duplicate `ResizeObserver` instances across nodes. */
export class ObserverPool {
  /** Shared ResizeObserver instance. */
  #resizeObserver: ResizeObserver | undefined
  /** Resize listeners keyed by observed element. */
  readonly #resizeMap = new Map<Element, Set<(detail: { width: number; height: number }) => void>>()

  /** Subscribes `listener` to an observer event source on `element` and returns a disposer. */
  observe(
    element: Element,
    source: IObserverSource,
    listener: (detail: unknown) => void,
    options?: IObserverOptions
  ): () => void {
    if (source === 'resize') {
      if (typeof ResizeObserver === 'undefined') return noop
      if (!this.#resizeObserver) {
        this.#resizeObserver = new ResizeObserver((entries) => {
          for (const entry of entries) {
            /** Listeners registered for this element. */
            const set = this.#resizeMap.get(entry.target)
            if (!set) continue
            /** Measured content-box dimensions. */
            const detail = { width: entry.contentRect.width, height: entry.contentRect.height }
            for (const fn of set) fn(detail)
          }
        })
      }
      /** Listener bucket for this element. */
      const set = this.#resizeMap.get(element) ?? new Set()
      set.add(listener as (d: { width: number; height: number }) => void)
      this.#resizeMap.set(element, set)
      this.#resizeObserver.observe(element)
      return () => {
        set.delete(listener as (d: { width: number; height: number }) => void)
        if (set.size === 0) {
          this.#resizeMap.delete(element)
          this.#resizeObserver?.unobserve(element)
        }
      }
    }

    if (source === 'mutate') {
      if (typeof MutationObserver === 'undefined') return noop
      /** Element-scoped MutationObserver. */
      const mo = new MutationObserver((records) => listener({ count: records.length }))
      mo.observe(element, { childList: true, subtree: true, attributes: true, characterData: true })
      return () => mo.disconnect()
    }

    if (typeof IntersectionObserver === 'undefined') return noop
    /** Visibility ratio threshold. */
    const threshold = options?.threshold ?? (source === 'reach-end' ? 0 : 0.1)
    /** Tracks previous visibility state for edge-triggered transitions. */
    let wasVisible = false
    /** Element-scoped IntersectionObserver. */
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          /** Whether the element currently meets the intersection threshold. */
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

/** Singleton observer pool shared by generated components. */
export const observerPool = new ObserverPool()

/** Write telemetry reported by `DraftWriter`. */
export type IDraftWriteStatus = {
  readonly phase: 'idle' | 'writing' | 'error'
  readonly error?: string
  readonly lastWriteMs?: number
}

/** Serialized, debounced page-draft writer with single-flight coalescing. */
export class DraftWriter<TDraft extends { readonly id: string }> {
  /** Debounce delay in ms. */
  readonly #debounceMs: number
  /** Endpoint builder for a draft. */
  readonly #urlFor: (draft: TDraft) => string
  /** Status callback. */
  readonly #onStatus: (status: IDraftWriteStatus) => void
  /** Post-write callback. */
  readonly #onWritten: (ok: boolean) => Promise<void> | void
  /** Pending debounce timer. */
  #timer: ReturnType<typeof setTimeout> | undefined
  /** Whether a write request is currently in flight. */
  #inFlight = false
  /** Latest queued draft awaiting write. */
  #queued: TDraft | undefined

  /** Creates a writer for auto-saving metadata drafts. */
  constructor(options: {
    readonly debounceMs?: number
    readonly urlFor: (draft: TDraft) => string
    readonly onStatus: (status: IDraftWriteStatus) => void
    readonly onWritten: (ok: boolean) => Promise<void> | void
  }) {
    this.#debounceMs = options.debounceMs ?? 150
    this.#urlFor = options.urlFor
    this.#onStatus = options.onStatus
    this.#onWritten = options.onWritten
  }

  /** Schedules a debounced write, replacing any queued draft. */
  schedule(draft: TDraft): void {
    this.#queued = draft
    if (this.#timer !== undefined) clearTimeout(this.#timer)
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      void this.#drain()
    }, this.#debounceMs)
  }

  /** Writes immediately, bypassing debounce (used for undo/redo and structural actions). */
  flush(draft: TDraft): void {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
    this.#queued = draft
    void this.#drain()
  }

  /** Sends queued drafts serially, coalescing intermediate drafts while a request is in flight. */
  async #drain(): Promise<void> {
    if (this.#inFlight) return
    while (this.#queued !== undefined) {
      /** Draft popped for this write attempt. */
      const draft = this.#queued
      this.#queued = undefined
      this.#inFlight = true
      /** Start timestamp for write latency measurement. */
      const startedAt = performance.now()
      this.#onStatus({ phase: 'writing' })
      try {
        /** HTTP response from the studio dev server. */
        const res = await fetch(this.#urlFor(draft), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(draft)
        })
        /** Parsed server result. */
        const payload = (await res.json()) as { ok?: boolean; error?: string }
        /** Elapsed write duration in ms. */
        const elapsed = Math.round(performance.now() - startedAt)
        if (!res.ok || payload.ok === false) {
          this.#onStatus({
            phase: 'error',
            error: payload.error ?? `HTTP ${res.status}`,
            lastWriteMs: elapsed
          })
          await this.#onWritten(false)
        } else {
          this.#onStatus({ phase: 'idle', lastWriteMs: elapsed })
          await this.#onWritten(true)
        }
      } catch (error) {
        /** Elapsed failure duration in ms. */
        const elapsed = Math.round(performance.now() - startedAt)
        this.#onStatus({ phase: 'error', error: String(error), lastWriteMs: elapsed })
        await this.#onWritten(false)
      } finally {
        this.#inFlight = false
      }
    }
  }
}

/** Records live bound props for a node in dev mode so the studio can inspect or infer columns. */
export function devRecord(nodeId: string, boundProps: Readonly<Record<string, unknown>>): void {
  /** Global debug store on `globalThis`. */
  const g = globalThis as unknown as {
    __partProps?: Record<string, Readonly<Record<string, unknown>>>
  }
  const map = g.__partProps ?? (g.__partProps = {})
  map[nodeId] = boundProps
}

/**
 * Exposes a live `ResourceRead` in dev mode so the studio Data tab can display status and trigger
 * refetch.
 */
export function devExposeRead(key: string, read: unknown): void {
  /** Global debug read map on `globalThis`. */
  const g = globalThis as unknown as { __partReads?: Record<string, unknown> }
  const map = g.__partReads ?? (g.__partReads = {})
  map[key] = read
}
