/**
 * Shell error outlet controller (`plugins/shell/error-outlet.ts`, `shell R4`): Classifies error
 * severity, deduplicates identical `(code, message)` pairs within a rolling window, rate-limits
 * bursts with `droppedCount` tracking, and publishes immutable snapshots for React.
 */

/** Canonical severity levels assigned to errors pushed into `ErrorOutletController`. */
export const ErrorSeverity = {
  fatal: 'fatal',
  error: 'error',
  warn: 'warn',
  info: 'info'
} as const

/** Union of error outlet severity levels. */
export type ErrorSeverity = keyof typeof ErrorSeverity

/** Normalized, deduplicated error entry held by `ErrorOutletController`. */
export type IErrorOutletEntry = {
  readonly id: string
  readonly code: string
  readonly source: string
  readonly message: string
  readonly severity: ErrorSeverity
  readonly count: number
  readonly firstSeenAt: number
  readonly lastSeenAt: number
  readonly cause: unknown
}

/** Immutable snapshot exposed by `ErrorOutletController.get()`. */
export type IErrorOutletSnapshot = {
  readonly entries: readonly IErrorOutletEntry[]
  readonly droppedCount: number
}

/** Configuration options for `ErrorOutletController`. */
export type IErrorOutletOptions = {
  /** Window in ms during which identical `(code, message)` pushes merge (default `3000`). */
  readonly dedupeWindowMs?: number
  /** Maximum distinct entries accepted per rolling `rateWindowMs` (default `20`). */
  readonly maxPerWindow?: number
  /** Rolling rate-limit window duration in ms (default `5000`). */
  readonly rateWindowMs?: number
  /** Clock provider returning epoch ms (defaults to `Date.now`). */
  readonly now?: () => number
}

/** Default deduplication window in milliseconds. */
const DEFAULT_DEDUPE_WINDOW_MS = 3000
/** Default maximum distinct error entries allowed per rolling window. */
const DEFAULT_MAX_PER_WINDOW = 20
/** Default rolling rate-limit window duration in milliseconds. */
const DEFAULT_RATE_WINDOW_MS = 5000

/** Normalized error fields extracted from an unknown thrown value. */
type INormalizedError = {
  readonly code: string
  readonly source: string
  readonly message: string
  readonly severity: ErrorSeverity
}

/**
 * Classifies an error into `fatal | error | warn | info` based on explicit severity, code, or Error
 * kind.
 */
export function classifyErrorSeverity(error: unknown, code: string): ErrorSeverity {
  if (typeof error === 'object' && error !== null) {
    /** Raw record view to inspect optional severity or fatal markers. */
    const rec = error as Readonly<Record<string, unknown>>
    if (typeof rec.severity === 'string' && rec.severity in ErrorSeverity) {
      return rec.severity as ErrorSeverity
    }
    if (rec.fatal === true) return ErrorSeverity.fatal
  }
  /** Uppercased error code for semantic prefix/token checks. */
  const upper = code.toUpperCase()
  if (
    upper.includes('FATAL') ||
    upper.includes('BOUNDARY') ||
    upper.includes('SCOPE_MISSING') ||
    upper.includes('UNRECOVERABLE') ||
    upper.includes('CORRUPT')
  ) {
    return ErrorSeverity.fatal
  }
  if (
    upper.includes('INFO') ||
    upper.includes('ABORT') ||
    upper.includes('CANCEL') ||
    upper.includes('NOTICE')
  ) {
    return ErrorSeverity.info
  }
  if (
    upper.includes('WARN') ||
    upper.includes('DEPRECATED') ||
    upper.includes('PERSIST') ||
    upper.includes('RATE_LIMIT') ||
    upper.includes('RETRY') ||
    upper.includes('TIMEOUT') ||
    upper.includes('STALE')
  ) {
    return ErrorSeverity.warn
  }
  return ErrorSeverity.error
}

/**
 * Normalizes any thrown value into `(code, source, message, severity)` without losing original
 * cause.
 */
