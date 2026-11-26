/**
 * Global runtime error outlet (`packages/part-runtime/src/errors.ts`):
 *
 * - Classifies each report by explicit `ErrorOrigin` (`native`, `render`, `boundary`, `effect`,
 *   `resource`, `host`) and optional node `address`;
 * - Deduplicates identical error object instances so each thrown error is reported at most once;
 * - Rate-limits `app.error` subscriber dispatches to at most `ERROR_EVENT_RATE` (20) per second,
 *   recording excess drops and emitting a single `ERROR_EVENTS_DROPPED` summary once the window
 *   closes;
 * - Prevents recursive `app.error` dispatch when a subscriber itself throws or reports an error.
 */
import { createShellError, ShellErrorCode } from './shell/error-code.ts'
import { coreErrorText } from './text.ts'

/** Canonical origin categories for global error outlet reports. */
export const ErrorOrigin = {
  native: 'native',
  render: 'render',
  boundary: 'boundary',
  effect: 'effect',
  resource: 'resource',
  host: 'host'
} as const

/** Union of all error origin categories. */
export type ErrorOrigin = keyof typeof ErrorOrigin

/** Maximum `app.error` events dispatched per 1-second rolling window before throttling. */
export const ERROR_EVENT_RATE = 20

/** Default rolling rate-limit window duration in milliseconds (1 second). */
const DEFAULT_RATE_WINDOW_MS = 1000

/** Context metadata attached to every error report (`source` origin and optional node `address`). */
export type IErrorReportContext = {
  readonly source: ErrorOrigin
  readonly address?: string
  readonly dropped?: number
}

/** Serializable error summary delivered to `app.error` event subscribers. */
export type IErrorSummary = {
  readonly name: string
  readonly message: string
  readonly source?: string
  readonly code?: string
}

/** Event payload dispatched to `app.error` subscribers. */
export type IAppErrorEvent = {
  readonly error: IErrorSummary
  readonly source: ErrorOrigin
  readonly address?: string
  readonly dropped?: number
}

/** Assembly-level `onError` callback receiving the raw error plus `{ source, address, dropped? }`. */
export type IOnErrorCallback = (error: unknown, context: IErrorReportContext) => void

/** Subscriber callback registered for `app.error` events. */
export type IAppErrorSubscriber = (event: IAppErrorEvent) => void

/** Construction options for `ErrorOutlet`. */
export type IErrorOutletConfig = {
  /** Assembly-level error callback (unthrottled; suitable for external reporting). */
  readonly onError?: IOnErrorCallback
  /** Maximum `app.error` dispatches per window (defaults to `ERROR_EVENT_RATE` = 20). */
  readonly maxPerSecond?: number
  /** Rolling rate-limit window in ms (defaults to 1000ms). */
  readonly windowMs?: number
  /** Clock provider returning epoch ms (defaults to `Date.now`). */
  readonly now?: () => number
}

/** Extracts a serializable summary from an unknown error value. */
function summarizeError(error: unknown): IErrorSummary {
  if (error instanceof Error) {
    /** Record view inspecting optional coded error metadata. */
    const rec = error as unknown as Readonly<Record<string, unknown>>
    return {
      name: error.name || 'Error',
      message: error.message || error.name || 'Error',
      ...(typeof rec.source === 'string' ? { source: rec.source } : {}),
      ...(typeof rec.code === 'string' ? { code: rec.code } : {})
    }
  }
  if (typeof error === 'object' && error !== null) {
    /** Record view over a plain error-like object. */
    const rec = error as Readonly<Record<string, unknown>>
    return {
      name: typeof rec.name === 'string' ? rec.name : 'Error',
      message: typeof rec.message === 'string' ? rec.message : String(error),
      ...(typeof rec.source === 'string' ? { source: rec.source } : {}),
      ...(typeof rec.code === 'string' ? { code: rec.code } : {})
    }
  }
  return { name: 'Error', message: String(error) }
}

