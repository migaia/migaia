/**
 * `ResourceStream`: one server-sent event stream per resource operation. It folds events into a
 * snapshot, opens on the first subscriber and closes one macrotask after the last, reconnects with
 * backoff and `Last-Event-ID`, and invalidates tagged reads when real events arrive and after each
 * reopen. Error messages carry only the operation id and event number; request and event contents
 * stay on `cause` or out of the error entirely.
 */
import {
  CORE_ERROR_SOURCE,
  CoreErrorCode,
  createCoreError,
  reportError,
  type ICodedError
} from './error-code.ts'
import { applyRequestInterceptors, type IHttpInterceptorRequest } from './http-api.ts'
import {
  invalidateResourceTags,
  registerDevSource,
  type IResourceSource,
  type ISnapshot,
  type IStreamConnection
} from './resource.ts'
import { getSseFeature, type IRawSseEvent, type ISseOutcome, type ISseSink } from './sse.ts'
import { SseHeader } from './sse-text.ts'
import { coreErrorText } from './text.ts'
import { getWsFeature, type IWsChannel } from './ws.ts'

/** Context given to the open function before every connection. */
export type IStreamOpContext = {
  readonly lastEventId?: string
  readonly attempt: number
}

/** Request built by the open function; only `method`, `headers` and a string `body` are used. */
export type IStreamRequest = IHttpInterceptorRequest

/** One delivered event with its parsed data. */
export type IStreamEvent<P> = {
  readonly type: string
  readonly id?: string
  readonly data: P
}

/** Folds one event into the stream data. */
export type IStreamFold<T, P> = (prev: T | undefined, event: IStreamEvent<P>) => T

/** Reconnect settings; every field may be left out. */
export type IStreamRetry = {
  /** First wait in milliseconds (default 1000), doubled per consecutive failure. */
  readonly initialMs?: number
  /** Longest wait in milliseconds (default 30000). */
  readonly maxMs?: number
  /** Consecutive failed connections before giving up; unlimited when left out. */
  readonly maxAttempts?: number
}

/** Stream settings, one-to-one with a resource's `streams` entry. */
export type IResourceStreamOptions<T, P> = {
  /** `replace` keeps the latest data, `append` keeps the newest `maxItems` events, or a function. */
  readonly fold: 'replace' | 'append' | IStreamFold<T, P>
  /** Required positive bound for `append`. */
  readonly maxItems?: number
  /** `json` (default) parses each event's data; `text` keeps it as a string. */
  readonly parse?: 'json' | 'text'
  /** Event types to accept (default `['message']`). */
  readonly events?: readonly string[]
  /** Tags whose reads reload on real events and after each reopen. */
  readonly invalidatesTags?: readonly string[]
  /** Reconnect settings. */
  readonly retry?: IStreamRetry
  /** `sse` (default) or `websocket`; WebSocket streams skip request interceptors and can send. */
  readonly transport?: 'sse' | 'websocket'
  /** WebSocket sub-protocols; ignored by SSE streams. */
  readonly protocols?: readonly string[]
}

/** Default first reconnect wait in milliseconds. */
const DEFAULT_INITIAL_MS = 1000
/** Default longest reconnect wait in milliseconds. */
const DEFAULT_MAX_MS = 30_000
/** Default accepted event types. */
const DEFAULT_EVENTS: readonly string[] = ['message']

/** Appends `added` to `prev` keeping only the newest `maxItems`; one copy per chunk. */
function appendBounded<P>(
  prev: readonly IStreamEvent<P>[] | undefined,
  added: readonly IStreamEvent<P>[],
  maxItems: number
): readonly IStreamEvent<P>[] {
  /** Previous and new events in arrival order. */
  const all = (prev ?? []).concat(added)
  return all.length > maxItems ? all.slice(all.length - maxItems) : all
}

/** Builds a delivered event, leaving `id` off when the server never set one. */
function toEvent<P>(raw: IRawSseEvent, data: P): IStreamEvent<P> {
  return raw.id === undefined ? { type: raw.type, data } : { type: raw.type, id: raw.id, data }
}