function normalizeError(error: unknown): INormalizedError {
  if (error instanceof Error) {
    /** Record view over Error to read optional `code` and `source` properties. */
    const rec = error as unknown as Readonly<Record<string, unknown>>
    /** Semantic error code defaulting to `error.name`. */
    const code =
      typeof rec.code === 'string' && rec.code.length > 0 ? rec.code : error.name || 'UNKNOWN_ERROR'
    /** Error source domain defaulting to `'unknown'`. */
    const source = typeof rec.source === 'string' && rec.source.length > 0 ? rec.source : 'unknown'
    /** Human-readable error message. */
    const message = error.message || error.name || 'Unknown error'
    return { code, source, message, severity: classifyErrorSeverity(error, code) }
  }
  if (typeof error === 'object' && error !== null) {
    /** Record view over plain error-like object. */
    const rec = error as Readonly<Record<string, unknown>>
    /** Semantic error code defaulting to `'UNKNOWN_ERROR'`. */
    const code = typeof rec.code === 'string' && rec.code.length > 0 ? rec.code : 'UNKNOWN_ERROR'
    /** Error source domain defaulting to `'unknown'`. */
    const source = typeof rec.source === 'string' && rec.source.length > 0 ? rec.source : 'unknown'
    /** Human-readable error message. */
    const message =
      typeof rec.message === 'string' && rec.message.length > 0 ? rec.message : String(error)
    return { code, source, message, severity: classifyErrorSeverity(error, code) }
  }
  /** Stringified primitive error value. */
  const message = String(error)
  return { code: 'UNKNOWN_ERROR', source: 'unknown', message, severity: ErrorSeverity.error }
}

/** Creates an unsubscribe callback bound to `listeners` without nested closures in class fields. */
function createUnsubscribe(listeners: Set<() => void>, listener: () => void): () => void {
  return () => {
    listeners.delete(listener)
  }
}

/** Reactive error outlet managing severity classification, deduplication, and rolling rate limiting. */
export class ErrorOutletController {
  /** Deduplication window in milliseconds. */
  readonly #dedupeWindowMs: number
  /** Maximum accepted entries within `#rateWindowMs`. */
  readonly #maxPerWindow: number
  /** Rolling rate-limit window duration in milliseconds. */
  readonly #rateWindowMs: number
  /** Clock provider for timestamps. */
  readonly #now: () => number
  /** Active error entries in insertion order keyed by `id`. */
  readonly #entries = new Map<string, IErrorOutletEntry>()
  /** Deduplication index mapping `${code}\0${message}` to active entry `id`. */
  readonly #dedupeIndex = new Map<string, string>()
  /** Cursor-queued timestamps of accepted entries within the rolling rate window. */
  #timestamps: number[] = []
  /** Current read head into `#timestamps` (avoids O(n) `shift`). */
  #timestampHead = 0
  /** Monotonic sequence counter for entry IDs. */
  #seq = 0
  /** Total count of rate-limited entries dropped since last `clear()`. */
  #droppedCount = 0
  /** Subscribers notified whenever `#snapshot` changes. */
  readonly #listeners = new Set<() => void>()
  /** Latest immutable snapshot returned by `get()`. */
  #snapshot: IErrorOutletSnapshot = { entries: [], droppedCount: 0 }

  /** Creates an `ErrorOutletController` with optional dedupe and rate-limit settings. */
  constructor(options?: IErrorOutletOptions) {
    this.#dedupeWindowMs = options?.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS
    this.#maxPerWindow = options?.maxPerWindow ?? DEFAULT_MAX_PER_WINDOW
    this.#rateWindowMs = options?.rateWindowMs ?? DEFAULT_RATE_WINDOW_MS
    this.#now = options?.now ?? Date.now
  }