/** Detaches `listener` from `listeners` without nested closures in class methods. */
function detachSubscriber(
  listeners: Set<IAppErrorSubscriber>,
  listener: IAppErrorSubscriber
): () => void {
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Unified runtime error outlet implementing origin tagging, per-object deduplication, 20/sec
 * `app.error` rate limiting with deferred dropped-count summary, and non-recursive dispatch.
 */
export class ErrorOutlet {
  /** Optional assembly-level `onError` hook (not rate-limited). */
  #onError: IOnErrorCallback | undefined
  /** Maximum `app.error` dispatches permitted per `#windowMs`. */
  readonly #maxPerWindow: number
  /** Rolling rate-limit window duration in ms. */
  readonly #windowMs: number
  /** Clock function returning current epoch ms. */
  readonly #now: () => number
  /** WeakSet deduplicating identical object/Error instances across reports. */
  readonly #seenObjects = new WeakSet<object>()
  /** Cursor-queued timestamps of recent `app.error` dispatches (O(1) amortized pruning). */
  #dispatchTimes: number[] = []
  /** Current read head into `#dispatchTimes`. */
  #dispatchHead = 0
  /** Count of `app.error` events dropped during the current rate-limit burst. */
  #droppedCount = 0
  /** Scheduled timer flushing the dropped-count summary when the rate window closes. */
  #flushTimer: ReturnType<typeof setTimeout> | undefined
  /** Active `app.error` event subscribers in registration order. */
  readonly #subscribers = new Set<IAppErrorSubscriber>()
  /** Re-entrancy guard preventing `app.error` subscriber chains from recursing infinitely. */
  #inSubscriberDispatch = false

  /** Creates an `ErrorOutlet` with optional `onError` handler and rate-limit configuration. */
  constructor(config?: IErrorOutletConfig) {
    this.#onError = config?.onError
    this.#maxPerWindow = config?.maxPerSecond ?? ERROR_EVENT_RATE
    this.#windowMs = config?.windowMs ?? DEFAULT_RATE_WINDOW_MS
    this.#now = config?.now ?? Date.now
  }

  /** Replaces the assembly-level `onError` callback. */
  setOnError(handler: IOnErrorCallback | undefined): void {
    this.#onError = handler
  }

  /** Subscribes to `app.error` events and returns an unsubscribe callback. */
  subscribe(listener: IAppErrorSubscriber): () => void {
    this.#subscribers.add(listener)
    return detachSubscriber(this.#subscribers, listener)
  }

  /** Returns the current pending dropped event count awaiting summary emission. */
  get droppedCount(): number {
    return this.#droppedCount
  }

  /**
   * Reports `error` with explicit `context` (`{ source, address? }`). Returns `true` when accepted,
   * or `false` when deduplicated as an already-reported error object.
   */
  report(error: unknown, context: IErrorReportContext): boolean {
    if (error !== null && typeof error === 'object') {
      if (this.#seenObjects.has(error)) return false
      this.#seenObjects.add(error)
    }

    /** Normalized context object forwarded to `onError`. */
    const reportCtx: IErrorReportContext = {
      source: context.source,
      ...(context.address !== undefined ? { address: context.address } : {}),
      ...(context.dropped !== undefined ? { dropped: context.dropped } : {})
    }
    this.#invokeOnError(error, reportCtx)

    // Never re-enter `app.error` subscribers when reporting a failure thrown inside a subscriber.
    if (this.#inSubscriberDispatch) return true

    /** Current timestamp in ms. */
    const ts = this.#now()
    this.#pruneWindow(ts)
    if (this.#droppedCount > 0 && this.#dispatchTimes.length - this.#dispatchHead === 0) {
      this.flushDropped()
    }

    if (this.#dispatchTimes.length - this.#dispatchHead >= this.#maxPerWindow) {
      this.#droppedCount += 1
      this.#scheduleDroppedFlush(ts)
      return true
    }

    this.#dispatchTimes.push(ts)
    this.#dispatchToSubscribers({
      error: summarizeError(error),
      source: context.source,
      ...(context.address !== undefined ? { address: context.address } : {}),
      ...(context.dropped !== undefined ? { dropped: context.dropped } : {})
    })
    return true
  }

  /** Emits a single `ERROR_EVENTS_DROPPED` summary if any events were throttled. */
  flushDropped(): number {
    if (this.#flushTimer !== undefined) {
      clearTimeout(this.#flushTimer)
      this.#flushTimer = undefined
    }
    /** Number of throttled events being reported in this summary. */
    const dropped = this.#droppedCount
    if (dropped === 0) return 0
    this.#droppedCount = 0

    /** Coded host summary error carrying `dropped` metadata. */
    const summaryError = Object.assign(
      createShellError(
        ShellErrorCode.ERROR_EVENTS_DROPPED,
        coreErrorText.errorEventsDropped(dropped)
      ),
      { detail: { dropped } }
    )
    this.#seenObjects.add(summaryError)
    /** Host summary report context. */
    const ctx: IErrorReportContext = { source: ErrorOrigin.host, dropped }
    this.#invokeOnError(summaryError, ctx)
    if (!this.#inSubscriberDispatch) {
      this.#dispatchToSubscribers({
        error: summarizeError(summaryError),
        source: ErrorOrigin.host,
        dropped
      })
    }
    return dropped
  }

  /** Clears timers and subscribers cleanly. */
  dispose(): void {
    if (this.#flushTimer !== undefined) {
      clearTimeout(this.#flushTimer)
      this.#flushTimer = undefined
    }
    this.#subscribers.clear()
    this.#dispatchTimes = []
    this.#dispatchHead = 0
    this.#droppedCount = 0
  }

  /** Invokes the assembly `onError` handler while isolating any failure it throws. */
  #invokeOnError(error: unknown, context: IErrorReportContext): void {
    if (this.#onError === undefined) return
    try {
      this.#onError(error, context)
    } catch {
      /* never propagate or recurse from assembly onError failures */
    }
  }

  /** Dispatches `event` to all `app.error` subscribers under the non-recursive guard. */
  #dispatchToSubscribers(event: IAppErrorEvent): void {
    if (this.#subscribers.size === 0) return
    this.#inSubscriberDispatch = true
    try {
      for (const listener of this.#subscribers) {
        try {
          listener(event)
        } catch (subscriberError) {
          // Subscriber failures still reach `onError`, but never re-trigger `app.error`.
          this.report(subscriberError, { source: ErrorOrigin.effect, address: event.address })
        }
      }
    } finally {
      this.#inSubscriberDispatch = false
    }
  }

  /** Advances the sliding window cursor past timestamps older than `#windowMs` in O(1) amortized. */
  #pruneWindow(nowTs: number): void {
    /** Earliest timestamp still inside the active rate window. */
    const cutoff = nowTs - this.#windowMs
    while (
      this.#dispatchHead < this.#dispatchTimes.length &&
      this.#dispatchTimes[this.#dispatchHead] <= cutoff
    ) {
      this.#dispatchHead += 1
    }
    if (this.#dispatchHead > 64 && this.#dispatchHead * 2 >= this.#dispatchTimes.length) {
      this.#dispatchTimes = this.#dispatchTimes.slice(this.#dispatchHead)
      this.#dispatchHead = 0
    }
  }

  /** Schedules a single timer firing once the oldest timestamp leaves the active window. */
  #scheduleDroppedFlush(nowTs: number): void {
    if (this.#flushTimer !== undefined) return
    /** Oldest active dispatch timestamp determining when the 1-second window clears. */
    const oldest = this.#dispatchTimes[this.#dispatchHead] ?? nowTs
    /** Delay in ms until the burst window elapses. */
    const delay = Math.max(1, oldest + this.#windowMs - nowTs)
    this.#flushTimer = setTimeout(this.#onFlushTimer, delay)
  }

  /** Timer callback flushing any pending dropped error summary once the rate window expires. */
  #onFlushTimer = (): void => {
    this.#flushTimer = undefined
    this.#pruneWindow(this.#now())
    this.flushDropped()
  }
}