/** Adds `Last-Event-ID` to the request headers when the stream has one. */
function withLastEventId(request: IStreamRequest, lastEventId: string | undefined): IStreamRequest {
  if (lastEventId === undefined) return request
  return {
    url: request.url,
    options: {
      ...request.options,
      headers: {
        ...request.options.headers,
        [SseHeader.lastEventId]: lastEventId
      }
    }
  }
}

/** Coded `TypeError` thrown by `send` for stream `id`; `reason` comes from the text table. */
function sendUnavailable(id: string, reason: string): ICodedError {
  return Object.assign(new TypeError(coreErrorText.streamSendUnavailable(id, reason)), {
    source: CORE_ERROR_SOURCE,
    code: CoreErrorCode.STREAM_SEND_UNAVAILABLE
  })
}

/** Wait before the next connection after the `attempt`-th consecutive failure. */
function backoffMs(
  attempt: number,
  retryAfterMs: number | undefined,
  serverRetryMs: number | undefined,
  retry: IStreamRetry
): number {
  /** Upper bound. */
  const maxMs = retry.maxMs ?? DEFAULT_MAX_MS
  if (retryAfterMs !== undefined) return Math.min(maxMs, retryAfterMs)
  /** Base wait before doubling; a zero server value would remove the backoff, so it is skipped. */
  const base =
    serverRetryMs !== undefined && serverRetryMs > 0
      ? serverRetryMs
      : (retry.initialMs ?? DEFAULT_INITIAL_MS)
  return Math.min(maxMs, base * 2 ** (attempt - 1))
}