  /**
   * Pushes an error into the outlet. Deduplicates identical `(code, message)` within
   * `dedupeWindowMs`, enforces rolling rate limits (incrementing `droppedCount` when exceeded), and
   * returns the stored entry or `undefined` if dropped.
   */
  push(error: unknown): IErrorOutletEntry | undefined {
    /** Current epoch timestamp in milliseconds. */
    const ts = this.#now()
    /** Normalized error metadata. */
    const normalized = normalizeError(error)
    /** Deduplication key combining semantic code and message. */
    const dedupeKey = `${normalized.code}\0${normalized.message}`
    /** Previously active entry id matching `dedupeKey`, if any. */
    const existingId = this.#dedupeIndex.get(dedupeKey)
    if (existingId !== undefined) {
      /** Active entry record for `existingId`. */
      const existing = this.#entries.get(existingId)
      if (existing !== undefined && ts - existing.lastSeenAt <= this.#dedupeWindowMs) {
        /** Updated deduplicated entry with incremented occurrence count. */
        const updated: IErrorOutletEntry = {
          ...existing,
          count: existing.count + 1,
          lastSeenAt: ts
        }
        this.#entries.set(existingId, updated)
        this.#commit()
        return updated
      }
    }

    this.#pruneWindow(ts)
    if (this.#timestamps.length - this.#timestampHead >= this.#maxPerWindow) {
      this.#droppedCount += 1
      this.#commit()
      return undefined
    }

    this.#timestamps.push(ts)
    this.#seq += 1
    /** Unique entry identifier. */
    const id = `err-${this.#seq}`
    /** New error entry record preserving original `error` on `cause`. */
    const entry: IErrorOutletEntry = {
      id,
      code: normalized.code,
      source: normalized.source,
      message: normalized.message,
      severity: normalized.severity,
      count: 1,
      firstSeenAt: ts,
      lastSeenAt: ts,
      cause: error
    }
    this.#entries.set(id, entry)
    this.#dedupeIndex.set(dedupeKey, id)
    this.#commit()
    return entry
  }

  /** Alias for `push(error)` supporting the Shell R4 `report(...)` contract. */
  report = (error: unknown): IErrorOutletEntry | undefined => this.push(error)

  /** Removes a single error entry by `id`; returns `true` when an entry was removed. */
  dismiss = (id: string): boolean => {
    /** Entry scheduled for removal. */
    const existing = this.#entries.get(id)
    if (existing === undefined) return false
    this.#entries.delete(id)
    /** Deduplication key for the removed entry. */
    const dedupeKey = `${existing.code}\0${existing.message}`
    if (this.#dedupeIndex.get(dedupeKey) === id) this.#dedupeIndex.delete(dedupeKey)
    this.#commit()
    return true
  }

  /** Clears all active error entries, rate-limit history, and `droppedCount`. */
  clear = (): void => {
    if (this.#entries.size === 0 && this.#droppedCount === 0 && this.#timestamps.length === 0)
      return
    this.#entries.clear()
    this.#dedupeIndex.clear()
    this.#timestamps = []
    this.#timestampHead = 0
    this.#droppedCount = 0
    this.#commit()
  }

  /** Returns the current immutable outlet snapshot. */
  get = (): IErrorOutletSnapshot => this.#snapshot

  /** Subscribes a listener to snapshot changes; returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return createUnsubscribe(this.#listeners, listener)
  }

  /** Advances the rolling rate-limit cursor past expired timestamps in amortized O(1). */
  #pruneWindow(nowTs: number): void {
    /** Cutoff timestamp older than the active rolling window. */
    const cutoff = nowTs - this.#rateWindowMs
    while (
      this.#timestampHead < this.#timestamps.length &&
      this.#timestamps[this.#timestampHead] <= cutoff
    ) {
      this.#timestampHead += 1
    }
    if (this.#timestampHead > 64 && this.#timestampHead * 2 >= this.#timestamps.length) {
      this.#timestamps = this.#timestamps.slice(this.#timestampHead)
      this.#timestampHead = 0
    }
  }

  /** Publishes a fresh immutable snapshot and notifies all subscribed listeners. */
  #commit(): void {
    this.#snapshot = {
      entries: Array.from(this.#entries.values()),
      droppedCount: this.#droppedCount
    }
    for (const listener of this.#listeners) listener()
  }
}

/**
 * Shared singleton shell error outlet instance used by `ShellErrorOutletProvider` and
 * `ShellErrorBoundary`.
 */
export const errorOutlet = new ErrorOutletController()

/** Canonical alias for the shared singleton shell error outlet instance. */
export const shellErrorOutlet = errorOutlet