/** One resource stream; see the module comment for its lifecycle. */
export class ResourceStream<T, P> implements IResourceSource<T> {
  /** Stable identifier `<resource>.<operation>`, the only request detail errors carry. */
  readonly id: string
  /** Builds the request for each connection. */
  readonly #open: (ctx: IStreamOpContext) => IStreamRequest
  /** Settings from the resource declaration. */
  readonly #options: IResourceStreamOptions<T, P>
  /** Accepted event types. */
  readonly #accepted: ReadonlySet<string>
  /** Current snapshot. */
  #snapshot: ISnapshot<T> = {
    status: 'loading',
    connection: { state: 'connecting', attempt: 0 }
  }
  /** Subscribers notified on snapshot changes. */
  readonly #listeners = new Set<() => void>()
  /** Generation; bumped on close so late chunks and outcomes are dropped. */
  #seq = 0
  /** True from open until close or a final outcome. */
  #active = false
  /** True after `dispose`; the stream never opens again. */
  #disposed = false
  /** Abort handle of the current connection. */
  #controller: AbortController | undefined
  /** Pending reconnect timer. */
  #retryTimer: ReturnType<typeof setTimeout> | undefined
  /** Pending close after the last subscriber left. */
  #closeTimer: ReturnType<typeof setTimeout> | undefined
  /** Consecutive failed connections. */
  #attempt = 0
  /** True once the current connection delivered any chunk, heartbeat included. */
  #gotChunk = false
  /** True when the current connection resumes with an id and must invalidate on open. */
  #invalidateOnOpen = false
  /** Last event id the server sent. */
  #lastEventId: string | undefined
  /** Last valid `retry:` value the server sent. */
  #serverRetryMs: number | undefined
  /** Events received over the stream's life; numbers events in error messages. */
  #eventCount = 0
  /** Send channel of the current WebSocket connection; set only while one is connecting or open. */
  #channel: IWsChannel | undefined
  /** True once any WebSocket connection opened; later opens are reopens and invalidate. */
  #openedOnce = false

  /** Creates a closed stream; it connects when the first subscriber arrives. */
  constructor(
    id: string,
    open: (ctx: IStreamOpContext) => IStreamRequest,
    options: IResourceStreamOptions<T, P>
  ) {
    this.id = id
    this.#open = open
    this.#options = options
    this.#accepted = new Set(options.events ?? DEFAULT_EVENTS)
    registerDevSource(id, this as IResourceSource<unknown>)
  }

  /** Returns the current snapshot. */
  get = (): ISnapshot<T> => this.#snapshot

  /** Subscribes `listener`; returns its unsubscribe callback. Usable detached. */
  subscribe = (listener: () => void): (() => void) => this.#subscribe(listener)

  /** Streams start on subscription; nothing to do here. */
  ensure(): void {}

  /**
   * Sends `message` on the open WebSocket connection: JSON text, or the string as is on a `text`
   * stream. Throws `STREAM_SEND_UNAVAILABLE` as a `TypeError` when the stream is not a WebSocket
   * stream, the connection is not open, or a text stream gets a non-string; nothing is sent then.
   */
  send(message: unknown): void {
    if (this.#options.transport !== 'websocket')
      throw sendUnavailable(this.id, coreErrorText.streamSendNotWebSocket)
    /** Channel of the open connection. */
    const channel = this.#channel
    if (channel === undefined || this.#snapshot.connection?.state !== 'open')
      throw sendUnavailable(this.id, coreErrorText.streamSendNotOpen)
    if (this.#options.parse === 'text') {
      if (typeof message !== 'string')
        throw sendUnavailable(this.id, coreErrorText.streamSendNotText)
      channel.send(message)
      return
    }
    channel.send(JSON.stringify(message))
  }

  /** Closes the stream for good; later calls do nothing. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#close()
  }

  /** Adds a listener and opens or keeps the connection when it is the first one. */
  #subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    if (this.#listeners.size === 1) {
      if (this.#closeTimer !== undefined) {
        clearTimeout(this.#closeTimer)
        this.#closeTimer = undefined
      } else if (!this.#active && !this.#disposed) {
        this.#start()
      }
    }
    return () => this.#unsubscribe(listener)
  }

  /** Removes a listener and schedules the close when none is left. */
  #unsubscribe(listener: () => void): void {
    if (!this.#listeners.delete(listener) || this.#listeners.size > 0) return
    if (this.#active) this.#closeTimer = setTimeout(this.#onCloseTimer, 0)
  }

  /** Runs the scheduled close. */
  #onCloseTimer = (): void => {
    this.#closeTimer = undefined
    this.#close()
  }

  /** Opens a new generation. */
  #start(): void {
    this.#seq += 1
    this.#active = true
    this.#attempt = 0
    this.#setConnection('connecting')
    void this.#connect(this.#seq)
  }

  /** Stops the current generation: aborts, clears timers and drops late callbacks. */
  #close(): void {
    if (this.#closeTimer !== undefined) clearTimeout(this.#closeTimer)
    this.#closeTimer = undefined
    this.#seq += 1
    this.#active = false
    this.#clearRetryTimer()
    this.#controller?.abort()
    this.#controller = undefined
    this.#channel = undefined
    this.#setConnection('closed')
  }

  /** Builds the request and hands it to the transport; build failures are final. */
  async #connect(seq: number): Promise<void> {
    /** Id to resume from. */
    const lastEventId = this.#lastEventId
    /** Context for the open function. */
    const ctx: IStreamOpContext =
      lastEventId === undefined
        ? { attempt: this.#attempt }
        : { lastEventId, attempt: this.#attempt }
    this.#gotChunk = false
    if (this.#options.transport === 'websocket') {
      this.#connectWebSocket(seq, ctx)
      return
    }
    this.#invalidateOnOpen = lastEventId !== undefined
    /** Request after interceptors. */
    let request: IStreamRequest
    try {
      request = await applyRequestInterceptors(withLastEventId(this.#open(ctx), lastEventId))
    } catch (error) {
      if (seq === this.#seq) this.#fail(CoreErrorCode.STREAM_CONNECT_FAILED, error)
      return
    }
    if (seq !== this.#seq) return
    /** Abort handle of this connection. */
    const controller = new AbortController()
    this.#controller = controller
    /** Sink routing this connection's callbacks to the stream. */
    const sink: ISseSink = {
      opened: () => this.#onOpened(seq),
      events: (batch, retryMs) => this.#onEvents(seq, batch, retryMs),
      finished: (outcome) => this.#onFinished(seq, outcome)
    }
    getSseFeature().open(request, sink, controller.signal)
  }

  /**
   * Opens a WebSocket connection to the address the open function builds. Request interceptors do
   * not run: a socket carries no request headers. Every open after the first invalidates.
   */
  #connectWebSocket(seq: number, ctx: IStreamOpContext): void {
    /** Request from the open function; only its URL is used. */
    let request: IStreamRequest
    try {
      request = this.#open(ctx)
    } catch (error) {
      this.#fail(CoreErrorCode.STREAM_CONNECT_FAILED, error)
      return
    }
    this.#invalidateOnOpen = this.#openedOnce
    /** Abort handle of this connection. */
    const controller = new AbortController()
    this.#controller = controller
    /** Sink routing this connection's callbacks to the stream. */
    const sink: ISseSink = {
      opened: () => this.#onOpened(seq),
      events: (batch, retryMs) => this.#onEvents(seq, batch, retryMs),
      finished: (outcome) => this.#onFinished(seq, outcome)
    }
    /** Transport protocols. */
    const protocols = this.#options.protocols ?? []
    try {
      this.#channel = getWsFeature().open({ url: request.url, protocols }, sink, controller.signal)
    } catch (error) {
      this.#fail(CoreErrorCode.STREAM_CONNECT_FAILED, error)
    }
  }

  /** Marks the connection open and, when resuming, invalidates once. */
  #onOpened(seq: number): void {
    if (seq !== this.#seq) return
    this.#openedOnce = true
    this.#setConnection('open')
    if (!this.#invalidateOnOpen) return
    this.#invalidateOnOpen = false
    this.#invalidate()
  }

  /** Folds one chunk; notifies and invalidates once when it held a real event. */
  #onEvents(seq: number, batch: readonly IRawSseEvent[], retryMs: number | undefined): void {
    if (seq !== this.#seq) return
    this.#gotChunk = true
    if (retryMs !== undefined) this.#serverRetryMs = retryMs
    /** Data after folding this chunk. */
    let data = this.#snapshot.data
    /** Events kept for an `append` fold. */
    const appended: IStreamEvent<P>[] = []
    /** Events that passed filter, parse and fold. */
    let valid = 0
    for (const raw of batch) {
      if (raw.id !== undefined) this.#lastEventId = raw.id
      /** Number of this event over the stream's life. */
      const index = (this.#eventCount += 1)
      if (!this.#accepted.has(raw.type)) continue
      /** Parsed event, or `undefined` when its data was not JSON. */
      const event = this.#parse(raw, index)
      if (event === undefined) continue
      if (this.#options.fold === 'append') appended.push(event)
      else {
        /** Folded value, or the previous one when the fold threw. */
        const next = this.#fold(data, event, index)
        if (!next.ok) continue
        data = next.value
      }
      valid += 1
    }
    if (valid === 0) return
    if (appended.length > 0)
      data = appendBounded(
        data as readonly IStreamEvent<P>[] | undefined,
        appended,
        this.#options.maxItems ?? appended.length
      ) as T
    this.#set({
      status: 'ready',
      data: data as T,
      connection: this.#connection('open')
    })
    this.#invalidate()
  }

  /** Parses one raw event; reports and answers `undefined` for bad JSON. */
  #parse(raw: IRawSseEvent, index: number): IStreamEvent<P> | undefined {
    if (this.#options.parse === 'text') return toEvent(raw, raw.data as P)
    try {
      return toEvent(raw, JSON.parse(raw.data) as P)
    } catch (error) {
      reportError(
        createCoreError(
          CoreErrorCode.STREAM_EVENT_PARSE_FAILED,
          coreErrorText.streamEventParseFailed(this.id, index),
          error
        )
      )
      return undefined
    }
  }

  /** Applies a `replace` or custom fold; reports a throwing fold and keeps the old data. */
  #fold(
    prev: T | undefined,
    event: IStreamEvent<P>,
    index: number
  ): { readonly ok: true; readonly value: T } | { readonly ok: false } {
    /** Fold to apply. */
    const fold = this.#options.fold
    if (fold === 'replace') return { ok: true, value: event.data as unknown as T }
    if (fold === 'append') return { ok: false }
    try {
      return { ok: true, value: fold(prev, event) }
    } catch (error) {
      reportError(
        createCoreError(
          CoreErrorCode.STREAM_FOLD_FAILED,
          coreErrorText.streamFoldFailed(this.id, index),
          error
        )
      )
      return { ok: false }
    }
  }

  /** Acts on a connection outcome: stop, fail, or reconnect with backoff. */
  #onFinished(seq: number, outcome: ISseOutcome): void {
    if (seq !== this.#seq) return
    this.#controller = undefined
    this.#channel = undefined
    if (outcome.kind === 'stopped') {
      this.#active = false
      this.#setConnection('closed')
      return
    }
    if (outcome.kind === 'fatal') {
      this.#fail(CoreErrorCode.STREAM_CONNECT_FAILED, outcome.error)
      return
    }
    if (this.#gotChunk) {
      this.#attempt = 0
      this.#setConnection('reconnecting')
      void this.#connect(seq)
      return
    }
    this.#attempt += 1
    /** Error of this connection, if it had one. */
    const error = outcome.kind === 'retryable' ? outcome.error : undefined
    /** Configured limit. */
    const maxAttempts = this.#options.retry?.maxAttempts
    if (maxAttempts !== undefined && this.#attempt >= maxAttempts) {
      this.#fail(CoreErrorCode.STREAM_RETRY_EXHAUSTED, error)
      return
    }
    /** Wait before the next connection. */
    const wait = backoffMs(
      this.#attempt,
      outcome.kind === 'retryable' ? outcome.retryAfterMs : undefined,
      this.#serverRetryMs,
      this.#options.retry ?? {}
    )
    this.#set({
      ...this.#snapshot,
      connection: this.#connection('reconnecting', wait)
    })
    this.#retryTimer = setTimeout(this.#onRetryTimer, wait)
  }

  /** Starts the delayed reconnect. */
  #onRetryTimer = (): void => {
    this.#retryTimer = undefined
    this.#set({
      ...this.#snapshot,
      connection: this.#connection('reconnecting')
    })
    void this.#connect(this.#seq)
  }

  /** Ends the generation with a coded error; data is kept. */
  #fail(code: CoreErrorCode, cause: unknown): void {
    this.#active = false
    this.#clearRetryTimer()
    this.#controller?.abort()
    this.#controller = undefined
    this.#channel = undefined
    /** Message naming only the operation. */
    const message =
      code === CoreErrorCode.STREAM_RETRY_EXHAUSTED
        ? coreErrorText.streamRetryExhausted(this.id, this.#attempt)
        : coreErrorText.streamConnectFailed(this.id)
    /** Snapshot data kept from before the failure. */
    const data = this.#snapshot.data
    this.#set({
      status: 'error',
      ...(data === undefined ? {} : { data }),
      error: createCoreError(code, message, cause),
      connection: this.#connection('closed')
    })
  }

  /** Invalidates the declared tags, if any. */
  #invalidate(): void {
    /** Tags to invalidate. */
    const tags = this.#options.invalidatesTags
    if (tags !== undefined && tags.length > 0) invalidateResourceTags(tags)
  }

  /** Clears a pending reconnect. */
  #clearRetryTimer(): void {
    if (this.#retryTimer === undefined) return
    clearTimeout(this.#retryTimer)
    this.#retryTimer = undefined
  }

  /** Connection value for `state`, with the current attempt and last event id. */
  #connection(state: IStreamConnection['state'], retryInMs?: number): IStreamConnection {
    return {
      state,
      attempt: this.#attempt,
      ...(this.#lastEventId === undefined ? {} : { lastEventId: this.#lastEventId }),
      ...(retryInMs === undefined ? {} : { retryInMs })
    }
  }

  /** Moves the connection to `state`, notifying only when the state changes. */
  #setConnection(state: IStreamConnection['state']): void {
    if (this.#snapshot.connection?.state === state) return
    this.#set({ ...this.#snapshot, connection: this.#connection(state) })
  }

  /** Replaces the snapshot and notifies subscribers. */
  #set(next: ISnapshot<T>): void {
    this.#snapshot = next
    for (const listener of this.#listeners) listener()
  }
}
